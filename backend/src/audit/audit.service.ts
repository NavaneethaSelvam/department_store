import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { JwtPayload } from '../auth/auth.types';

export interface AuditLogInput {
  user?: Pick<JwtPayload, 'sub' | 'email' | 'roleId'> | null;
  userName?: string;
  module: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  beforeData?: Record<string, unknown> | null;
  afterData?: Record<string, unknown> | null;
  correlationId?: string;
}

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordHash',
  'password_hash',
  'accessToken',
  'token',
  'jwt',
  'cvv',
  'pin',
  'pinCode',
  'cardNumber',
  'secret',
]);

function sanitizeAuditData(data?: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!data) return null;
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (SENSITIVE_KEYS.has(key)) continue;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      clean[key] = sanitizeAuditData(value as Record<string, unknown>);
    } else {
      clean[key] = value;
    }
  }
  return clean;
}

@Injectable()
export class AuditService {
  constructor(private readonly dataSource: DataSource) {}

  async log(input: AuditLogInput, manager?: EntityManager): Promise<void> {
    const id = `AUD-${randomUUID()}`;
    const userId = input.user?.sub ?? null;
    const roleId = input.user?.roleId ?? 'SYSTEM';
    let userName = input.userName;

    if (!userName && userId) {
      const exec = manager ?? this.dataSource;
      const rows = await exec.query('SELECT name FROM users WHERE id = $1 LIMIT 1', [userId]);
      userName = rows[0]?.name ?? input.user?.email ?? 'Staff';
    }

    const executor = manager ?? this.dataSource;
    await executor.query(
      `INSERT INTO audit_logs (
         id, user_id, user_name, role_id, module, action, entity_type, entity_id,
         details, before_data, after_data, correlation_id
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,$12)`,
      [
        id,
        userId,
        userName || 'System',
        roleId,
        input.module,
        input.action,
        input.entityType,
        input.entityId,
        input.details,
        input.beforeData ? JSON.stringify(sanitizeAuditData(input.beforeData)) : null,
        input.afterData ? JSON.stringify(sanitizeAuditData(input.afterData)) : null,
        input.correlationId ?? null,
      ],
    );
  }

  async list(query: {
    module?: string;
    entityType?: string;
    fromDate?: string;
    toDate?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.min(200, Math.max(1, Number(query.limit ?? 50)));
    const values: unknown[] = [];
    const where: string[] = [];

    if (query.module && query.module !== 'ALL') {
      values.push(query.module);
      where.push(`module = $${values.length}`);
    }
    if (query.entityType) {
      values.push(query.entityType);
      where.push(`entity_type = $${values.length}`);
    }
    if (query.fromDate) {
      values.push(query.fromDate);
      where.push(`created_at::date >= $${values.length}::date`);
    }
    if (query.toDate) {
      values.push(query.toDate);
      where.push(`created_at::date <= $${values.length}::date`);
    }
    if (query.search?.trim()) {
      values.push(`%${query.search.trim().toLowerCase()}%`);
      where.push(
        `(LOWER(user_name) LIKE $${values.length} OR LOWER(action) LIKE $${values.length} OR LOWER(entity_id) LIKE $${values.length} OR LOWER(details) LIKE $${values.length})`,
      );
    }

    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const countRows = await this.dataSource.query(
      `SELECT COUNT(*)::int AS count FROM audit_logs ${clause}`,
      values,
    );
    values.push(limit, (page - 1) * limit);
    const rows = await this.dataSource.query(
      `SELECT id, user_id, user_name, role_id, module, action, entity_type, entity_id,
              details, before_data, after_data, correlation_id, created_at
       FROM audit_logs ${clause}
       ORDER BY created_at DESC
       LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );

    return {
      items: rows.map((row: Record<string, any>) => ({
        id: String(row.id),
        userId: row.user_id ?? 'SYSTEM',
        userName: row.user_name,
        roleId: row.role_id,
        module: row.module,
        action: row.action,
        entityType: row.entity_type,
        entityId: row.entity_id,
        reference: row.entity_id,
        details: row.details,
        beforeData: row.before_data ?? undefined,
        afterData: row.after_data ?? undefined,
        correlationId: row.correlation_id ?? undefined,
        createdAt: new Date(row.created_at).toISOString(),
      })),
      page,
      limit,
      total: Number(countRows[0]?.count ?? 0),
    };
  }
}
