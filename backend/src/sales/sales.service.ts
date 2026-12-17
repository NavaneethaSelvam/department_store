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
import { GstCalculatorService } from '../common/gst-calculator.service';
import { IdempotencyService } from '../common/idempotency.service';
import { InvoiceNumberService } from '../common/invoice-number.service';
import { formatMoney, fromPaise, toPaise } from '../common/money.util';
import { normalizePaymentMethodInput } from '../common/permissions.guard';
import { CustomersService } from '../customers/customers.service';
import { buildGstInvoicePdfBuffer } from '../gst/pdf-invoice.util';
import {
  INVENTORY_PORT,
  PRODUCT_CATALOG_PORT,
} from '../integration/member1/member1.ports';
import type {
  InventoryPort,
  ProductCatalogPort,
} from '../integration/member1/member1.ports';
import { PaymentsService, SinglePaymentMethod } from '../payments/payments.service';
import { SettingsService } from '../settings/settings.service';
import { CreateSaleDto, SaleQueryDto } from './dto/sale.dto';

@Injectable()
export class SalesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly gstCalculator: GstCalculatorService,
    private readonly invoiceNumbers: InvoiceNumberService,
    private readonly idempotency: IdempotencyService,
    private readonly settingsService: SettingsService,
    private readonly customersService: CustomersService,
    private readonly paymentsService: PaymentsService,
    private readonly audit: AuditService,
    @Inject(PRODUCT_CATALOG_PORT) private readonly productCatalog: ProductCatalogPort,
    @Inject(INVENTORY_PORT) private readonly inventory: InventoryPort,
  ) {}

  async createSale(dto: CreateSaleDto, actor: JwtPayload, correlationId?: string) {
    const paymentMethod = normalizePaymentMethodInput(dto.paymentMethod);

    if (paymentMethod === 'CREDIT' && !actor.permissions.includes('pos.credit_sale')) {
      throw new ForbiddenException('Credit sales require pos.credit_sale permission');
    }

    const keys = Array.from(new Set(dto.items.map((i) => i.sellableKey)));
    const catalogMap = await this.productCatalog.getSellableItems(keys);

    const lineInputs = dto.items.map((item) => {
      const product = catalogMap.get(item.sellableKey);
      if (!product) {
        throw new NotFoundException(`Product "${item.sellableKey}" was not found in catalog`);
      }
      if (!product.isActive) {
        throw new BadRequestException(`Product "${product.name}" is inactive and cannot be billed`);
      }
      if (product.availableStock !== undefined && product.availableStock < item.quantity) {
        throw new BadRequestException(
          `Insufficient stock for "${product.name}": available ${product.availableStock}, requested ${item.quantity}`,
        );
      }
      return {
        sellableKey: product.sellableKey,
        productId: product.productId,
        variantId: product.variantId ?? null,
        productName: product.name,
        variantLabel: product.variantLabel ?? null,
        sku: product.sku,
        barcode: product.barcode,
        hsnCode: product.hsnCode,
        unit: product.unit,
        quantity: item.quantity,
        unitPrice: product.sellingPrice,
        purchasePrice: product.purchasePrice,
        gstRate: product.gstRate,
        discountType: item.discountType ?? 'FLAT',
        discountValue: item.discountValue ?? 0,
      };
    });

    const payloadHash = this.idempotency.hashPayload({
      items: dto.items,
      customerId: dto.customerId ?? null,
      billDiscountType: dto.billDiscountType ?? 'FLAT',
      billDiscountValue: dto.billDiscountValue ?? 0,
      isInterState: dto.isInterState ?? false,
      paymentMethod,
      splitPayments: dto.splitPayments ?? null,
    });

    const saleRecord = await this.dataSource.transaction(async (manager) => {
      const existing = await this.idempotency.findExisting<Record<string, unknown>>(
        manager,
        'SALE_CREATE',
        dto.idempotencyKey,
        payloadHash,
      );
      if (existing) {
        return existing;
      }

      const settings = await this.settingsService.getSettings(manager);
      if (!settings.enabledPaymentMethods.includes(paymentMethod)) {
        throw new BadRequestException(`Payment method ${paymentMethod} is currently disabled in Store Settings`);
      }

      const userRows = await manager.query('SELECT name FROM users WHERE id = $1 LIMIT 1', [actor.sub]);
      const cashierName = String(userRows[0]?.name ?? actor.email);

      let customer: Record<string, any> | null = null;
      if (dto.customerId) {
        const custRows = await manager.query(
          `SELECT id, name, mobile, gstin, address, credit_enabled, credit_limit, outstanding_balance, status
           FROM customers WHERE id = $1 FOR UPDATE`,
          [dto.customerId],
        );
        customer = custRows[0] ?? null;
        if (!customer) throw new NotFoundException('Customer not found');
        if (customer.status !== 'ACTIVE') {
          throw new BadRequestException('Selected customer account is inactive');
        }
      }

      if (paymentMethod === 'CREDIT') {
        if (!customer) {
          throw new BadRequestException('A registered active customer is required for credit billing');
        }
        if (!customer.credit_enabled) {
          throw new BadRequestException(`Credit billing is not enabled for ${customer.name}`);
        }
      }

      const customerStateCode = customer?.gstin ? String(customer.gstin).slice(0, 2) : null;
      const isInterState = customerStateCode
        ? customerStateCode !== settings.storeStateCode
        : Boolean(dto.isInterState);

      const totals = this.gstCalculator.calculateSale({
        items: lineInputs,
        billDiscountType: dto.billDiscountType ?? settings.discountSettings.overallBill.type,
        billDiscountValue: dto.billDiscountValue ?? 0,
        isInterState,
        discountSettings: settings.discountSettings,
      });

      const grandTotalPaise = totals.grandTotalPaise;
      let paidAmountPaise = 0;
      let creditAmountPaise = 0;
      let amountTenderedPaise: number | null = null;
      let changeGivenPaise: number | null = null;
      let paymentStatus: 'PAID' | 'PARTIAL' | 'PENDING' = 'PAID';

      const splitLegs: Array<{ method: SinglePaymentMethod; amountPaise: number; reference?: string }> = [];

      if (paymentMethod === 'CREDIT') {
        creditAmountPaise = grandTotalPaise;
        paymentStatus = 'PENDING';
        const newOutstandingPaise = toPaise(customer!.outstanding_balance) + creditAmountPaise;
        const limitPaise = toPaise(customer!.credit_limit);
        if (newOutstandingPaise > limitPaise) {
          throw new BadRequestException(
            `Credit limit exceeded for ${customer!.name} (Limit: ₹${formatMoney(limitPaise)}, Projected Due: ₹${formatMoney(newOutstandingPaise)})`,
          );
        }
      } else if (paymentMethod === 'SPLIT') {
        if (!dto.splitPayments || dto.splitPayments.length === 0) {
          throw new BadRequestException('Split payment breakdown is required');
        }
        let splitSumPaise = 0;
        for (const leg of dto.splitPayments) {
          const legMethod = normalizePaymentMethodInput(leg.method);
          if (legMethod === 'SPLIT' || legMethod === 'CREDIT') {
            throw new BadRequestException(`Split payment leg cannot be ${legMethod}`);
          }
          const legPaise = toPaise(leg.amount);
          if (legPaise <= 0) {
            throw new BadRequestException('Each split payment amount must be positive');
          }
          splitSumPaise += legPaise;
          splitLegs.push({ method: legMethod, amountPaise: legPaise, reference: leg.reference });
        }
        if (splitSumPaise > grandTotalPaise) {
          throw new BadRequestException('Split payment total cannot exceed invoice grand total');
        }
        if (splitSumPaise !== grandTotalPaise) {
          throw new BadRequestException(
            `Split payment total (₹${formatMoney(splitSumPaise)}) must equal grand total (₹${formatMoney(grandTotalPaise)})`,
          );
        }
        paidAmountPaise = splitSumPaise;
        paymentStatus = 'PAID';
      } else {
        paidAmountPaise = grandTotalPaise;
        paymentStatus = 'PAID';
        if (paymentMethod === 'CASH' && dto.amountTendered !== undefined) {
          amountTenderedPaise = toPaise(dto.amountTendered);
          if (amountTenderedPaise < grandTotalPaise) {
            throw new BadRequestException('Cash tendered is less than the grand total');
          }
          changeGivenPaise = amountTenderedPaise - grandTotalPaise;
        }
        splitLegs.push({
          method: paymentMethod,
          amountPaise: grandTotalPaise,
          reference: dto.paymentReference,
        });
      }

      const saleId = `SAL-${randomUUID()}`;
      const invoiceNumber = await this.invoiceNumbers.allocateNextInvoiceNumber(manager);

      await manager.query(
        `INSERT INTO sales (
           id, invoice_number, cashier_id, cashier_name, customer_id, customer_name,
           customer_mobile, customer_gstin, store_name_snapshot, store_address_snapshot,
           store_gstin_snapshot, store_state_snapshot, store_state_code_snapshot,
           invoice_footer_snapshot, is_inter_state, gross_subtotal, item_discounts_total,
           bill_discount_type, bill_discount_value, bill_discount_amount, total_discount,
           taxable_total, cgst_total, sgst_total, igst_total, gst_total, round_off,
           grand_total, paid_amount, credit_amount, payment_method, payment_status,
           payment_reference, amount_tendered, change_given, status, idempotency_key
         ) VALUES (
           $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,
           $22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,'COMPLETED',$36
         )`,
        [
          saleId,
          invoiceNumber,
          actor.sub,
          cashierName,
          customer ? customer.id : null,
          customer ? customer.name : 'Walk-in Customer',
          customer ? customer.mobile : null,
          customer ? customer.gstin : null,
          settings.storeName,
          settings.storeAddress,
          settings.gstin,
          settings.storeState,
          settings.storeStateCode,
          settings.invoiceFooter,
          isInterState,
          formatMoney(totals.grossSubtotalPaise),
          formatMoney(totals.itemDiscountsTotalPaise),
          settings.discountSettings.overallBill.type,
          formatMoney(toPaise(dto.billDiscountValue ?? 0)),
          formatMoney(totals.billDiscountAmountPaise),
          formatMoney(totals.totalDiscountPaise),
          formatMoney(totals.taxableTotalPaise),
          formatMoney(totals.cgstTotalPaise),
          formatMoney(totals.sgstTotalPaise),
          formatMoney(totals.igstTotalPaise),
          formatMoney(totals.gstTotalPaise),
          formatMoney(totals.roundOffPaise),
          formatMoney(totals.grandTotalPaise),
          formatMoney(paidAmountPaise),
          formatMoney(creditAmountPaise),
          paymentMethod,
          paymentStatus,
          dto.paymentReference?.trim() || null,
          amountTenderedPaise !== null ? formatMoney(amountTenderedPaise) : null,
          changeGivenPaise !== null ? formatMoney(changeGivenPaise) : null,
          dto.idempotencyKey,
        ],
      );

      for (const line of totals.lines) {
        await manager.query(
          `INSERT INTO sales_items (
             id, sale_id, sellable_key, product_id, variant_id, product_name, variant_label,
             sku, barcode, hsn_code, unit, quantity, returned_qty, unit_price, purchase_price,
             discount_type, discount_value, item_discount_amount, bill_discount_share,
             taxable_amount, gst_rate, cgst_amount, sgst_amount, igst_amount, line_total
           ) VALUES (
             $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,0,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24
           )`,
          [
            `SIT-${randomUUID()}`,
            saleId,
            line.sellableKey,
            line.productId,
            line.variantId,
            line.productName,
            line.variantLabel,
            line.sku,
            line.barcode,
            line.hsnCode,
            line.unit,
            line.quantity,
            formatMoney(line.unitPricePaise),
            formatMoney(line.purchasePricePaise),
            line.discountType,
            formatMoney(line.discountValuePaise),
            formatMoney(line.itemDiscountPaise),
            formatMoney(line.billDiscountSharePaise),
            formatMoney(line.taxablePaise),
            line.gstRate,
            formatMoney(line.cgstPaise),
            formatMoney(line.sgstPaise),
            formatMoney(line.igstPaise),
            formatMoney(line.lineTotalPaise),
          ],
        );
      }

      for (const leg of splitLegs) {
        await this.paymentsService.createPaymentEntry(manager, {
          paymentType: 'SALE_PAYMENT',
          saleId,
          customerId: customer ? customer.id : null,
          method: leg.method,
          amountPaise: leg.amountPaise,
          referenceNumber: leg.reference ?? dto.paymentReference,
          actor,
          actorName: cashierName,
          allocations: [{ saleId, amountPaise: leg.amountPaise }],
        });
      }

      if (dto.heldBillId) {
        await manager.query(
          `UPDATE held_bills SET status = 'RESUMED', updated_at = now() WHERE id = $1 AND status = 'HELD'`,
          [dto.heldBillId],
        );
      }

      const invResult = await this.inventory.deductSaleStock({
        saleId,
        invoiceNumber,
        items: totals.lines.map((l) => ({
          sellableKey: l.sellableKey,
          productId: l.productId,
          variantId: l.variantId,
          quantity: l.quantity,
        })),
        userId: actor.sub,
        manager,
      });

      await manager.query(
        `UPDATE sales SET inventory_sync_status = $2, inventory_sync_note = $3 WHERE id = $1`,
        [saleId, invResult.status, invResult.reason ?? null],
      );

      if (customer) {
        await this.customersService.recalculateOutstandingBalance(customer.id, manager);
      }

      const fullSale = await this.loadSaleById(saleId, manager);

      await this.audit.log(
        {
          user: actor,
          userName: cashierName,
          module: 'POS',
          action: 'SALE_CREATED',
          entityType: 'Sale',
          entityId: saleId,
          details: `Created GST invoice ${invoiceNumber} for ₹${formatMoney(grandTotalPaise)} (${paymentMethod})`,
          afterData: {
            invoiceNumber,
            grandTotal: fromPaise(grandTotalPaise),
            paymentMethod,
            inventorySyncStatus: invResult.status,
          },
          correlationId,
        },
        manager,
      );

      await this.idempotency.record(manager, 'SALE_CREATE', dto.idempotencyKey, payloadHash, fullSale);
      return fullSale;
    });

    return saleRecord;
  }

  async listSales(query: SaleQueryDto, actor: JwtPayload) {
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 25)));
    const values: unknown[] = [];
    const where: string[] = [];

    if (actor.roleId === 'CASHIER' && !actor.permissions.includes('reports.sales')) {
      values.push(actor.sub);
      where.push(`s.cashier_id = $${values.length}`);
    }
    if (query.search?.trim()) {
      values.push(`%${query.search.trim().toLowerCase()}%`);
      where.push(
        `(LOWER(s.invoice_number) LIKE $${values.length} OR LOWER(s.customer_name) LIKE $${values.length} OR LOWER(COALESCE(s.customer_mobile, '')) LIKE $${values.length} OR LOWER(COALESCE(s.customer_gstin, '')) LIKE $${values.length} OR LOWER(s.cashier_name) LIKE $${values.length})`,
      );
    }
    if (query.fromDate) {
      values.push(query.fromDate);
      where.push(`s.created_at::date >= $${values.length}::date`);
    }
    if (query.toDate) {
      values.push(query.toDate);
      where.push(`s.created_at::date <= $${values.length}::date`);
    }
    if (query.customerId) {
      values.push(query.customerId);
      where.push(`s.customer_id = $${values.length}`);
    }
    if (query.paymentMethod && query.paymentMethod !== 'ALL') {
      values.push(normalizePaymentMethodInput(query.paymentMethod));
      where.push(`s.payment_method = $${values.length}`);
    }
    if (query.status) {
      values.push(query.status);
      where.push(`s.status = $${values.length}`);
    }

    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const countRows = await this.dataSource.query(
      `SELECT COUNT(*)::int AS count FROM sales s ${clause}`,
      values,
    );

    values.push(limit, (page - 1) * limit);
    const rows = await this.dataSource.query(
      `SELECT s.* FROM sales s ${clause} ORDER BY s.created_at DESC LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );

    const items = await Promise.all(
      rows.map((row: Record<string, any>) => this.hydrateSaleRow(row, this.dataSource)),
    );

    return {
      items,
      page,
      limit,
      total: Number(countRows[0]?.count ?? 0),
    };
  }

  async findOne(id: string, actor?: JwtPayload) {
    const sale = await this.loadSaleById(id, this.dataSource);
    if (
      actor &&
      actor.roleId === 'CASHIER' &&
      !actor.permissions.includes('reports.sales') &&
      sale.cashierId !== actor.sub
    ) {
      throw new ForbiddenException('Cashiers can only view their own assigned billing history');
    }
    return sale;
  }

  async getInvoice(id: string, actor?: JwtPayload) {
    const sale = await this.findOne(id, actor);
    const rateSummaryMap: Record<
      number,
      { gstRate: number; taxableAmount: number; cgstAmount: number; sgstAmount: number; igstAmount: number; totalAmount: number }
    > = {};

    for (const item of sale.items) {
      const rate = item.gstRate;
      if (!rateSummaryMap[rate]) {
        rateSummaryMap[rate] = {
          gstRate: rate,
          taxableAmount: 0,
          cgstAmount: 0,
          sgstAmount: 0,
          igstAmount: 0,
          totalAmount: 0,
        };
      }
      const bucket = rateSummaryMap[rate];
      bucket.taxableAmount = fromPaise(toPaise(bucket.taxableAmount) + toPaise(item.taxableAmount));
      bucket.cgstAmount = fromPaise(toPaise(bucket.cgstAmount) + toPaise(item.cgstAmount));
      bucket.sgstAmount = fromPaise(toPaise(bucket.sgstAmount) + toPaise(item.sgstAmount));
      bucket.igstAmount = fromPaise(toPaise(bucket.igstAmount) + toPaise(item.igstAmount));
      bucket.totalAmount = fromPaise(toPaise(bucket.totalAmount) + toPaise(item.lineTotal));
    }

    return {
      ...sale,
      isDuplicate: sale.reprintCount > 0,
      taxSummaryByRate: Object.values(rateSummaryMap).sort((a, b) => a.gstRate - b.gstRate),
    };
  }

  async printInvoice(
    id: string,
    options: { format?: string; reprint?: boolean },
    actor: JwtPayload,
    correlationId?: string,
  ) {
    let sale = await this.findOne(id, actor);

    if (options.reprint) {
      if (!actor.permissions.includes('invoices.reprint')) {
        throw new ForbiddenException('Insufficient permission to reprint invoices');
      }
      await this.dataSource.transaction(async (manager) => {
        await manager.query(
          `UPDATE sales SET reprint_count = reprint_count + 1, updated_at = now() WHERE id = $1`,
          [id],
        );
        await this.audit.log(
          {
            user: actor,
            module: 'INVOICES',
            action: 'INVOICE_REPRINTED',
            entityType: 'Sale',
            entityId: id,
            details: `Reprinted GST invoice ${sale.invoiceNumber}`,
            correlationId,
          },
          manager,
        );
      });
      sale = await this.findOne(id, actor);
    }

    const invoicePayload = await this.getInvoice(id, actor);

    if (options.format === 'pdf') {
      const currentSettings = await this.settingsService.getSettings();
      const pdfBuffer = buildGstInvoicePdfBuffer({
        invoiceNumber: sale.invoiceNumber,
        createdAt: sale.createdAt,
        status: sale.status,
        isDuplicate: sale.reprintCount > 0,
        reprintCount: sale.reprintCount,
        storeName: sale.storeSnapshot.storeName,
        storeAddress: sale.storeSnapshot.storeAddress,
        storeGstin: sale.storeSnapshot.gstin,
        storeState: sale.storeSnapshot.storeState,
        storeStateCode: sale.storeSnapshot.storeStateCode,
        storeLogoUrl: currentSettings.storeLogoUrl,
        invoiceFooter: sale.storeSnapshot.invoiceFooter,
        customerName: sale.customerName,
        customerMobile: sale.customerMobile,
        customerGstin: sale.customerGstin,
        cashierName: sale.cashierName,
        isInterState: sale.isInterState,
        items: sale.items,
        grossSubtotal: sale.grossSubtotal,
        totalDiscount: sale.totalDiscount,
        taxableTotal: sale.taxableTotal,
        cgstTotal: sale.cgstTotal,
        sgstTotal: sale.sgstTotal,
        igstTotal: sale.igstTotal,
        roundOff: sale.roundOff,
        grandTotal: sale.grandTotal,
        paymentMethod: sale.paymentMethod,
        paymentStatus: sale.paymentStatus,
      });
      return {
        format: 'pdf' as const,
        filename: `${sale.invoiceNumber}${sale.reprintCount > 0 ? '-DUPLICATE' : ''}.pdf`,
        pdfBuffer,
        invoice: invoicePayload,
      };
    }

    return {
      format: options.format === 'thermal' ? ('thermal' as const) : ('a4' as const),
      invoice: invoicePayload,
    };
  }

  async cancelSale(id: string, reason: string, actor: JwtPayload, correlationId?: string) {
    return this.dataSource.transaction(async (manager) => {
      const saleRows = await manager.query('SELECT * FROM sales WHERE id = $1 FOR UPDATE', [id]);
      const row = saleRows[0];
      if (!row) throw new NotFoundException('Sale invoice not found');
      if (row.status === 'CANCELLED') {
        throw new BadRequestException('Invoice is already cancelled');
      }
      if (row.status === 'PARTIALLY_RETURNED' || row.status === 'RETURNED') {
        throw new BadRequestException('Cannot cancel an invoice that already has processed returns');
      }

      const userRows = await manager.query('SELECT name FROM users WHERE id = $1 LIMIT 1', [actor.sub]);
      const actorName = String(userRows[0]?.name ?? actor.email);

      await manager.query(
        `UPDATE sales SET
           status = 'CANCELLED',
           payment_status = 'CANCELLED',
           cancelled_reason = $2,
           cancelled_by = $3,
           cancelled_at = now(),
           updated_at = now()
         WHERE id = $1`,
        [id, reason.trim(), actorName],
      );

      await manager.query(
        `UPDATE payments SET status = 'REVERSED'
         WHERE sale_id = $1 AND payment_type = 'SALE_PAYMENT'`,
        [id],
      );

      const items = await manager.query('SELECT * FROM sales_items WHERE sale_id = $1', [id]);
      const invResult = await this.inventory.restoreCancelledSaleStock({
        saleId: id,
        invoiceNumber: row.invoice_number,
        items: items.map((it: Record<string, any>) => ({
          sellableKey: it.sellable_key,
          productId: it.product_id,
          variantId: it.variant_id,
          quantity: Number(it.quantity),
        })),
        userId: actor.sub,
        reason: reason.trim(),
        manager,
      });

      await manager.query(
        `UPDATE sales SET inventory_sync_status = $2, inventory_sync_note = $3 WHERE id = $1`,
        [id, invResult.status, invResult.reason ?? null],
      );

      if (row.customer_id) {
        await this.customersService.recalculateOutstandingBalance(row.customer_id, manager);
      }

      const updated = await this.loadSaleById(id, manager);

      await this.audit.log(
        {
          user: actor,
          userName: actorName,
          module: 'INVOICES',
          action: 'SALE_CANCELLED',
          entityType: 'Sale',
          entityId: id,
          details: `Cancelled invoice ${row.invoice_number}: ${reason.trim()}`,
          beforeData: { status: row.status, paymentStatus: row.payment_status },
          afterData: { status: 'CANCELLED', paymentStatus: 'CANCELLED', inventorySyncStatus: invResult.status },
          correlationId,
        },
        manager,
      );

      return updated;
    });
  }

  private async loadSaleById(id: string, exec: DataSource | EntityManager) {
    const rows = await exec.query('SELECT * FROM sales WHERE id = $1 LIMIT 1', [id]);
    if (!rows[0]) throw new NotFoundException('Sale invoice not found');
    return this.hydrateSaleRow(rows[0], exec);
  }

  private async hydrateSaleRow(row: Record<string, any>, exec: DataSource | EntityManager) {
    const [itemRows, paymentRows] = await Promise.all([
      exec.query('SELECT * FROM sales_items WHERE sale_id = $1 ORDER BY created_at ASC', [row.id]),
      exec.query(
        `SELECT id, receipt_number, payment_type, method, amount, reference_number, status, gateway_verified, paid_at
         FROM payments WHERE sale_id = $1 ORDER BY paid_at ASC`,
        [row.id],
      ),
    ]);

    const missingLabelKeys: string[] = Array.from(
      new Set<string>(
        itemRows
          .filter((item: Record<string, any>) => !item.variant_label)
          .map((item: Record<string, any>) => String(item.sellable_key)),
      ),
    );
    const catalogItems = missingLabelKeys.length
      ? await this.productCatalog.getSellableItems(missingLabelKeys)
      : new Map();

    const splitPayments = paymentRows
      .filter((p: Record<string, any>) => p.payment_type === 'SALE_PAYMENT')
      .map((p: Record<string, any>) => ({
        method: p.method,
        amount: Number(p.amount),
        reference: p.reference_number ?? undefined,
      }));

    return {
      id: String(row.id),
      invoiceNumber: row.invoice_number,
      createdAt: new Date(row.created_at).toISOString(),
      cashierId: row.cashier_id,
      cashierName: row.cashier_name,
      customerId: row.customer_id ?? undefined,
      customerName: row.customer_name,
      customerMobile: row.customer_mobile ?? undefined,
      customerGstin: row.customer_gstin ?? undefined,
      isInterState: Boolean(row.is_inter_state),
      storeSnapshot: {
        storeName: row.store_name_snapshot,
        storeAddress: row.store_address_snapshot,
        gstin: row.store_gstin_snapshot,
        storeState: row.store_state_snapshot,
        storeStateCode: row.store_state_code_snapshot,
        invoiceFooter: row.invoice_footer_snapshot ?? '',
      },
      items: itemRows.map((it: Record<string, any>) => ({
        id: String(it.id),
        sellableKey: it.sellable_key,
        productId: it.product_id,
        variantId: it.variant_id ?? undefined,
        name: it.product_name,
        variantLabel:
          it.variant_label ?? catalogItems.get(String(it.sellable_key))?.variantLabel ?? undefined,
        sku: it.sku,
        barcode: it.barcode ?? undefined,
        hsnCode: it.hsn_code,
        unit: it.unit,
        quantity: Number(it.quantity),
        returnedQty: Number(it.returned_qty),
        unitPrice: Number(it.unit_price),
        purchasePrice: Number(it.purchase_price),
        discountType: it.discount_type,
        discountValue: Number(it.discount_value),
        itemDiscountAmount: Number(it.item_discount_amount),
        billDiscountShare: Number(it.bill_discount_share),
        taxableAmount: Number(it.taxable_amount),
        gstRate: Number(it.gst_rate),
        cgstAmount: Number(it.cgst_amount),
        sgstAmount: Number(it.sgst_amount),
        igstAmount: Number(it.igst_amount),
        lineTotal: Number(it.line_total),
      })),
      grossSubtotal: Number(row.gross_subtotal),
      itemDiscountsTotal: Number(row.item_discounts_total),
      billDiscountType: row.bill_discount_type,
      billDiscountValue: Number(row.bill_discount_value),
      billDiscountAmount: Number(row.bill_discount_amount),
      totalDiscount: Number(row.total_discount),
      taxableTotal: Number(row.taxable_total),
      cgstTotal: Number(row.cgst_total),
      sgstTotal: Number(row.sgst_total),
      igstTotal: Number(row.igst_total),
      gstTotal: Number(row.gst_total),
      roundOff: Number(row.round_off),
      grandTotal: Number(row.grand_total),
      paidAmount: Number(row.paid_amount),
      creditAmount: Number(row.credit_amount),
      paymentMethod: row.payment_method,
      paymentStatus: row.payment_status,
      paymentReference: row.payment_reference ?? undefined,
      splitPayments: row.payment_method === 'SPLIT' ? splitPayments : undefined,
      payments: paymentRows.map((p: Record<string, any>) => ({
        id: String(p.id),
        receiptNumber: p.receipt_number,
        paymentType: p.payment_type,
        method: p.method,
        amount: Number(p.amount),
        referenceNumber: p.reference_number ?? undefined,
        status: p.status,
        gatewayVerified: Boolean(p.gateway_verified),
        paidAt: new Date(p.paid_at).toISOString(),
      })),
      amountTendered: row.amount_tendered !== null ? Number(row.amount_tendered) : undefined,
      changeGiven: row.change_given !== null ? Number(row.change_given) : undefined,
      status: row.status,
      reprintCount: Number(row.reprint_count),
      inventorySyncStatus: row.inventory_sync_status,
      inventorySyncNote: row.inventory_sync_note ?? undefined,
      cancelledReason: row.cancelled_reason ?? undefined,
      cancelledBy: row.cancelled_by ?? undefined,
      cancelledAt: row.cancelled_at ? new Date(row.cancelled_at).toISOString() : undefined,
    };
  }
}
