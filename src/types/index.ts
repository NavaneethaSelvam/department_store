export type RoleId = "SUPER_ADMIN" | "STORE_MANAGER" | "CASHIER" | "INVENTORY_STAFF";

export type DiscountType = "PERCENT" | "FLAT";

export interface DiscountRuleSettings {
  enabled: boolean;
  type: DiscountType;
  maxPercentage: number;
  maxFlatAmount: number;
}

export interface DiscountSettings {
  individualProduct: DiscountRuleSettings;
  overallBill: DiscountRuleSettings;
}

export const DEFAULT_DISCOUNT_SETTINGS: DiscountSettings = {
  individualProduct: {
    enabled: true,
    type: "PERCENT",
    maxPercentage: 10,
    maxFlatAmount: 50,
  },
  overallBill: {
    enabled: true,
    type: "PERCENT",
    maxPercentage: 20,
    maxFlatAmount: 200,
  },
};

export type PermissionKey =
  | "dashboard.view"
  | "products.view"
  | "products.create"
  | "products.edit"
  | "products.delete"
  | "products.bulk_price"
  | "categories.manage"
  | "brands.manage"
  | "barcode.generate"
  | "barcode.regenerate"
  | "barcode.print"
  | "pos.access"
  | "pos.manual_add"
  | "pos.discount_restricted"
  | "pos.cancel_bill"
  | "pos.credit_sale"
  | "invoices.view"
  | "invoices.reprint"
  | "invoices.cancel"
  | "purchases.view"
  | "purchases.create"
  | "purchases.payment"
  | "inventory.view"
  | "inventory.adjust"
  | "customers.view"
  | "customers.manage"
  | "suppliers.view"
  | "suppliers.manage"
  | "returns.view"
  | "returns.process"
  | "expenses.view"
  | "expenses.manage"
  | "reports.sales"
  | "reports.purchases"
  | "reports.inventory"
  | "reports.financial"
  | "reports.gst"
  | "users.manage"
  | "audit.view"
  | "settings.manage";

export interface RoleDefinition {
  id: RoleId;
  name: string;
  description: string;
  permissions: PermissionKey[];
}

export type EntityStatus = "ACTIVE" | "INACTIVE";

export interface User {
  id: string;
  name: string;
  email: string;
  mobile: string;
  roleId: RoleId;
  status: EntityStatus;
  avatarInitials: string;
  lastLoginAt?: string;
  createdAt: string;
  pinCode?: string; // Manager/Owner authorization PIN for overrides
}

export interface Subcategory {
  id: string;
  name: string;
  categoryId: string;
  status: EntityStatus;
}

export interface Category {
  id: string;
  name: string;
  description?: string;
  status: EntityStatus;
  subcategories: Subcategory[];
  createdAt: string;
}

export interface Brand {
  id: string;
  name: string;
  description?: string;
  status: EntityStatus;
  createdAt: string;
}

export type BarcodeStandard = "CODE128" | "EAN13" | "EAN8";

export interface ProductVariant {
  id: string;
  productId: string;
  sku: string;
  barcode: string;
  barcodeType: BarcodeStandard;
  size?: string;
  weight?: string;
  individualWeight?: number | null;
  weightUnit?: string;
  unit?: string;
  gstRate?: number;
  packQuantity?: number;
  totalWeight?: number | null;
  totalWeightUnit?: string | null;
  color?: string;
  packagingQty?: string;
  purchasePrice: number;
  sellingPrice: number;
  mrp: number;
  currentStock: number;
  damagedStock: number;
  expiredStock: number;
  minStock: number;
  status: EntityStatus;
}

export interface Product {
  id: string;
  name: string;
  categoryId: string;
  subcategoryId?: string;
  brandId: string;
  hsnCode: string;
  sku: string;
  barcode: string;
  barcodeType: BarcodeStandard;
  purchasePrice: number;
  sellingPrice: number;
  mrp: number;
  gstRate: number;
  unit: string;
  weightUnit?: string;
  individualWeight?: number | null;
  openingStock: number;
  currentStock: number;
  damagedStock: number;
  expiredStock: number;
  minStock: number;
  imageUrl?: string;
  status: EntityStatus;
  expiryTracking: boolean;
  expiryDate?: string;
  hasVariants: boolean;
  variants: ProductVariant[];
  createdAt: string;
  updatedAt: string;
}

