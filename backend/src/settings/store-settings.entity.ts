import { Column, CreateDateColumn, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import type { DiscountSettings } from './discount-settings';

@Entity({ name: 'store_settings' })
export class StoreSettingsEntity {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id!: string;

  @Column({ name: 'store_name', type: 'varchar', length: 160 })
  storeName!: string;

  @Column({ name: 'store_tagline', type: 'varchar', length: 255, default: '' })
  storeTagline!: string;

  @Column({ name: 'store_logo_url', type: 'text', nullable: true })
  storeLogoUrl!: string | null;

  @Column({ name: 'store_address', type: 'text' })
  storeAddress!: string;

  @Column({ name: 'store_state', type: 'varchar', length: 80 })
  storeState!: string;

  @Column({ name: 'store_state_code', type: 'varchar', length: 4, default: '33' })
  storeStateCode!: string;

  @Column({ name: 'store_phone', type: 'varchar', length: 30, default: '' })
  storePhone!: string;

  @Column({ name: 'store_email', type: 'varchar', length: 255, default: '' })
  storeEmail!: string;

  @Column({ type: 'varchar', length: 15 })
  gstin!: string;

  @Column({ name: 'invoice_prefix', type: 'varchar', length: 20, default: 'INV' })
  invoicePrefix!: string;

  @Column({ name: 'next_invoice_number', type: 'integer', default: 1001 })
  nextInvoiceNumber!: number;

  @Column({ name: 'invoice_footer', type: 'text', default: 'Thank you for shopping with us!' })
  invoiceFooter!: string;

  @Column({ name: 'currency_symbol', type: 'varchar', length: 10, default: '₹' })
  currencySymbol!: string;

  @Column({ name: 'currency_code', type: 'varchar', length: 10, default: 'INR' })
  currencyCode!: string;

  @Column({ name: 'tax_rates', type: 'jsonb', default: () => "'[0,5,12,18,28]'::jsonb" })
  taxRates!: number[];

  @Column({ name: 'product_units', type: 'jsonb', default: () => `'["Piece","Kg","Litre","Packet","Box","Bottle"]'::jsonb` })
  productUnits!: string[];

  @Column({ name: 'default_barcode_format', type: 'varchar', length: 20, default: 'CODE128' })
  defaultBarcodeFormat!: string;

  @Column({ name: 'default_label_size', type: 'varchar', length: 20, default: '40x25' })
  defaultLabelSize!: string;

  @Column({ name: 'label_show_store_name', type: 'boolean', default: true })
  labelShowStoreName!: boolean;

  @Column({ name: 'label_show_sku', type: 'boolean', default: true })
  labelShowSku!: boolean;

  @Column({ name: 'printer_config', type: 'jsonb', default: () => "'{}'::jsonb" })
  printerConfig!: Record<string, unknown>;

  @Column({ name: 'enabled_payment_methods', type: 'jsonb', default: () => `'["CASH","UPI","GOOGLE_PAY","PHONEPE","CARD","SPLIT","CREDIT"]'::jsonb` })
  enabledPaymentMethods!: string[];

  @Column({
    name: 'discount_settings',
    type: 'jsonb',
    default: () => `'{"individualProduct":{"enabled":true,"type":"PERCENT","maxPercentage":10,"maxFlatAmount":50},"overallBill":{"enabled":true,"type":"PERCENT","maxPercentage":20,"maxFlatAmount":200}}'::jsonb`,
  })
  discountSettings!: DiscountSettings;

  @Column({ name: 'cashier_max_discount_percent', type: 'numeric', precision: 5, scale: 2, default: 20 })
  cashierMaxDiscountPercent!: string;

  @Column({ name: 'default_low_stock_threshold', type: 'integer', default: 10 })
  defaultLowStockThreshold!: number;

  @Column({ name: 'expiry_alert_days', type: 'integer', default: 15 })
  expiryAlertDays!: number;

  @Column({ name: 'cost_valuation_method', type: 'varchar', length: 30, default: 'WEIGHTED_AVG' })
  costValuationMethod!: string;

  @Column({ name: 'updated_by', type: 'varchar', length: 64, nullable: true })
  updatedBy!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
