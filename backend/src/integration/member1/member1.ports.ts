export const PRODUCT_CATALOG_PORT = Symbol('PRODUCT_CATALOG_PORT');
export const INVENTORY_PORT = Symbol('INVENTORY_PORT');
export const ACCOUNTING_LEDGER_PORT = Symbol('ACCOUNTING_LEDGER_PORT');

export interface CatalogProductItem {
  sellableKey: string;
  productId: string;
  variantId?: string | null;
  name: string;
  variantLabel?: string | null;
  individualWeight?: number | null;
  sku: string;
  barcode: string;
  hsnCode: string;
  unit: string;
  weightUnit?: string;
  sellingPrice: number;
  mrp: number;
  purchasePrice: number;
  gstRate: number;
  isActive: boolean;
  availableStock?: number;
  categoryId?: string;
  categoryName?: string;
}

export interface ProductCatalogPort {
  isAvailable(): boolean;
  searchProducts(query: { search?: string; categoryId?: string; limit?: number }): Promise<CatalogProductItem[]>;
  resolveBarcode(barcode: string): Promise<CatalogProductItem | null>;
  getSellableItem(sellableKey: string): Promise<CatalogProductItem | null>;
  getSellableItems(sellableKeys: string[]): Promise<Map<string, CatalogProductItem>>;
}

export interface InventoryMutationResult {
  applied: boolean;
  status: 'APPLIED' | 'PENDING_INTEGRATION';
  reason?: string;
}

export interface DashboardInventorySummary {
  available: boolean;
  reason?: string;
  totalProducts: number | null;
  totalStockQty: number | null;
  lowStockCount: number | null;
  outOfStockCount: number | null;
  lowStockItems: Array<{
    sellableKey: string;
    name: string;
    sku: string;
    availableStock: number;
    minStock: number;
    unit: string;
  }>;
}

export interface InventoryPort {
  isAvailable(): boolean;
  deductSaleStock(params: {
    saleId: string;
    invoiceNumber: string;
    items: Array<{ sellableKey: string; productId: string; variantId?: string | null; quantity: number }>;
    userId: string;
    manager?: unknown;
  }): Promise<InventoryMutationResult>;
  restoreCancelledSaleStock(params: {
    saleId: string;
    invoiceNumber: string;
    items: Array<{ sellableKey: string; productId: string; variantId?: string | null; quantity: number }>;
    userId: string;
    reason: string;
    manager?: unknown;
  }): Promise<InventoryMutationResult>;
  processReturnStock(params: {
    returnId: string;
    returnNumber: string;
    items: Array<{
      sellableKey: string;
      productId: string;
      variantId?: string | null;
      quantity: number;
      condition: 'SELLABLE' | 'DAMAGED';
    }>;
    userId: string;
    manager?: unknown;
  }): Promise<InventoryMutationResult>;
  getDashboardInventorySummary(): Promise<DashboardInventorySummary>;
}

export interface AccountingLedgerPort {
  isAvailable(): boolean;
  postExpense(params: {
    expenseId: string;
    categoryName: string;
    amount: number;
    expenseDate: string;
    paymentMethod: string;
    referenceNumber?: string | null;
  }): Promise<{ posted: boolean; status: 'POSTED' | 'NOT_INTEGRATED'; reason?: string }>;
}