export interface ProductImportVariant {
  sku: string;
  barcode?: string;
  barcodeType?: BarcodeStandard;
  size?: string;
  weight?: string;
  individualWeight: number;
  weightUnit?: string;
  unit?: string;
  packQuantity?: number;
  color?: string;
  packagingQty?: string;
  purchasePrice: number;
  sellingPrice: number;
  mrp: number;
  currentStock?: number;
  minStock?: number;
  status?: EntityStatus;
}

export interface ProductImportRow {
  name: string;
  categoryName: string;
  subcategoryName?: string;
  brandName: string;
  hsnCode: string;
  sku: string;
  barcode?: string;
  barcodeType?: BarcodeStandard;
  purchasePrice: number;
  sellingPrice: number;
  mrp: number;
  individualWeight?: number;
  weightUnit?: string;
  gstRate: number;
  unit: string;
  openingStock?: number;
  minStock?: number;
  imageUrl?: string;
  status?: EntityStatus;
  expiryTracking?: boolean;
  expiryDate?: string;
  hasVariants?: boolean;
  variants?: ProductImportVariant[];
}

export interface SellableItem {
  key: string; // product.id or `${product.id}__${variant.id}`
  productId: string;
  variantId?: string;
  name: string;
  variantLabel?: string;
  categoryId: string;
  brandId: string;
  hsnCode: string;
  sku: string;
  barcode: string;
  barcodeType: BarcodeStandard;
  purchasePrice: number;
  sellingPrice: number;
  mrp: number;
  gstRate: number;
  unit: string;
  currentStock: number;
  damagedStock: number;
  expiredStock: number;
  minStock: number;
  imageUrl?: string;
  status: EntityStatus;
  expiryTracking: boolean;
  expiryDate?: string;
}

export type LabelTemplateSize = "25x15" | "40x25" | "50x30";

export interface BarcodePrintItem {
  sellableKey: string;
  productId: string;
  variantId?: string;
  productName: string;
  sku: string;
  barcode: string;
  barcodeType: BarcodeStandard;
  sellingPrice: number;
  mrp: number;
  quantity: number;
}

export interface BarcodePrintJob {
  id: string;
  template: LabelTemplateSize;
  printerName: string;
  totalLabels: number;
  items: BarcodePrintItem[];
  isReprint: boolean;
  printedBy: string;
  printedAt: string;
}

export type PaymentMethod =
  | "CASH"
  | "UPI"
  | "GOOGLE_PAY"
  | "PHONEPE"
  | "CARD"
  | "SPLIT"
  | "CREDIT";

export interface SplitPaymentDetail {
  method: Exclude<PaymentMethod, "SPLIT" | "CREDIT">;
  amount: number;
  reference?: string;
}

export interface CartItem {
  sellableKey: string;
  productId: string;
  variantId?: string;
  name: string;
  variantLabel?: string;
  sku: string;
  barcode: string;
  hsnCode: string;
  unit: string;
  imageUrl?: string;
  quantity: number;
  unitPrice: number;
  mrp: number;
  purchasePrice: number;
  discountType: "PERCENT" | "FLAT";
  discountValue: number;
  gstRate: number;
  maxStock: number;
}

export interface HeldBill {
  id: string;
  label: string;
  customerId?: string;
  customerName: string;
  items: CartItem[];
  billDiscountType: "PERCENT" | "FLAT";
  billDiscountValue: number;
  isInterState: boolean;
  notes?: string;
  heldBy: string;
  heldAt: string;
}

export interface InvoiceLineItem {
  sellableKey: string;
  productId: string;
  variantId?: string;
  name: string;
  variantLabel?: string;
  sku: string;
  hsnCode: string;
  unit: string;
  quantity: number;
  returnedQty: number;
  unitPrice: number;
  purchasePrice: number;
  itemDiscountAmount: number;
  taxableAmount: number;
  gstRate: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  lineTotal: number;
}

export type InvoiceStatus = "COMPLETED" | "CANCELLED" | "PARTIALLY_RETURNED" | "RETURNED";

export type PaymentStatus = "PAID" | "PARTIAL" | "PENDING" | "REFUNDED" | "CANCELLED";

export interface PaymentRecord {
  id: string;
  receiptNumber: string;
  paymentType: "SALE_PAYMENT" | "CUSTOMER_CREDIT" | "REFUND";
  saleId?: string;
  invoiceNumber?: string;
  customerId?: string;
  customerName?: string;
  method: Exclude<PaymentMethod, "SPLIT" | "CREDIT">;
  amount: number;
  referenceNumber?: string;
  status: "RECORDED" | "PENDING_VERIFICATION" | "REVERSED";
  gatewayVerified: boolean;
  verificationNote?: string;
  notes?: string;
  recordedBy: string;
  recordedByName: string;
  paidAt: string;
  createdAt: string;
}

