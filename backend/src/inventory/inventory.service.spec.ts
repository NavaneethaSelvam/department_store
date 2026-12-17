import type { DataSource, EntityManager } from 'typeorm';
import type { AuditService } from '../audit/audit.service';
import { InventoryService } from './inventory.service';

describe('InventoryService.setSellableStock', () => {
  it('updates stock with a movement when the requested quantity changes', async () => {
    const query = jest.fn(async (sql: string) => {
      if (sql.includes('SELECT * FROM inventory_stock')) {
        return [{ current_stock: '7' }];
      }
      return [];
    });
    const manager = { query } as unknown as EntityManager;
    const audit = { log: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService;
    const service = new InventoryService({} as DataSource, audit);

    await service.setSellableStock(manager, { productId: 'P-1', quantity: 4 });

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE inventory_stock SET current_stock = $1'),
      [4, 'PRODUCT:P-1'],
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("'MANUAL_ADJUSTMENT'"),
      expect.arrayContaining(['PRODUCT:P-1', 'P-1', 7, 0, 3, 4]),
    );
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'STOCK_OPENING_UPDATED' }),
      manager,
    );
  });

  it('does not create an adjustment movement when stock is unchanged', async () => {
    const query = jest.fn(async (sql: string) => {
      if (sql.includes('SELECT * FROM inventory_stock')) {
        return [{ current_stock: '4' }];
      }
      return [];
    });
    const manager = { query } as unknown as EntityManager;
    const audit = { log: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService;
    const service = new InventoryService({} as DataSource, audit);

    await service.setSellableStock(manager, { productId: 'P-1', quantity: 4 });

    expect(query.mock.calls.some(([sql]) => sql.includes('INSERT INTO stock_movements'))).toBe(false);
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('updates the variant stock record rather than the parent product record', async () => {
    const query = jest.fn(async (sql: string) => {
      if (sql.includes('SELECT * FROM inventory_stock')) {
        return [{ current_stock: '2' }];
      }
      return [];
    });
    const manager = { query } as unknown as EntityManager;
    const audit = { log: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService;
    const service = new InventoryService({} as DataSource, audit);

    await service.setSellableStock(manager, {
      productId: 'P-1',
      variantId: 'V-1',
      quantity: 5,
    });

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE inventory_stock SET current_stock = $1'),
      [5, 'VARIANT:V-1'],
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("'MANUAL_ADJUSTMENT'"),
      expect.arrayContaining(['VARIANT:V-1', 'P-1', 'V-1', 2, 3, 0, 5]),
    );
  });
});

describe('InventoryService.getDashboardInventorySummary', () => {
  it('includes active sellables that do not yet have an inventory row as out of stock', async () => {
    const query = jest.fn().mockResolvedValue([
      {
        sellable_key: 'PRODUCT:P-1',
        name: 'Rice',
        sku: 'RICE-001',
        current_stock: '0',
        min_stock: '5',
        unit: 'kg',
      },
    ]);
    const service = new InventoryService(
      { query } as unknown as DataSource,
      { log: jest.fn() } as unknown as AuditService,
    );

    const summary = await service.getDashboardInventorySummary();

    expect(query).toHaveBeenCalledWith(expect.stringContaining('LEFT JOIN inventory_stock'));
    expect(summary.outOfStockCount).toBe(1);
    expect(summary.lowStockItems).toEqual([
      expect.objectContaining({ sellableKey: 'PRODUCT:P-1', availableStock: 0 }),
    ]);
  });
});
