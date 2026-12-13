import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { JwtPayload } from '../auth/auth.types';

export const REQUIRED_PERMISSIONS_KEY = 'requiredPermissions';

export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata(REQUIRED_PERMISSIONS_KEY, permissions);

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(REQUIRED_PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const request = context.switchToHttp().getRequest<Request & { user?: JwtPayload }>();
    const userPermissions = request.user?.permissions ?? [];
    const hasAll = required.every((perm) => userPermissions.includes(perm));
    if (!hasAll) {
      throw new ForbiddenException(`Insufficient permission: requires ${required.join(', ')}`);
    }
    return true;
  }
}

export type AuthenticatedRequest = Request & { user: JwtPayload };

export function assertPermission(user: JwtPayload | undefined, permission: string, message?: string): void {
  if (!user?.permissions?.includes(permission)) {
    throw new ForbiddenException(message ?? `Insufficient permission (${permission})`);
  }
}

export function extractCorrelationId(req: Request): string | undefined {
  const header = req.headers['x-correlation-id'] ?? req.headers['x-request-id'];
  if (typeof header === 'string' && header.trim()) return header.trim().slice(0, 64);
  if (Array.isArray(header) && header[0]?.trim()) return header[0].trim().slice(0, 64);
  return undefined;
}

export function normalizePaymentMethodInput(method: string): 'CASH' | 'UPI' | 'GOOGLE_PAY' | 'PHONEPE' | 'CARD' | 'SPLIT' | 'CREDIT' {
  const upper = String(method ?? '').trim().toUpperCase();
  if (upper === 'GPAY') return 'GOOGLE_PAY';
  if (
    upper === 'CASH' ||
    upper === 'UPI' ||
    upper === 'GOOGLE_PAY' ||
    upper === 'PHONEPE' ||
    upper === 'CARD' ||
    upper === 'SPLIT' ||
    upper === 'CREDIT'
  ) {
    return upper;
  }
  throw new BadRequestException(`Unsupported payment method: ${method}`);
}