export interface SaleInvoice {
  id: string;
  invoiceNumber: string;
  createdAt: string;
  cashierId: string;
  cashierName: string;
  customerId?: string;
  customerName: string;
  customerMobile?: string;
  customerGstin?: string;
  isInterState: boolean;
  storeSnapshot?: {
    storeName: string;
    storeAddress: string;
    gstin: string;
    storeState: string;
    storeStateCode: string;
    invoiceFooter: string;
  };
  items: InvoiceLineItem[];
  grossSubtotal: number;
  itemDiscountsTotal: number;
  billDiscountType: "PERCENT" | "FLAT";
  billDiscountValue: number;
  billDiscountAmount: number;
  totalDiscount: number;
  taxableTotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  gstTotal: number;
  roundOff: number;
  grandTotal: number;
  paidAmount?: number;
  paymentStatus?: PaymentStatus;
  paymentMethod: PaymentMethod;
  paymentReference?: string;
  splitPayments?: SplitPaymentDetail[];
  amountTendered?: number;
  changeGiven?: number;
  creditAmount: number;
  status: InvoiceStatus;
  reprintCount: number;
  inventorySyncStatus?: string;
  inventorySyncNote?: string;
  cancelledReason?: string;
  cancelledBy?: string;
  cancelledAt?: string;
  idempotencyKey?: string;
}

export interface Supplier {
  id: string;
  name: string;
  contactPerson: string;
  mobile: string;
  email?: string;
  address: string;
  gstin?: string;
  openingBalance: number;
  outstandingBalance: number;
  status: EntityStatus;
  createdAt: string;
}

export interface SupplierPayment {
  id: string;
  supplierId: string;
  supplierName: string;
  purchaseId?: string;
  purchaseNumber?: string;
  amount: number;
  paymentMethod: Exclude<PaymentMethod, "SPLIT" | "CREDIT">;
  referenceNumber?: string;
  notes?: string;
  paidAt: string;
  recordedBy: string;
}

export interface PurchaseLineItem {
  sellableKey: string;
  productId: string;
  variantId?: string;
  name: string;
  sku: string;
  barcode: string;
  quantity: number;
  purchasePrice: number;
  gstRate: number;
  discountAmount: number;
  taxableAmount: number;
  gstAmount: number;
  lineTotal: number;
}

export type PurchaseStatus = "DRAFT" | "RECEIVED";
export type PurchasePaymentStatus = "PAID" | "PARTIAL" | "PENDING";

export interface PurchaseOrder {
  id: string;
  purchaseNumber: string;
  supplierId: string;
  supplierName: string;
  supplierInvoiceNumber: string;
  purchaseDate: string;
  items: PurchaseLineItem[];
  subtotal: number;
  discountTotal: number;
  gstTotal: number;
  grandTotal: number;
  paidAmount: number;
  paymentStatus: PurchasePaymentStatus;
  status: PurchaseStatus;
  notes?: string;
  createdBy: string;
  createdAt: string;
  idempotencyKey?: string;
}

export type CustomerType = "B2B" | "B2C";

export interface Customer {
  id: string;
  name: string;
  mobile: string;
  customerType?: CustomerType;
  email?: string;
  address?: string;
  gstin?: string;
  creditEnabled: boolean;
  creditLimit: number;
  outstandingBalance: number;
  status: EntityStatus;
  createdAt: string;
}

export interface CustomerCreditPayment {
  id: string;
  customerId: string;
  customerName: string;
  amount: number;
  paymentMethod: Exclude<PaymentMethod, "SPLIT" | "CREDIT">;
  referenceNumber?: string;
  notes?: string;
  receivedAt: string;
  recordedBy: string;
}

export type StockMovementType =
  | "OPENING"
  | "PURCHASE_IN"
  | "SALE_OUT"
  | "SALE_CANCEL_IN"
  | "SALES_RETURN_IN"
  | "PURCHASE_RETURN_OUT"
  | "MANUAL_ADJUSTMENT"
  | "DAMAGED_ENTRY"
  | "EXPIRED_ENTRY";

export interface StockMovement {
  id: string;
  productId: string;
  variantId?: string;
  sellableKey: string;
  productName: string;
  sku: string;
  movementType: StockMovementType;
  previousStock: number;
  addedQty: number;
  reducedQty: number;
  currentStock: number;
  reference: string;
  reason?: string;
  userId: string;
  userName: string;
  createdAt: string;
}

