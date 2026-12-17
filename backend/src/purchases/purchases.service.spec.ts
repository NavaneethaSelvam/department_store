import { BadRequestException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { IdempotencyService } from '../common/idempotency.service';
import { InventoryService } from '../inventory/inventory.service';
import { SuppliersService } from '../suppliers/suppliers.service';
import { PurchasesService } from './purchases.service';

describe('PurchasesService supplier invoice numbering', () => {
  const createService = (query: jest.Mock) =>
    new PurchasesService(
      { query } as unknown as DataSource,
      {} as InventoryService,
      {} as SuppliersService,
      {} as IdempotencyService,
      {} as AuditService,
    );

  it('suggests the next padded sequence for the purchase financial year', async () => {
    const query = jest.fn().mockResolvedValue([{ last_number: '7' }]);
    const service = createService(query);

    await expect(service.getNextSupplierInvoiceNumber('2026-12-15')).resolves.toBe(
      'SIN/26-27/0008',
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('UPPER(supplier_invoice_number) ~ $1'),
      ['^SIN/26-27/[0-9]+$'],
    );
  });

  it('uses the previous financial year for dates before April', async () => {
    const query = jest.fn().mockResolvedValue([{ last_number: '0' }]);
    const service = createService(query);

    await expect(service.getNextSupplierInvoiceNumber('2026-03-31')).resolves.toBe(
      'SIN/25-26/0001',
    );
  });

  it('rejects invalid purchase dates instead of generating an ambiguous number', async () => {
    const query = jest.fn();
    const service = createService(query);

    await expect(service.getNextSupplierInvoiceNumber('2026-02-31')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(query).not.toHaveBeenCalled();
  });
});
