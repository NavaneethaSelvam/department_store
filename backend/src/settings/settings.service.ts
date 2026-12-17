import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { JwtPayload } from '../auth/auth.types';
import {
  UpdateDiscountSettingsDto,
  UpdateGstConfigDto,
  UpdateStoreSettingsDto,
} from './dto/update-settings.dto';
import { DEFAULT_DISCOUNT_SETTINGS, DiscountSettings } from './discount-settings';

const DEFAULT_PRINTER_CONFIG = {
  labelPrinterName: 'TSC TTP-244 Pro Label Printer',
  labelPrinterConnection: 'BROWSER',
  labelPrinterEndpoint: 'http://localhost:9100',
  receiptPrinterName: 'Epson TM-T82 Thermal',
  receiptWidth: '80mm',
  receiptPrinterConnection: 'BROWSER',
};

const INDIAN_STATE_CODES: Record<string, string> = {
  'Tamil Nadu': '33',
  Karnataka: '29',
  Kerala: '32',
  'Andhra Pradesh': '37',
  Telangana: '36',
  Maharashtra: '27',
  Delhi: '07',
  Gujarat: '24',
  'West Bengal': '19',
  'Uttar Pradesh': '09',
  Rajasthan: '08',
};

@Injectable()
export class SettingsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  async ensureDefaults(manager?: DataSource | EntityManager): Promise<void> {
    const exec = manager ?? this.dataSource;
    await exec.query(
      `INSERT INTO store_settings (
         id, store_name, store_tagline, store_address, store_state, store_state_code,
         store_phone, store_email, gstin, invoice_prefix, next_invoice_number,
         invoice_footer, printer_config
       ) VALUES (
         'DEFAULT', 'Durozen Fresh Mart', 'Quality Groceries & Household Needs',
         'Su. Masan Complex, Trichy Highways, Namakkal - 637020', 'Tamil Nadu', '33',
         '9876543210', 'store@durozen.com', '33AABCU9603R1ZM', 'INV', 1001,
         'Thank you for shopping with us! Goods once sold can be returned with original invoice per store policy.',
         $1::jsonb
       ) ON CONFLICT (id) DO NOTHING`,
      [JSON.stringify(DEFAULT_PRINTER_CONFIG)],
    );

