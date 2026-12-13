import { ConflictException, ForbiddenException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { IdempotencyService } from './idempotency.service';
import { InvoiceNumberService } from './invoice-number.service';
import { assertPermission, normalizePaymentMethodInput } from './permissions.guard';
import { JwtPayload } from '../auth/auth.types';

describe('Permissions, Idempotency & Invoice Numbering', () => {
  it('enforces backend permissions strictly regardless of client hints', () => {
    const cashier: JwtPayload = {
      sub: 'USR-CASHIER',
      email: 'cashier@durozen.com',
      roleId: 'CASHIER',
      permissions: ['pos.access', 'customers.view'],
      iat: 0,
      exp: 0,
    };

    expect(() => assertPermission(cashier, 'pos.access')).not.toThrow();
    expect(() => assertPermission(cashier, 'settings.manage')).toThrow(ForbiddenException);
    expect(() => assertPermission(cashier, 'returns.process')).toThrow(ForbiddenException);
  });

  it('normalizes GPAY alias and rejects unsupported payment methods', () => {
    expect(normalizePaymentMethodInput('gpay')).toBe('GOOGLE_PAY');
    expect(normalizePaymentMethodInput('PHONEPE')).toBe('PHONEPE');
    expect(normalizePaymentMethodInput('split')).toBe('SPLIT');
    expect(() => normalizePaymentMethodInput('CRYPTO')).toThrow();
  });

  it('returns cached idempotency response for identical retry and throws Conflict on mismatched payload', async () => {
    const service = new IdempotencyService();
    const hashA = service.hashPayload({ amount: 500, items: ['P1'] });
    const hashB = service.hashPayload({ amount: 600, items: ['P1'] });

    const manager = {
      query: jest.fn().mockResolvedValueOnce([
        {
          request_hash: hashA,
          response_data: { id: 'INV-1', invoiceNumber: 'INV-01001' },
        },
      ]),
    } as unknown as EntityManager;

    const replay = await service.findExisting(manager, 'SALE_CREATE', 'KEY-1', hashA);
    expect(replay).toEqual({ id: 'INV-1', invoiceNumber: 'INV-01001' });

    const managerConflict = {
      query: jest.fn().mockResolvedValueOnce([
        {
          request_hash: hashA,
          response_data: { id: 'INV-1' },
        },
      ]),
    } as unknown as EntityManager;

    await expect(
      service.findExisting(managerConflict, 'SALE_CREATE', 'KEY-1', hashB),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('allocates sequential padded invoice numbers using FOR UPDATE lock', async () => {
    const invoiceService = new InvoiceNumberService();
    const query = jest
      .fn()
      .mockResolvedValueOnce([]) // ON CONFLICT DO NOTHING
      .mockResolvedValueOnce([{ invoice_prefix: 'DZ', next_invoice_number: 1042 }])
      .mockResolvedValueOnce([]);
    const manager = { query } as unknown as EntityManager;

    const nextNo = await invoiceService.allocateNextInvoiceNumber(manager);
    expect(nextNo).toBe('DZ-01042');
    expect(String(query.mock.calls[1][0])).toContain('FOR UPDATE');
    expect(query.mock.calls[2][1]).toEqual([1043]);
  });
});
