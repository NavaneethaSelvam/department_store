import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { JwtPayload } from '../auth/auth.types';
import { extractFirstRow, formatMoney, toPaise } from '../common/money.util';
import { normalizePaymentMethodInput } from '../common/permissions.guard';
import { ACCOUNTING_LEDGER_PORT } from '../integration/member1/member1.ports';
import type { AccountingLedgerPort } from '../integration/member1/member1.ports';
import { CreateExpenseDto, ExpenseQueryDto, UpdateExpenseDto } from './dto/expense.dto';

const DEFAULT_EXPENSE_CATEGORIES = [
  { id: 'ECAT-ELECTRICITY', name: 'Electricity', description: 'Store electricity & generator fuel' },
  { id: 'ECAT-RENT', name: 'Rent', description: 'Shop rent & lease' },
  { id: 'ECAT-SALARY', name: 'Staff Salary', description: 'Staff payroll & allowances' },
  { id: 'ECAT-TRANSPORT', name: 'Transportation', description: 'Goods freight & local delivery' },
  { id: 'ECAT-MAINTENANCE', name: 'Maintenance', description: 'Repairs, cleaning & IT maintenance' },
  { id: 'ECAT-OTHER', name: 'Other Expenses', description: 'Miscellaneous store expenses' },
];

