import { ForbiddenException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { JwtPayload, RoleId } from '../auth/auth.types';
import { DEFAULT_DISCOUNT_SETTINGS, DiscountSettings } from './discount-settings';
import { SettingsService } from './settings.service';

const makeActor = (roleId: RoleId, sub = 'admin-1'): JwtPayload => ({
  sub,
  email: 'admin@example.com',
  roleId,
  permissions: roleId === 'SUPER_ADMIN' ? ['settings.manage'] : [],
  iat: 0,
  exp: 0,
});

const makeStoreSettingsRow = (discountSettings: DiscountSettings) => ({
  store_name: 'Durozen',
  store_tagline: '',
  store_address: '',
  store_state: 'Tamil Nadu',
  store_state_code: '33',
  store_phone: '',
  store_email: '',
  gstin: '33AABCU9603R1ZM',
  invoice_prefix: 'INV',
  next_invoice_number: 1,
  invoice_footer: '',
  currency_symbol: '₹',
  currency_code: 'INR',
  tax_rates: [0, 5, 12, 18, 28],
  product_units: ['Piece'],
  default_barcode_format: 'CODE128',
  default_label_size: '40x25',
  label_show_store_name: true,
  label_show_sku: true,
  printer_config: {},
  enabled_payment_methods: ['CASH'],
  discount_settings: discountSettings,
  cashier_max_discount_percent: 20,
  default_low_stock_threshold: 5,
  expiry_alert_days: 30,
  cost_valuation_method: 'WEIGHTED_AVG',
});

describe('SettingsService discount settings access', () => {
  it.each(['STORE_MANAGER', 'CASHIER', 'INVENTORY_STAFF'] as const)(
    'rejects %s discount changes before opening a transaction',
    async (roleId) => {
      const transaction = jest.fn();
      const service = new SettingsService(
        { transaction } as unknown as DataSource,
        {} as AuditService,
      );

      await expect(
        service.updateDiscountSettings(
          DEFAULT_DISCOUNT_SETTINGS,
          makeActor(roleId),
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(transaction).not.toHaveBeenCalled();
    },
  );

  it('rejects the Super Admin when more than one active Super Admin exists', async () => {
    const manager = {
      query: jest.fn().mockResolvedValue([{ id: 'admin-1' }, { id: 'admin-2' }]),
    };
    const dataSource = {
      transaction: jest.fn((callback: (manager: EntityManager) => Promise<unknown>) =>
        callback(manager as unknown as EntityManager),
      ),
    };
    const service = new SettingsService(
      dataSource as unknown as DataSource,
      {} as AuditService,
    );

    await expect(
      service.updateDiscountSettings(DEFAULT_DISCOUNT_SETTINGS, makeActor('SUPER_ADMIN')),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(manager.query).toHaveBeenCalledTimes(1);
  });

  it('persists settings and audits before and after values for the sole active Super Admin', async () => {
    let storedDiscountSettings: DiscountSettings = {
      individualProduct: { ...DEFAULT_DISCOUNT_SETTINGS.individualProduct },
      overallBill: { ...DEFAULT_DISCOUNT_SETTINGS.overallBill },
    };
    const manager = {
      query: jest.fn(async (sql: string, parameters?: unknown[]) => {
        if (sql.includes('SELECT id FROM users')) return [{ id: 'admin-1' }];
        if (sql.includes('SELECT * FROM store_settings')) {
          return [makeStoreSettingsRow(storedDiscountSettings)];
        }
        if (sql.includes('SET discount_settings =')) {
          storedDiscountSettings = JSON.parse(String(parameters?.[0])) as DiscountSettings;
        }
        return [];
      }),
    };
    const audit = { log: jest.fn().mockResolvedValue(undefined) };
    const dataSource = {
      transaction: jest.fn((callback: (manager: EntityManager) => Promise<unknown>) =>
        callback(manager as unknown as EntityManager),
      ),
    };
    const service = new SettingsService(
      dataSource as unknown as DataSource,
      audit as unknown as AuditService,
    );
    const nextSettings: DiscountSettings = {
      individualProduct: {
        enabled: true,
        type: 'FLAT',
        maxPercentage: 10,
        maxFlatAmount: 75,
      },
      overallBill: {
        enabled: false,
        type: 'PERCENT',
        maxPercentage: 20,
        maxFlatAmount: 200,
      },
    };

    await expect(
      service.updateDiscountSettings(nextSettings, makeActor('SUPER_ADMIN'), 'corr-1'),
    ).resolves.toEqual(nextSettings);

    expect(manager.query).toHaveBeenCalledWith(
      expect.stringContaining('SET discount_settings ='),
      [JSON.stringify(nextSettings), 'admin-1'],
    );
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'DISCOUNT_SETTINGS_UPDATED',
        beforeData: { discountSettings: DEFAULT_DISCOUNT_SETTINGS },
        afterData: { discountSettings: nextSettings },
        correlationId: 'corr-1',
      }),
      expect.anything(),
    );
  });
});