    await exec.query(
      `INSERT INTO gst_configuration (
         id, gstin, legal_name, state_name, state_code, is_composition_scheme,
         default_tax_inclusive, supported_rates, rounding_mode, is_active
       ) VALUES (
         'DEFAULT', '33AABCU9603R1ZM', 'Durozen Fresh Mart', 'Tamil Nadu', '33',
         false, true, '[0,5,12,18,28]'::jsonb, 'NEAREST_RUPEE', true
       ) ON CONFLICT (id) DO NOTHING`,
    );
  }

  async getSettings(manager?: EntityManager) {
    const exec = manager ?? this.dataSource;
    await this.ensureDefaults(exec);
    const rows = await exec.query(`SELECT * FROM store_settings WHERE id = 'DEFAULT' LIMIT 1`);
    return this.toStoreSettings(rows[0]);
  }

  async getPublicBranding() {
    const settings = await this.getSettings();
    return {
      storeName: settings.storeName,
      storeTagline: settings.storeTagline,
      storeLogoUrl: settings.storeLogoUrl,
    };
  }

  async getDiscountSettings(): Promise<DiscountSettings> {
    return (await this.getSettings()).discountSettings;
  }

  async getDiscountSettingsAccess(actor: JwtPayload) {
    const [discountSettings, activeAdmins] = await Promise.all([
      this.getDiscountSettings(),
      this.dataSource.query(
        `SELECT id FROM users
         WHERE role_id = 'SUPER_ADMIN' AND status = 'ACTIVE'`,
      ),
    ]);
    return {
      discountSettings,
      canManage:
        actor.roleId === 'SUPER_ADMIN' &&
        actor.permissions.includes('settings.manage') &&
        activeAdmins.length === 1 &&
        String(activeAdmins[0].id) === actor.sub,
    };
  }

  async updateDiscountSettings(
    dto: UpdateDiscountSettingsDto,
    actor: JwtPayload,
    correlationId?: string,
  ): Promise<DiscountSettings> {
    if (actor.roleId !== 'SUPER_ADMIN' || !actor.permissions.includes('settings.manage')) {
      throw new ForbiddenException('Only the authorized Super Admin can change discount settings');
    }

    return this.dataSource.transaction(async (manager) => {
      const activeAdmins = await manager.query(
        `SELECT id FROM users
         WHERE role_id = 'SUPER_ADMIN' AND status = 'ACTIVE'
         ORDER BY id FOR UPDATE`,
      );
      if (activeAdmins.length !== 1 || String(activeAdmins[0].id) !== actor.sub) {
        throw new ForbiddenException(
          'Discount settings are restricted to the single active Super Admin account',
        );
      }

      await this.ensureDefaults(manager);
      await manager.query(`SELECT id FROM store_settings WHERE id = 'DEFAULT' FOR UPDATE`);
      const before = await this.getSettings(manager);
      const next: DiscountSettings = {
        individualProduct: { ...dto.individualProduct },
        overallBill: { ...dto.overallBill },
      };

      await manager.query(
        `UPDATE store_settings
         SET discount_settings = $1::jsonb, updated_by = $2, updated_at = now()
         WHERE id = 'DEFAULT'`,
        [JSON.stringify(next), actor.sub],
      );

      const after = await this.getSettings(manager);
      await this.audit.log(
        {
          user: actor,
          module: 'SETTINGS',
          action: 'DISCOUNT_SETTINGS_UPDATED',
          entityType: 'DiscountSettings',
          entityId: 'DEFAULT',
          details: 'Updated individual product and overall bill discount settings',
          beforeData: { discountSettings: before.discountSettings },
          afterData: { discountSettings: after.discountSettings },
          correlationId,
        },
        manager,
      );
      return after.discountSettings;
    });
  }

  async updateSettings(dto: UpdateStoreSettingsDto, actor: JwtPayload, correlationId?: string) {
    const before = await this.getSettings();

    if (dto.taxRates) {
      for (const r of dto.taxRates) {
        if (!Number.isFinite(r) || r < 0 || r > 28) {
          throw new BadRequestException(`Invalid GST tax rate: ${r}`);
        }
      }
    }

    const nextState = dto.storeState ?? before.storeState;
    const derivedCode = dto.storeStateCode ?? INDIAN_STATE_CODES[nextState] ?? before.storeStateCode;
    if (dto.gstin && dto.gstin.slice(0, 2) !== derivedCode && dto.storeStateCode) {
      throw new BadRequestException('GSTIN state prefix does not match configured storeStateCode');
    }

    const mergedPrinter = dto.printerConfig
      ? { ...before.printerConfig, ...dto.printerConfig }
      : before.printerConfig;

    await this.dataSource.transaction(async (manager) => {
      await manager.query(
        `UPDATE store_settings SET
           store_name = $1,
           store_tagline = $2,
           store_logo_url = $3,
           store_address = $4,
           store_state = $5,
           store_state_code = $6,
           store_phone = $7,
           store_email = $8,
           gstin = $9,
           invoice_prefix = $10,
           next_invoice_number = $11,
           invoice_footer = $12,
           currency_symbol = $13,
           currency_code = $14,
           tax_rates = $15::jsonb,
           product_units = $16::jsonb,
           default_barcode_format = $17,
           default_label_size = $18,
           label_show_store_name = $19,
           label_show_sku = $20,
           printer_config = $21::jsonb,
           enabled_payment_methods = $22::jsonb,
           cashier_max_discount_percent = $23,
           default_low_stock_threshold = $24,
           expiry_alert_days = $25,
           cost_valuation_method = $26,
           updated_by = $27,
           updated_at = now()
         WHERE id = 'DEFAULT'`,
        [
          dto.storeName?.trim() ?? before.storeName,
          dto.storeTagline?.trim() ?? before.storeTagline,
          dto.storeLogoUrl !== undefined ? dto.storeLogoUrl : before.storeLogoUrl ?? null,
          dto.storeAddress?.trim() ?? before.storeAddress,
          nextState,
          derivedCode,
          dto.storePhone?.trim() ?? before.storePhone,
          dto.storeEmail?.trim() ?? before.storeEmail,
          dto.gstin?.trim().toUpperCase() ?? before.gstin,
          dto.invoicePrefix?.trim().toUpperCase() ?? before.invoicePrefix,
          dto.nextInvoiceNumber ?? before.nextInvoiceNumber,
          dto.invoiceFooter?.trim() ?? before.invoiceFooter,
          dto.currencySymbol ?? before.currencySymbol,
          dto.currencyCode ?? before.currencyCode,
          JSON.stringify(dto.taxRates ?? before.taxRates),
          JSON.stringify(dto.productUnits ?? before.productUnits),
          dto.defaultBarcodeFormat ?? before.defaultBarcodeFormat,
          dto.defaultLabelSize ?? before.defaultLabelSize,
          dto.labelShowStoreName ?? before.labelShowStoreName,
          dto.labelShowSku ?? before.labelShowSku,
          JSON.stringify(mergedPrinter),
          JSON.stringify(dto.enabledPaymentMethods ?? before.enabledPaymentMethods),
          dto.cashierMaxDiscountPercent ?? before.cashierMaxDiscountPercent,
          dto.defaultLowStockThreshold ?? before.defaultLowStockThreshold,
          dto.expiryAlertDays ?? before.expiryAlertDays,
          dto.costValuationMethod ?? before.costValuationMethod,
          actor.sub,
        ],
      );

      if (dto.gstin || dto.storeName || dto.storeState || dto.storeStateCode || dto.taxRates) {
        await manager.query(
          `UPDATE gst_configuration SET
             gstin = $1,
             legal_name = $2,
             state_name = $3,
             state_code = $4,
             supported_rates = $5::jsonb,
             updated_at = now()
           WHERE id = 'DEFAULT'`,
          [
            dto.gstin?.trim().toUpperCase() ?? before.gstin,
            dto.storeName?.trim() ?? before.storeName,
            nextState,
            derivedCode,
            JSON.stringify(dto.taxRates ?? before.taxRates),
          ],
        );
      }

      const after = await this.getSettings(manager);
      await this.audit.log(
        {
          user: actor,
          module: 'SETTINGS',
          action: 'STORE_SETTINGS_UPDATED',
          entityType: 'StoreSettings',
          entityId: 'DEFAULT',
          details: 'Updated store and GST configuration settings',
          beforeData: before as unknown as Record<string, unknown>,
          afterData: after as unknown as Record<string, unknown>,
          correlationId,
        },
        manager,
      );
    });

    return this.getSettings();
  }

  async getGstConfig(manager?: EntityManager) {
    const exec = manager ?? this.dataSource;
    await this.ensureDefaults(exec);
    const rows = await exec.query(`SELECT * FROM gst_configuration WHERE id = 'DEFAULT' LIMIT 1`);
    const row = rows[0];
    return {
      id: row.id,
      gstin: row.gstin,
      legalName: row.legal_name,
      stateName: row.state_name,
      stateCode: row.state_code,
      isCompositionScheme: Boolean(row.is_composition_scheme),
      defaultTaxInclusive: Boolean(row.default_tax_inclusive),
      supportedRates: Array.isArray(row.supported_rates) ? row.supported_rates : [0, 5, 12, 18, 28],
      roundingMode: row.rounding_mode,
      isActive: Boolean(row.is_active),
      updatedAt: new Date(row.updated_at).toISOString(),
    };
  }

  async updateGstConfig(dto: UpdateGstConfigDto, actor: JwtPayload, correlationId?: string) {
    const before = await this.getGstConfig();
    if (dto.supportedRates) {
      for (const r of dto.supportedRates) {
        if (!Number.isFinite(r) || r < 0 || r > 28) {
          throw new BadRequestException(`Invalid GST rate: ${r}`);
        }
      }
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.query(
        `UPDATE gst_configuration SET
           gstin = $1,
           legal_name = $2,
           state_name = $3,
           state_code = $4,
           is_composition_scheme = $5,
           default_tax_inclusive = $6,
           supported_rates = $7::jsonb,
           rounding_mode = $8,
           updated_at = now()
         WHERE id = 'DEFAULT'`,
        [
          dto.gstin?.trim().toUpperCase() ?? before.gstin,
          dto.legalName?.trim() ?? before.legalName,
          dto.stateName?.trim() ?? before.stateName,
          dto.stateCode ?? before.stateCode,
          dto.isCompositionScheme ?? before.isCompositionScheme,
          dto.defaultTaxInclusive ?? before.defaultTaxInclusive,
          JSON.stringify(dto.supportedRates ?? before.supportedRates),
          dto.roundingMode ?? before.roundingMode,
        ],
      );

      if (dto.gstin || dto.stateName || dto.stateCode || dto.supportedRates) {
        await manager.query(
          `UPDATE store_settings SET
             gstin = COALESCE($1, gstin),
             store_state = COALESCE($2, store_state),
             store_state_code = COALESCE($3, store_state_code),
             tax_rates = COALESCE($4::jsonb, tax_rates),
             updated_by = $5,
             updated_at = now()
           WHERE id = 'DEFAULT'`,
          [
            dto.gstin?.trim().toUpperCase() ?? null,
            dto.stateName?.trim() ?? null,
            dto.stateCode ?? null,
            dto.supportedRates ? JSON.stringify(dto.supportedRates) : null,
            actor.sub,
          ],
        );
      }

      const after = await this.getGstConfig(manager);
      await this.audit.log(
        {
          user: actor,
          module: 'SETTINGS',
          action: 'GST_CONFIG_UPDATED',
          entityType: 'GstConfiguration',
          entityId: 'DEFAULT',
          details: 'Updated GST tax configuration',
          beforeData: before as unknown as Record<string, unknown>,
          afterData: after as unknown as Record<string, unknown>,
          correlationId,
        },
        manager,
      );
    });

    return this.getGstConfig();
  }

  private toStoreSettings(row: Record<string, any>) {
    const discountSettings = this.parseDiscountSettings(row.discount_settings);
    return {
      storeName: row.store_name,
      storeTagline: row.store_tagline ?? '',
      storeLogoUrl: row.store_logo_url ?? undefined,
      storeAddress: row.store_address,
      storeState: row.store_state,
      storeStateCode: row.store_state_code,
      storePhone: row.store_phone ?? '',
      storeEmail: row.store_email ?? '',
      gstin: row.gstin,
      invoicePrefix: row.invoice_prefix,
      nextInvoiceNumber: Number(row.next_invoice_number),
      invoiceFooter: row.invoice_footer ?? '',
      currencySymbol: row.currency_symbol,
      currencyCode: row.currency_code,
      taxRates: Array.isArray(row.tax_rates) ? row.tax_rates : [0, 5, 12, 18, 28],
      productUnits: Array.isArray(row.product_units) ? row.product_units : ['Piece', 'Kg', 'Litre', 'Packet'],
      defaultBarcodeFormat: row.default_barcode_format,
      defaultLabelSize: row.default_label_size,
      labelShowStoreName: Boolean(row.label_show_store_name),
      labelShowSku: Boolean(row.label_show_sku),
      printerConfig: row.printer_config
        ? { ...DEFAULT_PRINTER_CONFIG, ...row.printer_config }
        : { ...DEFAULT_PRINTER_CONFIG },
      enabledPaymentMethods: Array.isArray(row.enabled_payment_methods)
        ? row.enabled_payment_methods
        : ['CASH', 'UPI', 'GOOGLE_PAY', 'PHONEPE', 'CARD', 'SPLIT', 'CREDIT'],
      discountSettings,
      cashierMaxDiscountPercent: Number(row.cashier_max_discount_percent),
      defaultLowStockThreshold: Number(row.default_low_stock_threshold),
      expiryAlertDays: Number(row.expiry_alert_days),
      costValuationMethod: row.cost_valuation_method,
    };
  }

  private parseDiscountSettings(value: unknown): DiscountSettings {
    if (value === undefined || value === null) {
      return {
        individualProduct: { ...DEFAULT_DISCOUNT_SETTINGS.individualProduct },
        overallBill: { ...DEFAULT_DISCOUNT_SETTINGS.overallBill },
      };
    }
    const parsed: unknown = typeof value === 'string' ? JSON.parse(value) : value;
    if (!parsed || typeof parsed !== 'object') {
      throw new InternalServerErrorException('Stored discount settings are invalid');
    }
    const settings = parsed as Record<string, unknown>;
    const isRule = (rule: unknown): rule is DiscountSettings['individualProduct'] => {
      if (!rule || typeof rule !== 'object') return false;
      const candidate = rule as Record<string, unknown>;
      return (
        typeof candidate.enabled === 'boolean' &&
        (candidate.type === 'PERCENT' || candidate.type === 'FLAT') &&
        typeof candidate.maxPercentage === 'number' &&
        Number.isFinite(candidate.maxPercentage) &&
        candidate.maxPercentage >= 0 &&
        candidate.maxPercentage <= 100 &&
        typeof candidate.maxFlatAmount === 'number' &&
        Number.isFinite(candidate.maxFlatAmount) &&
        candidate.maxFlatAmount >= 0
      );
    };
    if (!isRule(settings.individualProduct) || !isRule(settings.overallBill)) {
      throw new InternalServerErrorException('Stored discount settings are invalid');
    }
    return {
      individualProduct: { ...settings.individualProduct },
      overallBill: { ...settings.overallBill },
    };
  }
}