@Injectable()
export class ExpensesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
    @Inject(ACCOUNTING_LEDGER_PORT) private readonly ledger: AccountingLedgerPort,
  ) {}

  async ensureDefaultCategories(exec: DataSource | EntityManager = this.dataSource) {
    for (const cat of DEFAULT_EXPENSE_CATEGORIES) {
      await exec.query(
        `INSERT INTO expense_categories (id, name, description, is_active)
         VALUES ($1, $2, $3, true)
         ON CONFLICT (name) DO NOTHING`,
        [cat.id, cat.name, cat.description],
      );
    }
  }

  async listCategories() {
    await this.ensureDefaultCategories();
    const rows = await this.dataSource.query(
      `SELECT id, name, description, is_active FROM expense_categories WHERE is_active = true ORDER BY name ASC`,
    );
    return rows.map((r: Record<string, any>) => ({
      id: String(r.id),
      name: r.name,
      description: r.description ?? undefined,
      isActive: Boolean(r.is_active),
    }));
  }

  private validateExpenseDate(dateStr: string) {
    const parsed = new Date(`${dateStr}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== dateStr) {
      throw new BadRequestException(`Invalid expense date: ${dateStr}`);
    }
  }

  private toSingleMethod(raw: string) {
    const normalized = normalizePaymentMethodInput(raw);
    if (normalized === 'SPLIT' || normalized === 'CREDIT') {
      throw new BadRequestException(`Expense payment method cannot be ${normalized}`);
    }
    return normalized;
  }

  async create(dto: CreateExpenseDto, actor: JwtPayload, correlationId?: string) {
    this.validateExpenseDate(dto.date);
    const amountPaise = toPaise(dto.amount);
    if (amountPaise <= 0) {
      throw new BadRequestException('Expense amount must be positive');
    }
    const method = this.toSingleMethod(dto.paymentMethod);

    return this.dataSource.transaction(async (manager) => {
      await this.ensureDefaultCategories(manager);

      const catName = dto.category.trim();
      let catRows = await manager.query(
        `SELECT id, name FROM expense_categories WHERE LOWER(name) = LOWER($1) LIMIT 1`,
        [catName],
      );
      if (!catRows[0]) {
        const newCatId = `ECAT-${randomUUID()}`;
        catRows = await manager.query(
          `INSERT INTO expense_categories (id, name, is_active) VALUES ($1, $2, true) RETURNING id, name`,
          [newCatId, catName],
        );
      }

      const userRows = await manager.query('SELECT name FROM users WHERE id = $1 LIMIT 1', [actor.sub]);
      const actorName = String(userRows[0]?.name ?? actor.email);

      const id = `EXP-${randomUUID()}`;
      const rows = await manager.query(
        `INSERT INTO expenses (
           id, category_id, category_name, description, amount, payment_method,
           expense_date, reference_number, notes, attachment_url, status,
           accounting_sync_status, recorded_by, recorded_by_name
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'DRAFT','NOT_INTEGRATED',$11,$12)
         RETURNING *`,
        [
          id,
          catRows[0].id,
          catRows[0].name,
          dto.description.trim(),
          formatMoney(amountPaise),
          method,
          dto.date,
          dto.referenceNumber?.trim() || null,
          dto.notes?.trim() || null,
          dto.attachmentUrl?.trim() || null,
          actor.sub,
          actorName,
        ],
      );

      const created = this.toExpense(rows[0]);
      await this.audit.log(
        {
          user: actor,
          userName: actorName,
          module: 'EXPENSES',
          action: 'EXPENSE_CREATED',
          entityType: 'Expense',
          entityId: id,
          details: `Recorded draft expense "${created.description}" (${created.category}) for ₹${formatMoney(amountPaise)}`,
          afterData: created,
          correlationId,
        },
        manager,
      );

      return created;
    });
  }

  async update(id: string, dto: UpdateExpenseDto, actor: JwtPayload, correlationId?: string) {
    if (dto.date !== undefined) this.validateExpenseDate(dto.date);
    if (dto.amount !== undefined && toPaise(dto.amount) <= 0) {
      throw new BadRequestException('Expense amount must be positive');
    }

    return this.dataSource.transaction(async (manager) => {
      const currentRows = await manager.query('SELECT * FROM expenses WHERE id = $1 FOR UPDATE', [id]);
      const current = currentRows[0];
      if (!current) throw new NotFoundException('Expense record not found');
      if (current.status !== 'DRAFT') {
        throw new BadRequestException(
          `Only DRAFT expenses can be edited (current status: ${current.status})`,
        );
      }

      const before = this.toExpense(current);
      let categoryId = current.category_id;
      let categoryName = current.category_name;

      if (dto.category !== undefined) {
        await this.ensureDefaultCategories(manager);
        const catRows = await manager.query(
          `SELECT id, name FROM expense_categories WHERE LOWER(name) = LOWER($1) LIMIT 1`,
          [dto.category.trim()],
        );
        if (catRows[0]) {
          categoryId = catRows[0].id;
          categoryName = catRows[0].name;
        } else {
          categoryId = `ECAT-${randomUUID()}`;
          categoryName = dto.category.trim();
          await manager.query(
            `INSERT INTO expense_categories (id, name, is_active) VALUES ($1, $2, true)`,
            [categoryId, categoryName],
          );
        }
      }

      const method = dto.paymentMethod ? this.toSingleMethod(dto.paymentMethod) : current.payment_method;
      const amountStr = dto.amount !== undefined ? formatMoney(toPaise(dto.amount)) : current.amount;

      const rows = await manager.query(
        `UPDATE expenses SET
           category_id = $2,
           category_name = $3,
           description = $4,
           amount = $5,
           payment_method = $6,
           expense_date = $7,
           reference_number = $8,
           notes = $9,
           attachment_url = $10,
           updated_at = now()
         WHERE id = $1 RETURNING *`,
        [
          id,
          categoryId,
          categoryName,
          dto.description?.trim() ?? current.description,
          amountStr,
          method,
          dto.date ?? before.date,
          dto.referenceNumber !== undefined ? dto.referenceNumber?.trim() || null : current.reference_number,
          dto.notes !== undefined ? dto.notes?.trim() || null : current.notes,
          dto.attachmentUrl !== undefined ? dto.attachmentUrl?.trim() || null : current.attachment_url,
        ],
      );

      const updatedRow = extractFirstRow(rows);
      if (!updatedRow) throw new NotFoundException('Expense record not found');
      const updated = this.toExpense(updatedRow);
      await this.audit.log(
        {
          user: actor,
          module: 'EXPENSES',
          action: 'EXPENSE_UPDATED',
          entityType: 'Expense',
          entityId: id,
          details: `Updated draft expense "${updated.description}"`,
          beforeData: before,
          afterData: updated,
          correlationId,
        },
        manager,
      );
      return updated;
    });
  }

  async setStatus(
    id: string,
    status: 'APPROVED' | 'POSTED' | 'REJECTED',
    actor: JwtPayload,
    correlationId?: string,
  ) {
    if (actor.roleId !== 'SUPER_ADMIN' && actor.roleId !== 'STORE_MANAGER') {
      throw new ForbiddenException('Only Store Manager or Super Admin can approve, post, or reject expenses');
    }

    return this.dataSource.transaction(async (manager) => {
      const currentRows = await manager.query('SELECT * FROM expenses WHERE id = $1 FOR UPDATE', [id]);
      const current = currentRows[0];
      if (!current) throw new NotFoundException('Expense record not found');

      if (current.status === 'POSTED' || current.status === 'REJECTED') {
        throw new BadRequestException(`Cannot change status of a ${current.status} expense`);
      }

      const userRows = await manager.query('SELECT name FROM users WHERE id = $1 LIMIT 1', [actor.sub]);
      const approverName = String(userRows[0]?.name ?? actor.email);

      let syncStatus = current.accounting_sync_status;
      if (status === 'POSTED') {
        const ledgerRes = await this.ledger.postExpense({
          expenseId: id,
          categoryName: current.category_name,
          amount: Number(current.amount),
          expenseDate: typeof current.expense_date === 'string'
            ? current.expense_date.slice(0, 10)
            : new Date(current.expense_date).toISOString().slice(0, 10),
          paymentMethod: current.payment_method,
          referenceNumber: current.reference_number,
        });
        syncStatus = ledgerRes.status;
      }

      const rows = await manager.query(
        `UPDATE expenses SET
           status = $2,
           accounting_sync_status = $3,
           approved_by = $4,
           approved_by_name = $5,
           approved_at = now(),
           updated_at = now()
         WHERE id = $1 RETURNING *`,
        [id, status, syncStatus, actor.sub, approverName],
      );

      const updatedRow = extractFirstRow(rows);
      if (!updatedRow) throw new NotFoundException('Expense record not found');
      const updated = this.toExpense(updatedRow);
      await this.audit.log(
        {
          user: actor,
          userName: approverName,
          module: 'EXPENSES',
          action: `EXPENSE_${status}`,
          entityType: 'Expense',
          entityId: id,
          details: `Expense "${updated.description}" transitioned from ${current.status} to ${status}`,
          beforeData: { status: current.status },
          afterData: { status, accountingSyncStatus: syncStatus },
          correlationId,
        },
        manager,
      );
      return updated;
    });
  }

  async list(query: ExpenseQueryDto) {
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 50)));
    const values: unknown[] = [];
    const where: string[] = [];

    if (query.category && query.category !== 'ALL') {
      values.push(query.category);
      where.push(`LOWER(category_name) = LOWER($${values.length})`);
    }
    if (query.status && query.status !== 'ALL') {
      values.push(query.status);
      where.push(`status = $${values.length}`);
    }
    if (query.fromDate) {
      values.push(query.fromDate);
      where.push(`expense_date >= $${values.length}::date`);
    }
    if (query.toDate) {
      values.push(query.toDate);
      where.push(`expense_date <= $${values.length}::date`);
    }
    if (query.search?.trim()) {
      values.push(`%${query.search.trim().toLowerCase()}%`);
      where.push(
        `(LOWER(description) LIKE $${values.length} OR LOWER(COALESCE(reference_number, '')) LIKE $${values.length} OR LOWER(category_name) LIKE $${values.length})`,
      );
    }

    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const aggRows = await this.dataSource.query(
      `SELECT COUNT(*)::int AS count, COALESCE(SUM(amount), 0)::text AS total_amount FROM expenses ${clause}`,
      values,
    );

    values.push(limit, (page - 1) * limit);
    const rows = await this.dataSource.query(
      `SELECT * FROM expenses ${clause} ORDER BY expense_date DESC, created_at DESC LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );

    return {
      items: rows.map((r: Record<string, any>) => this.toExpense(r)),
      totalAmount: Number(aggRows[0]?.total_amount ?? 0),
      page,
      limit,
      total: Number(aggRows[0]?.count ?? 0),
    };
  }

  async findOne(id: string) {
    const rows = await this.dataSource.query('SELECT * FROM expenses WHERE id = $1 LIMIT 1', [id]);
    if (!rows[0]) throw new NotFoundException('Expense record not found');
    return this.toExpense(rows[0]);
  }

  private toExpense(row: Record<string, any>) {
    return {
      id: String(row.id),
      categoryId: row.category_id ?? undefined,
      category: row.category_name,
      description: row.description,
      amount: Number(row.amount),
      paymentMethod: row.payment_method,
      date: typeof row.expense_date === 'string'
        ? row.expense_date.slice(0, 10)
        : new Date(row.expense_date).toISOString().slice(0, 10),
      referenceNumber: row.reference_number ?? undefined,
      notes: row.notes ?? undefined,
      attachmentUrl: row.attachment_url ?? undefined,
      status: row.status,
      accountingSyncStatus: row.accounting_sync_status,
      recordedBy: row.recorded_by_name,
      approvedBy: row.approved_by_name ?? undefined,
      approvedAt: row.approved_at ? new Date(row.approved_at).toISOString() : undefined,
      createdAt: new Date(row.created_at).toISOString(),
    };
  }
}
