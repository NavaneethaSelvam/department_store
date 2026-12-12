import { Injectable, UnauthorizedException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { JwtTokenService } from './jwt.service';
import { PasswordService } from './password.service';
import { AuthenticatedUser, JwtPayload, ROLE_PERMISSIONS } from './auth.types';
import { LoginDto } from './dto/login.dto';

const ROLE_NAMES = { SUPER_ADMIN: 'Super Admin', STORE_MANAGER: 'Store Manager', CASHIER: 'Cashier', INVENTORY_STAFF: 'Inventory Staff' } as const;

@Injectable()
export class AuthService {
  constructor(private readonly dataSource: DataSource, private readonly passwords: PasswordService, private readonly tokens: JwtTokenService) {}

  async login(dto: LoginDto) {
    const row = await this.findByEmail(dto.email);
    if (!row || row.status !== 'ACTIVE' || !(await this.passwords.verify(dto.password, row.password_hash))) {
      throw new UnauthorizedException('Invalid email or password');
    }
    const user = this.toSafeUser(row);
    const accessToken = this.tokens.sign({ sub: user.id, email: user.email, roleId: user.roleId, permissions: user.role.permissions });
    return { accessToken, user };
  }

  async me(payload: JwtPayload): Promise<AuthenticatedUser> {
    const row = await this.findById(payload.sub);
    if (!row || row.status !== 'ACTIVE') throw new UnauthorizedException('User is inactive or no longer exists');
    return this.toSafeUser(row);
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

  private toSafeUser(row: Record<string, any>): AuthenticatedUser {
    const roleId = row.role_id as keyof typeof ROLE_PERMISSIONS;
    const permissions = ROLE_PERMISSIONS[roleId] ?? [];
    return {
      id: String(row.id), name: row.name, email: row.email, mobile: row.mobile ?? '', roleId,
      status: row.status, avatarInitials: String(row.name).split(/\s+/).filter(Boolean).slice(0, 2).map((part: string) => part[0]).join('').toUpperCase(),
      createdAt: new Date(row.created_at).toISOString(), role: { id: roleId, name: ROLE_NAMES[roleId], permissions },
    };
  }
}
