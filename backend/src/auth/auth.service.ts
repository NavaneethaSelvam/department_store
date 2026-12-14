import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { JwtTokenService } from './jwt.service';
import { PasswordService } from './password.service';
import { AuthenticatedUser, JwtPayload, ROLE_PERMISSIONS } from './auth.types';
import { LoginDto, UpdateProfileDto } from './dto/login.dto';

const ROLE_NAMES = {
  SUPER_ADMIN: 'Super Admin',
  STORE_MANAGER: 'Store Manager',
  CASHIER: 'Cashier',
  INVENTORY_STAFF: 'Inventory Staff',
} as const;

@Injectable()
export class AuthService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly passwords: PasswordService,
    private readonly tokens: JwtTokenService,
  ) {}

  async login(dto: LoginDto) {
    const row = await this.findByEmail(dto.email);
    if (!row || row.status !== 'ACTIVE' || !(await this.passwords.verify(dto.password, row.password_hash))) {
      throw new UnauthorizedException('Invalid email or password');
    }
    const user = await this.toSafeUser(row);
    const accessToken = this.tokens.sign({
      sub: user.id,
      email: user.email,
      roleId: user.roleId,
      permissions: user.role.permissions,
    });
    return { accessToken, user };
  }

  async me(payload: JwtPayload): Promise<AuthenticatedUser> {
    const row = await this.findById(payload.sub);
    if (!row || row.status !== 'ACTIVE') {
      throw new UnauthorizedException('User is inactive or no longer exists');
    }
    return this.toSafeUser(row);
  }

  async updateProfile(payload: JwtPayload, dto: UpdateProfileDto): Promise<AuthenticatedUser> {
    const row = await this.findById(payload.sub);
    if (!row || row.status !== 'ACTIVE') {
      throw new UnauthorizedException('User is inactive or no longer exists');
    }

    const pairs: string[] = [];
    const vals: unknown[] = [];
    const add = (col: string, val: unknown) => {
      vals.push(val);
      pairs.push(`${col} = $${vals.length}`);
    };

    if (dto.name !== undefined) add('name', dto.name.trim());
    if (dto.mobile !== undefined) add('mobile', dto.mobile.trim());

    if (dto.newPassword) {
      if (!dto.currentPassword || !(await this.passwords.verify(dto.currentPassword, row.password_hash))) {
        throw new BadRequestException('Current password is incorrect');
      }
      add('password_hash', await this.passwords.hash(dto.newPassword));
    }

    if (pairs.length > 0) {
      vals.push(payload.sub);
      await this.dataSource.query(
        `UPDATE users SET ${pairs.join(', ')}, updated_at = now() WHERE id = $${vals.length}`,
        vals,
      );
    }

    const updated = await this.findById(payload.sub);
    return this.toSafeUser(updated!);
  }

  async verifySupervisorPin(pin: string) {
    const rows = await this.dataSource.query(
      `SELECT id, name, role_id, pin_code
       FROM users
       WHERE status = 'ACTIVE'
         AND role_id IN ('SUPER_ADMIN', 'STORE_MANAGER')
         AND pin_code IS NOT NULL`,
    );

    for (const r of rows) {
      if (await this.passwords.verify(pin, String(r.pin_code))) {
        return {
          authorized: true,
          authorizerId: String(r.id),
          authorizerName: String(r.name),
          roleId: String(r.role_id),
          authorizer: {
            id: String(r.id),
            name: String(r.name),
            roleId: String(r.role_id),
          },
        };
      }
    }

    throw new UnauthorizedException('Invalid supervisor authorization PIN');
  }

  private async findByEmail(email: string): Promise<Record<string, any> | null> {
    const rows = await this.dataSource.query(
      'SELECT id, name, email, mobile, role_id, status, password_hash, created_at FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1',
      [email.trim()],
    );
    return rows[0] ?? null;
  }

  private async findById(id: string): Promise<Record<string, any> | null> {
    const rows = await this.dataSource.query(
      'SELECT id, name, email, mobile, role_id, status, password_hash, created_at FROM users WHERE id = $1 LIMIT 1',
      [id],
    );
    return rows[0] ?? null;
  }

  private async resolveRolePermissions(roleId: keyof typeof ROLE_PERMISSIONS): Promise<string[]> {
    const defaults = ROLE_PERMISSIONS[roleId] ?? [];
    try {
      const rows = await this.dataSource.query(
        'SELECT permissions FROM role_permissions WHERE role_id = $1 LIMIT 1',
        [roleId],
      );
      if (rows[0] && Array.isArray(rows[0].permissions)) {
        return rows[0].permissions.map(String);
      }
    } catch {
      // Fallback to static ROLE_PERMISSIONS if role_permissions table not migrated yet
    }
    return defaults;
  }

  private async toSafeUser(row: Record<string, any>): Promise<AuthenticatedUser> {
    const roleId = row.role_id as keyof typeof ROLE_PERMISSIONS;
    const permissions = await this.resolveRolePermissions(roleId);
    return {
      id: String(row.id),
      name: row.name,
      email: row.email,
      mobile: row.mobile ?? '',
      roleId,
      status: row.status,
      avatarInitials: String(row.name)
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part: string) => part[0])
        .join('')
        .toUpperCase(),
      createdAt: new Date(row.created_at).toISOString(),
      role: { id: roleId, name: ROLE_NAMES[roleId], permissions },
    };
  }
}
