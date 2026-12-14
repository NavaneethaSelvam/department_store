import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { JwtPayload, ROLE_PERMISSIONS, RoleId } from '../auth/auth.types';
import { PasswordService } from '../auth/password.service';
import { extractFirstRow } from '../common/money.util';
import { CreateUserDto, UpdateRolePermissionsDto, UpdateUserDto } from './users.dto';

const ROLE_NAMES: Record<RoleId, string> = {
  SUPER_ADMIN: 'Super Admin',
  STORE_MANAGER: 'Store Manager',
  CASHIER: 'Cashier',
  INVENTORY_STAFF: 'Inventory Staff',
};

@Injectable()
export class UsersService {
  constructor(
    private readonly db: DataSource,
    private readonly passwords: PasswordService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    const rows = await this.db.query(
      `SELECT id, name, email, mobile, role_id, status, pin_code, created_at
       FROM users ORDER BY name ASC`,
    );
    return rows.map((r: Record<string, any>) => this.toSafeUser(r));
  }

  async create(dto: CreateUserDto, actor: JwtPayload, correlationId?: string) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.db.query(
      'SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1',
      [email],
    );
    if (existing[0]) {
      throw new ConflictException('A staff account with this email already exists');
    }

    const id = `USR-${randomUUID()}`;
    const passwordHash = await this.passwords.hash(dto.password);
    const pinHash = dto.pinCode ? await this.passwords.hash(dto.pinCode) : null;

    try {
      const rows = await this.db.query(
        `INSERT INTO users (id, name, email, mobile, role_id, status, password_hash, pin_code)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         RETURNING id, name, email, mobile, role_id, status, pin_code, created_at`,
        [
          id,
          dto.name.trim(),
          email,
          dto.mobile.trim(),
          dto.roleId,
          dto.status ?? 'ACTIVE',
          passwordHash,
          pinHash,
        ],
      );
      const created = this.toSafeUser(rows[0]);
      await this.audit.log({
        user: actor,
        module: 'USERS',
        action: 'USER_CREATED',
        entityType: 'User',
        entityId: id,
        details: `Created staff account ${created.name} (${created.roleId})`,
        afterData: created,
        correlationId,
      });
      return created;
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException('Email is already registered');
      throw e;
    }
  }

  async update(id: string, dto: UpdateUserDto, actor: JwtPayload, correlationId?: string) {
    const currentRows = await this.db.query(
      `SELECT id, name, email, mobile, role_id, status, pin_code, created_at FROM users WHERE id = $1 LIMIT 1`,
      [id],
    );
    if (!currentRows[0]) throw new NotFoundException('User not found');
    const current = this.toSafeUser(currentRows[0]);

    if (id === actor.sub && dto.status === 'INACTIVE') {
      throw new BadRequestException('You cannot deactivate your own active session account');
    }
    if (id === actor.sub && dto.roleId && dto.roleId !== 'SUPER_ADMIN') {
      throw new BadRequestException('You cannot downgrade your own Super Admin role');
    }

    if (dto.email && dto.email.trim().toLowerCase() !== current.email.toLowerCase()) {
      const dup = await this.db.query(
        'SELECT id FROM users WHERE LOWER(email) = LOWER($1) AND id <> $2 LIMIT 1',
        [dto.email.trim(), id],
      );
      if (dup[0]) throw new ConflictException('Email is already registered to another user');
    }

    const pairs: string[] = [];
    const vals: unknown[] = [];
    const add = (col: string, val: unknown) => {
      vals.push(val);
      pairs.push(`${col} = $${vals.length}`);
    };

    if (dto.name !== undefined) add('name', dto.name.trim());
    if (dto.email !== undefined) add('email', dto.email.trim().toLowerCase());
    if (dto.mobile !== undefined) add('mobile', dto.mobile.trim());
    if (dto.roleId !== undefined) add('role_id', dto.roleId);
    if (dto.status !== undefined) add('status', dto.status);
    if (dto.password !== undefined) add('password_hash', await this.passwords.hash(dto.password));
    if (dto.pinCode !== undefined) {
      add('pin_code', dto.pinCode ? await this.passwords.hash(dto.pinCode) : null);
    }

    if (!pairs.length) return current;
    vals.push(id);
    const result = await this.db.query(
      `UPDATE users SET ${pairs.join(', ')}, updated_at = now() WHERE id = $${vals.length}
       RETURNING id, name, email, mobile, role_id, status, pin_code, created_at`,
      vals,
    );
    const updatedRow = extractFirstRow(result);
    if (!updatedRow) throw new NotFoundException('User not found');
    const updated = this.toSafeUser(updatedRow);

    await this.audit.log({
      user: actor,
      module: 'USERS',
      action: 'USER_UPDATED',
      entityType: 'User',
      entityId: id,
      details: `Updated staff account ${updated.name}`,
      beforeData: current,
      afterData: updated,
      correlationId,
    });
    return updated;
  }

  async listRoles() {
    const dbRows = await this.db.query('SELECT role_id, permissions FROM role_permissions');
    const overrides = new Map<string, string[]>();
    for (const r of dbRows) {
      if (Array.isArray(r.permissions)) {
        overrides.set(String(r.role_id), r.permissions.map(String));
      }
    }

    return (Object.keys(ROLE_PERMISSIONS) as RoleId[]).map((roleId) => ({
      id: roleId,
      name: ROLE_NAMES[roleId],
      permissions: overrides.get(roleId) ?? ROLE_PERMISSIONS[roleId],
    }));
  }

  async updateRolePermissions(
    roleId: string,
    dto: UpdateRolePermissionsDto,
    actor: JwtPayload,
    correlationId?: string,
  ) {
    if (!(roleId in ROLE_PERMISSIONS)) {
      throw new BadRequestException(`Unknown roleId: ${roleId}`);
    }
    const typedRole = roleId as RoleId;
    const cleaned = Array.from(new Set(dto.permissions.map((p) => p.trim()).filter(Boolean)));
    if (typedRole === 'SUPER_ADMIN') {
      for (const reqPerm of ['users.manage', 'settings.manage', 'audit.view']) {
        if (!cleaned.includes(reqPerm)) cleaned.push(reqPerm);
      }
    }

    await this.db.query(
      `INSERT INTO role_permissions (role_id, permissions, updated_at)
       VALUES ($1, $2::jsonb, now())
       ON CONFLICT (role_id) DO UPDATE SET permissions = $2::jsonb, updated_at = now()`,
      [typedRole, JSON.stringify(cleaned)],
    );

    await this.audit.log({
      user: actor,
      module: 'USERS',
      action: 'ROLE_PERMISSIONS_UPDATED',
      entityType: 'Role',
      entityId: typedRole,
      details: `Updated permissions for ${ROLE_NAMES[typedRole]} (${cleaned.length} permissions)`,
      afterData: { roleId: typedRole, permissions: cleaned },
      correlationId,
    });

    return {
      id: typedRole,
      name: ROLE_NAMES[typedRole],
      permissions: cleaned,
    };
  }

  private toSafeUser(row: Record<string, any>) {
    const name = String(row.name ?? '');
    return {
      id: String(row.id),
      name,
      email: String(row.email),
      mobile: String(row.mobile ?? ''),
      roleId: row.role_id as RoleId,
      status: row.status as 'ACTIVE' | 'INACTIVE',
      hasPin: Boolean(row.pin_code),
      avatarInitials: name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0])
        .join('')
        .toUpperCase(),
      createdAt: new Date(row.created_at).toISOString(),
    };
  }
}