export type ReturnCondition = "SELLABLE" | "DAMAGED";

export interface ReturnLineItem {
  sellableKey: string;
  productId: string;
  variantId?: string;
  name: string;
  sku: string;
  quantity: number;
  unitPrice: number;
  gstRate: number;
  refundAmount: number;
  condition: ReturnCondition;
}

export type ReturnStatus = "PENDING_APPROVAL" | "APPROVED" | "REFUNDED" | "REJECTED";

export interface SalesReturn {
  id: string;
  returnNumber: string;
  invoiceId?: string;
  saleId?: string;
  invoiceNumber: string;
  customerId?: string;
  customerName: string;
  returnDate?: string;
  items: ReturnLineItem[];
  taxableRefundTotal?: number;
  cgstRefundTotal?: number;
  sgstRefundTotal?: number;
  igstRefundTotal?: number;
  totalRefundAmount: number;
  refundMethod?: Exclude<PaymentMethod, "SPLIT" | "CREDIT"> | "CREDIT_ADJUSTMENT";
  status?: ReturnStatus;
  inventorySyncStatus?: string;
  inventorySyncNote?: string;
  refund?: {
    id: string;
    paymentId?: string;
    refundMethod: Exclude<PaymentMethod, "SPLIT" | "CREDIT"> | "CREDIT_ADJUSTMENT";
    amount: number;
    referenceNumber?: string;
    refundedBy: string;
    refundedAt: string;
  };
  reason: string;
  authorizedBy?: string;
  approvedBy?: string;
  processedBy: string;
  createdAt: string;
  idempotencyKey?: string;
}

export type ExpenseCategory =
  | "Electricity"
  | "Rent"
  | "Staff Salary"
  | "Transportation"
  | "Maintenance"
  | "Other Expenses";

export type ExpenseStatus = "DRAFT" | "APPROVED" | "POSTED" | "REJECTED";

export interface Expense {
  id: string;
  category: ExpenseCategory | string;
  description: string;
  amount: number;
  paymentMethod: Exclude<PaymentMethod, "SPLIT" | "CREDIT">;
  date: string;
  referenceNumber?: string;
  notes?: string;
  attachmentUrl?: string;
  status?: ExpenseStatus;
  accountingSyncStatus?: string;
  recordedBy: string;
  approvedBy?: string;
  approvedAt?: string;
  createdAt: string;
}

export type AuditModule =
  | "AUTH"
  | "PRODUCTS"
  | "CATEGORIES"
  | "BRANDS"
  | "BARCODE"
  | "POS"
  | "INVOICES"
  | "PAYMENTS"
  | "PURCHASES"
  | "INVENTORY"
  | "CUSTOMERS"
  | "SUPPLIERS"
  | "RETURNS"
  | "EXPENSES"
  | "USERS"
  | "SETTINGS";

export interface AuditLog {
  id: string;
  userId: string;
  userName: string;
  roleId: RoleId;
  action: string;
  module: AuditModule;
  reference: string;
  details: string;
  createdAt: string;
}

export type CostValuationMethod = "WEIGHTED_AVG" | "LATEST_PURCHASE" | "FIFO";

export interface StoreSettings {
  storeName: string;
  storeTagline: string;
  storeLogoUrl?: string;
  storeAddress: string;
  storeState: string;
  storeStateCode?: string;
  storePhone: string;
  storeEmail: string;
  gstin: string;
  invoicePrefix: string;
  nextInvoiceNumber: number;
  invoiceFooter?: string;
  taxRates: number[];
  currencySymbol: string;
  currencyCode: string;
  productUnits: string[];
  defaultBarcodeFormat: BarcodeStandard;
  defaultLabelSize: LabelTemplateSize;
  labelShowStoreName: boolean;
  labelShowSku: boolean;
  printerConfig: {
    labelPrinterName: string;
    labelPrinterConnection: "BROWSER" | "USB_BRIDGE" | "NETWORK";
    labelPrinterEndpoint: string;
    receiptPrinterName: string;
    receiptWidth: "58mm" | "80mm";
    receiptPrinterConnection: "BROWSER" | "USB_BRIDGE" | "NETWORK";
  };
  enabledPaymentMethods: PaymentMethod[];
  discountSettings: DiscountSettings;
  cashierMaxDiscountPercent: number;
  defaultLowStockThreshold: number;
  expiryAlertDays: number;
  costValuationMethod: CostValuationMethod;
  lastBackupAt?: string;
}
