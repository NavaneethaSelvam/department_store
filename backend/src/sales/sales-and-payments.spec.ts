import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { JwtPayload } from '../auth/auth.types';
import { GstCalculatorService } from '../common/gst-calculator.service';
import { IdempotencyService } from '../common/idempotency.service';
import { InvoiceNumberService } from '../common/invoice-number.service';
import { CustomersService } from '../customers/customers.service';
import {
  UnavailableInventoryAdapter,
  UnavailableProductCatalogAdapter,
} from '../integration/member1/member1.adapters';
import { ProductCatalogPort } from '../integration/member1/member1.ports';
import { PaymentsService } from '../payments/payments.service';
import { SettingsService } from '../settings/settings.service';
import { SalesService } from './sales.service';
import { buildGstInvoicePdfBuffer } from '../gst/pdf-invoice.util';

describe('SalesService, PaymentsService & Member 1 Integration Contracts', () => {
  const managerActor: JwtPayload = {
    sub: 'USR-MGR',
    email: 'manager@durozen.com',
    roleId: 'STORE_MANAGER',
    permissions: [
      'pos.access',
      'pos.credit_sale',
      'pos.discount_restricted',
      'payments.create',
    ],
    iat: 0,
    exp: 0,
  };

  it('fails loudly with HTTP 503 when Member 1 ProductCatalogPort is unavailable', async () => {
    const dataSource = { query: jest.fn(), transaction: jest.fn() } as unknown as DataSource;
    const audit = new AuditService(dataSource);
    const settings = new SettingsService(dataSource, audit);
    const customers = new CustomersService(dataSource, audit);
    const idempotency = new IdempotencyService();
    const payments = new PaymentsService(dataSource, idempotency, customers, audit);
    const sales = new SalesService(
      dataSource,
      new GstCalculatorService(),
      new InvoiceNumberService(),
      idempotency,
      settings,
      customers,
      payments,
      audit,
      new UnavailableProductCatalogAdapter(),
      new UnavailableInventoryAdapter(),
    );

    await expect(
      sales.createSale(
        {
          items: [{ sellableKey: 'FAKE-1', quantity: 1 }],
          paymentMethod: 'CASH',
          idempotencyKey: 'K-1',
        },
        managerActor,
      ),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect((dataSource.transaction as jest.Mock)).not.toHaveBeenCalled();
  });

  it('blocks split payment mismatch against server-recalculated grandTotal', async () => {
    const catalog: ProductCatalogPort = {
      isAvailable: () => true,
      searchProducts: async () => [],
      resolveBarcode: async () => null,
      getSellableItem: async () => null,
      getSellableItems: async () =>
        new Map([
          [
            'PROD-TEA',
            {
              sellableKey: 'PROD-TEA',
              productId: 'PROD-TEA',
              name: 'Green Tea',
              sku: 'TEA-01',
              barcode: '890123',
              hsnCode: '0902',
              unit: 'box',
              sellingPrice: 250,
              mrp: 280,
              purchasePrice: 180,
              gstRate: 5,
              isActive: true,
              availableStock: 10,
            },
          ],
        ]),
    };

    const manager = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('FROM idempotency_records')) return [];
        if (sql.includes('INSERT INTO store_settings')) return [];
        if (sql.includes('FROM store_settings')) {
          return [
            {
              id: 'DEFAULT',
              store_name: 'Durozen Store',
              store_tagline: '',
              store_address: 'Addr',
              store_state: 'Tamil Nadu',
              store_state_code: '33',
              store_phone: '999',
              store_email: 's@d.com',
              gstin: '33AABCU9603R1ZM',
              invoice_prefix: 'INV',
              next_invoice_number: 1001,
              invoice_footer: '',
              currency_symbol: '₹',
              currency_code: 'INR',
              tax_rates: [0, 5, 12, 18, 28],
              product_units: ['pcs'],
              default_barcode_format: 'CODE128',
              default_label_size: '40x25',
              label_show_store_name: true,
              label_show_sku: true,
              printer_config: {},
              enabled_payment_methods: ['CASH', 'SPLIT', 'UPI', 'CARD'],
              cashier_max_discount_percent: 20,
              default_low_stock_threshold: 10,
              expiry_alert_days: 30,
              cost_valuation_method: 'WEIGHTED_AVG',
              updated_at: new Date().toISOString(),
            },
          ];
        }
        if (sql.includes('FROM users')) return [{ name: 'Manager' }];
        return [];
      }),
    };

    const dataSource = {
      query: jest.fn(),
      transaction: jest.fn(async (cb: (m: any) => any) => cb(manager)),
    } as unknown as DataSource;

    const audit = new AuditService(dataSource);
    const settings = new SettingsService(dataSource, audit);
    const customers = new CustomersService(dataSource, audit);
    const idempotency = new IdempotencyService();
    const payments = new PaymentsService(dataSource, idempotency, customers, audit);
    const sales = new SalesService(
      dataSource,
      new GstCalculatorService(),
      new InvoiceNumberService(),
      idempotency,
      settings,
      customers,
      payments,
      audit,
      catalog,
      new UnavailableInventoryAdapter(),
    );

    await expect(
      sales.createSale(
        {
          items: [{ sellableKey: 'PROD-TEA', quantity: 2 }], // Server total = 500
          paymentMethod: 'SPLIT',
          splitPayments: [
            { method: 'CASH', amount: 200 },
            { method: 'UPI', amount: 200 }, // 400 != 500
          ],
          idempotencyKey: 'SPLIT-ERR',
        },
        managerActor,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('prevents payment overpayment against invoice due balance', async () => {
    const manager = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('FROM idempotency_records')) return [];
        if (sql.includes('FROM users')) return [{ name: 'Cashier' }];
        if (sql.includes('FROM sales')) {
          return [
            {
              id: 'SAL-1',
              invoice_number: 'INV-01001',
              customer_id: 'CUS-1',
              grand_total: '500.00',
              paid_amount: '400.00',
              credit_amount: '100.00',
              status: 'COMPLETED',
            },
          ];
        }
        return [];
      }),
    };

    const dataSource = {
      query: jest.fn(),
      transaction: jest.fn(async (cb: (m: any) => any) => cb(manager)),
    } as unknown as DataSource;

    const audit = new AuditService(dataSource);
    const payments = new PaymentsService(
      dataSource,
      new IdempotencyService(),
      new CustomersService(dataSource, audit),
      audit,
    );

    await expect(
      payments.recordPayment(
        {
          paymentType: 'SALE_PAYMENT',
          saleId: 'SAL-1',
          method: 'CASH',
          amount: 150, // Due is only 100
          idempotencyKey: 'PAY-OVER',
        },
        managerActor,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('generates a valid GST PDF with invoice details and the configured store logo', () => {
    const buf = buildGstInvoicePdfBuffer({
      invoiceNumber: 'INV-01001',
      createdAt: '2026-12-12T10:00:00.000Z',
      status: 'COMPLETED',
      isDuplicate: true,
      reprintCount: 1,
      storeName: 'Durozen Store',
      storeAddress: 'Namakkal',
      storeGstin: '33AABCU9603R1ZM',
      storeState: 'Tamil Nadu',
      storeStateCode: '33',
      storeLogoUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAACAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD8qqKKKAP/2Q==',
      invoiceFooter: 'Thank you!',
      cashierName: 'Ananya',
      customerName: 'Retail Walk-in',
      isInterState: false,
      items: [
        {
          name: 'Atta 5kg',
          variantLabel: '5 kg',
          sku: 'ATTA-5',
          hsnCode: '1101',
          quantity: 1,
          unit: 'bag',
          unitPrice: 250,
          itemDiscountAmount: 0,
          taxableAmount: 238.1,
          gstRate: 5,
          cgstAmount: 5.95,
          sgstAmount: 5.95,
          igstAmount: 0,
          lineTotal: 250,
        },
      ],
      grossSubtotal: 250,
      totalDiscount: 0,
      taxableTotal: 238.1,
      cgstTotal: 5.95,
      sgstTotal: 5.95,
      igstTotal: 0,
      roundOff: 0,
      grandTotal: 250,
      paymentMethod: 'CASH',
      paymentStatus: 'PAID',
    });

    const text = buf.toString('latin1');
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('INV-01001');
    expect(text).toContain('DUPLICATE');
    expect(text).toContain('Atta 5kg - 5 kg');
    const itemLine = text.split('\n').find((line) => line.includes('Atta 5kg'));
    expect(itemLine).toContain('1   250.00');
    expect(text).toContain('/Subtype /Image');
    expect(text).toContain('/Im1 Do');
    expect(text).toContain('%%EOF');
  });

  it('shows returned invoice quantity and excludes its value from the PDF total', () => {
    const buf = buildGstInvoicePdfBuffer({
      invoiceNumber: 'INV-RETURNED',
      createdAt: '2026-12-12T10:00:00.000Z',
      status: 'RETURNED',
      isDuplicate: false,
      reprintCount: 0,
      storeName: 'Durozen Store',
      storeAddress: 'Namakkal',
      storeGstin: '33AABCU9603R1ZM',
      storeState: 'Tamil Nadu',
      storeStateCode: '33',
      invoiceFooter: 'Thank you!',
      cashierName: 'Ananya',
      customerName: 'Retail Walk-in',
      isInterState: false,
      items: [
        {
          name: 'Returned item',
          sku: 'RET-1',
          hsnCode: '1001',
          quantity: 1,
          returnedQty: 1,
          unit: 'piece',
          unitPrice: 100,
          itemDiscountAmount: 0,
          taxableAmount: 90.91,
          gstRate: 10,
          cgstAmount: 4.55,
          sgstAmount: 4.54,
          igstAmount: 0,
          lineTotal: 100,
        },
      ],
      grossSubtotal: 100,
      totalDiscount: 0,
      taxableTotal: 90.91,
      cgstTotal: 4.55,
      sgstTotal: 4.54,
      igstTotal: 0,
      roundOff: 0,
      grandTotal: 100,
      paymentMethod: 'CASH',
      paymentStatus: 'PAID',
    });

    const text = buf.toString('latin1');
    expect(text).toContain('Returned item');
    expect(text).toContain('0 RET:1');
    expect(text).toContain('Taxable Amount: Rs. 0.00');
    expect(text).toContain('GRAND TOTAL:    Rs. 0.00');
  });
});
