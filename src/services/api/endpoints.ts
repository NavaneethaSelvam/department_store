import { apiClient, DATA_MODE, requestApi } from "./client";
import {
  AuditLog,
  BarcodePrintJob,
  Brand,
  Category,
  Customer,
  Expense,
  HeldBill,
  PaymentMethod,
  PaymentRecord,
  Product,
  ProductVariant,
  PurchaseOrder,
  SaleInvoice,
  SalesReturn,
  SplitPaymentDetail,
  StockMovement,
  StoreSettings,
  Supplier,
  SupplierPayment,
  User,
} from "@/types";

export interface PaginatedResult<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
}

export interface PosCatalogItem {
  sellableKey: string;
  productId: string;
  variantId?: string | null;
  name: string;
  variantLabel?: string | null;
  sku: string;
  barcode: string;
  hsnCode: string;
  unit: string;
  sellingPrice: number;
  mrp: number;
  purchasePrice: number;
  gstRate: number;
  isActive: boolean;
  availableStock?: number;
  categoryId?: string;
  categoryName?: string;
}

export interface PosIntegrationStatus {
  productCatalogAvailable: boolean;
  inventoryAvailable: boolean;
  pendingDependencies: string[];
}

export interface CreateSalePayload {
  items: Array<{
    sellableKey: string;
    quantity: number;
    discountType?: "PERCENT" | "FLAT";
    discountValue?: number;
  }>;
  customerId?: string;
  billDiscountType?: "PERCENT" | "FLAT";
  billDiscountValue?: number;
  isInterState?: boolean;
  paymentMethod: PaymentMethod;
  paymentReference?: string;
  splitPayments?: SplitPaymentDetail[];
  amountTendered?: number;
  heldBillId?: string;
  idempotencyKey: string;
}

export interface GstSummaryResponse {
  gstin: string;
  storeState: string;
  storeStateCode: string;
  invoiceCount: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
  grand: number;
  returnsAdjustment?: {
    taxableRefund: number;
    taxRefund: number;
    totalRefund: number;
  };
  netTaxLiability?: number;
  byRate: Array<{
    rate: number;
    taxable: number;
    cgst: number;
    sgst: number;
    igst: number;
    total: number;
  }>;
}

export interface DashboardSummaryResponse {
  range: string;
  todaysSales: number;
  todaysInvoices: number;
  totalInvoicesInRange: number;
  cashSales: number;
  upiSales: number;
  cardSales: number;
  totalReturns: number;
  returnCount: number;
  todaysExpenses: number;
  totalExpenses: number;
  grossSalesInRange: number;
  netSales: number;
  topSellingProducts: Array<{
    sellableKey: string;
    name: string;
    sku: string;
    qty: number;
    revenue: number;
  }>;
  inventorySummary: {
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
  };
}

export interface ReportResult<T = Record<string, unknown>> extends PaginatedResult<T> {
  allItemsCount?: number;
  summary?: Record<string, unknown>;
  productCatalogIntegrationPending?: boolean;
  integrationNote?: string;
}

async function downloadBinary(url: string, params: Record<string, unknown> | undefined, fallbackName: string) {
  const response = await apiClient.request<Blob>({
    method: "GET",
    url,
    params,
    responseType: "blob",
  });
  const blobUrl = URL.createObjectURL(response.data);
  const a = document.createElement("a");
  a.href = blobUrl;
  a.download = fallbackName;
  a.click();
  URL.revokeObjectURL(blobUrl);
}

/**
 * Modular API Integration Layer.
 * When NEXT_PUBLIC_DATA_MODE === "api", calls the REST backend.
 * In frontend-only mode ("mock"), the isolated Zustand/Mock service handles operations
 * while keeping identical TypeScript contracts.
 */
export const apiRegistry = {
  isMockMode: () => DATA_MODE === "mock",

  auth: {
    login: (payload: { email: string; password: string }) =>
      requestApi<{ user: User; accessToken: string }>({
        method: "POST",
        url: "/auth/login",
        data: payload,
      }),
    logout: () => requestApi<void>({ method: "POST", url: "/auth/logout" }),
    me: () => requestApi<User>({ method: "GET", url: "/auth/me" }),
    forgotPassword: (email: string) =>
      requestApi<{ message: string }>({
        method: "POST",
        url: "/auth/forgot-password",
        data: { email },
      }),
    resetPassword: (payload: { token: string; newPassword: string }) =>
      requestApi<{ message: string }>({
        method: "POST",
        url: "/auth/reset-password",
        data: payload,
      }),
  },

  // Member 1 placeholders (not yet implemented in backend)
  products: {
    list: (params?: { search?: string; categoryId?: string; brandId?: string; status?: string }) =>
      requestApi<PaginatedResult<Product>>({ method: "GET", url: "/products", params }),
    create: (payload: Partial<Product>) =>
      requestApi<Product>({ method: "POST", url: "/products", data: payload }),
    update: (id: string, payload: Partial<Product>) =>
      requestApi<Product>({ method: "PATCH", url: `/products/${id}`, data: payload }),
  },

  categories: {
    list: () => requestApi<Category[]>({ method: "GET", url: "/categories" }),
    create: (payload: Partial<Category>) =>
      requestApi<Category>({ method: "POST", url: "/categories", data: payload }),
    update: (id: string, payload: Partial<Category>) =>
      requestApi<Category>({ method: "PATCH", url: `/categories/${id}`, data: payload }),
  },

  brands: {
    list: () => requestApi<Brand[]>({ method: "GET", url: "/brands" }),
    create: (payload: Partial<Brand>) =>
      requestApi<Brand>({ method: "POST", url: "/brands", data: payload }),
    update: (id: string, payload: Partial<Brand>) =>
      requestApi<Brand>({ method: "PATCH", url: `/brands/${id}`, data: payload }),
  },

  variants: {
    list: (productId?: string) => requestApi<ProductVariant[]>({ method: "GET", url: "/products/variants", params: productId ? { productId } : undefined }),
    create: (payload: Record<string, unknown>) => requestApi<ProductVariant>({ method: "POST", url: "/products/variants", data: payload }),
  },

  barcodes: {
    lookup: (barcode: string) =>
      requestApi<Product>({ method: "GET", url: `/barcodes/lookup/${encodeURIComponent(barcode)}` }),
    recordPrintJob: (payload: BarcodePrintJob) =>
      requestApi<BarcodePrintJob>({ method: "POST", url: "/barcodes/print-jobs", data: payload }),
  },

  purchases: {
    list: (params?: { page?: number; limit?: number }) => requestApi<PurchaseOrder[]>({ method: "GET", url: "/purchases", params }),
    create: (payload: Partial<PurchaseOrder>) =>
      requestApi<PurchaseOrder>({ method: "POST", url: "/purchases", data: payload }),
    receive: (id: string) => requestApi<PurchaseOrder>({ method: "POST", url: `/purchases/${id}/receive` }),
    cancel: (id: string) => requestApi<PurchaseOrder>({ method: "POST", url: `/purchases/${id}/cancel` }),
    payments: (payload: Record<string, unknown>) => requestApi<SupplierPayment>({ method: "POST", url: "/suppliers/payments", data: payload }),
  },

  inventory: {
    list: (params?: Record<string, unknown>) => requestApi<PaginatedResult<StockMovement>>({ method: "GET", url: "/inventory", params }),
    movements: (params?: Record<string, unknown>) => requestApi<StockMovement[]>({ method: "GET", url: "/inventory/movements", params }),
    adjust: (payload: Record<string, unknown>) =>
      requestApi<StockMovement>({ method: "POST", url: "/inventory/adjust", data: payload }),
  },

  suppliers: {
    list: (params?: { search?: string }) => requestApi<Supplier[]>({ method: "GET", url: "/suppliers", params }),
    create: (payload: Partial<Supplier>) => requestApi<Supplier>({ method: "POST", url: "/suppliers", data: payload }),
    update: (id: string, payload: Partial<Supplier>) => requestApi<Supplier>({ method: "PATCH", url: `/suppliers/${id}`, data: payload }),
  },

  // Member 2 modules (live NestJS + PostgreSQL backend)
  customers: {
    list: (params?: {
      search?: string;
      customerType?: Customer["customerType"];
      status?: Customer["status"];
      page?: number;
      limit?: number;
    }) => requestApi<PaginatedResult<Customer>>({ method: "GET", url: "/customers", params }),
    get: (id: string) => requestApi<Customer>({ method: "GET", url: `/customers/${id}` }),
    create: (payload: {
      name: string;
      mobile: string;
      customerType?: Customer["customerType"];
      email?: string;
      address?: string;
      gstin?: string;
      creditEnabled?: boolean;
      creditLimit?: number;
    }) => requestApi<Customer>({ method: "POST", url: "/customers", data: payload }),
    update: (
      id: string,
      payload: {
        name?: string;
        mobile?: string;
        customerType?: Customer["customerType"];
        email?: string | null;
        address?: string | null;
        gstin?: string | null;
        creditEnabled?: boolean;
        creditLimit?: number;
      },
    ) => requestApi<Customer>({ method: "PATCH", url: `/customers/${id}`, data: payload }),
    setStatus: (id: string, status: Customer["status"]) =>
      requestApi<Customer>({ method: "PATCH", url: `/customers/${id}/status`, data: { status } }),
    history: (id: string) =>
      requestApi<{
        customer: Customer;
        items: Array<{
          id: string;
          invoiceNumber: string;
          grandTotal: number;
          paidAmount: number;
          creditAmount: number;
          paymentMethod: PaymentMethod;
          paymentStatus: string;
          status: string;
          createdAt: string;
        }>;
        payments: Array<{
          id: string;
          receiptNumber: string;
          paymentType: string;
          saleId?: string;
          method: Exclude<PaymentMethod, "SPLIT" | "CREDIT">;
          amount: number;
          referenceNumber?: string;
          status: string;
          receivedAt: string;
        }>;
        returns: Array<{
          id: string;
          returnNumber: string;
          saleId: string;
          invoiceNumber: string;
          totalRefundAmount: number;
          status: string;
          returnDate: string;
          createdAt: string;
        }>;
      }>({ method: "GET", url: `/customers/${id}/history` }),
  },

  pos: {
    status: () => requestApi<PosIntegrationStatus>({ method: "GET", url: "/pos/status" }),
    catalog: (params?: { search?: string; categoryId?: string; limit?: number }) =>
      requestApi<PosCatalogItem[]>({ method: "GET", url: "/pos/catalog", params }),
    resolveBarcode: (code: string) =>
      requestApi<PosCatalogItem>({
        method: "GET",
        url: `/pos/barcode/${encodeURIComponent(code)}`,
      }),
    calculate: (payload: {
      items: Array<{
        sellableKey: string;
        quantity: number;
        discountType?: "PERCENT" | "FLAT";
        discountValue?: number;
      }>;
      billDiscountType?: "PERCENT" | "FLAT";
      billDiscountValue?: number;
      isInterState?: boolean;
      customerId?: string;
    }) => requestApi<Record<string, unknown>>({ method: "POST", url: "/pos/calculate", data: payload }),
    checkout: (payload: CreateSalePayload) =>
      requestApi<SaleInvoice>({ method: "POST", url: "/pos/checkout", data: payload }),
    heldBills: {
      list: () => requestApi<HeldBill[]>({ method: "GET", url: "/pos/held-bills" }),
      create: (payload: {
        label?: string;
        customerId?: string;
        items: unknown[];
        billDiscountType?: "PERCENT" | "FLAT";
        billDiscountValue?: number;
        isInterState?: boolean;
        notes?: string;
      }) => requestApi<HeldBill>({ method: "POST", url: "/pos/held-bills", data: payload }),
      resume: (id: string) =>
        requestApi<HeldBill>({ method: "POST", url: `/pos/held-bills/${id}/resume` }),
      discard: (id: string) =>
        requestApi<{ id: string; status: string }>({
          method: "DELETE",
          url: `/pos/held-bills/${id}`,
        }),
    },
  },

  sales: {
    list: (params?: {
      search?: string;
      fromDate?: string;
      toDate?: string;
      customerId?: string;
      paymentMethod?: string;
      status?: string;
      page?: number;
      limit?: number;
    }) => requestApi<PaginatedResult<SaleInvoice>>({ method: "GET", url: "/sales", params }),
    get: (id: string) => requestApi<SaleInvoice>({ method: "GET", url: `/sales/${id}` }),
    getInvoice: (id: string) =>
      requestApi<SaleInvoice & { isDuplicate: boolean; taxSummaryByRate: unknown[] }>({
        method: "GET",
        url: `/sales/${id}/invoice`,
      }),
    getPayments: (id: string) =>
      requestApi<PaymentRecord[]>({ method: "GET", url: `/sales/${id}/payments` }),
    print: (id: string, params?: { format?: "a4" | "thermal"; reprint?: boolean }) =>
      requestApi<{ format: string; invoice: SaleInvoice }>({
        method: "GET",
        url: `/sales/${id}/print`,
        params,
      }),
    downloadPdf: (id: string, filename: string, reprint = false) =>
      downloadBinary(`/sales/${id}/print`, { format: "pdf", reprint }, filename),
    create: (payload: CreateSalePayload) =>
      requestApi<SaleInvoice>({ method: "POST", url: "/sales", data: payload }),
    cancel: (id: string, reason: string) =>
      requestApi<SaleInvoice>({ method: "POST", url: `/sales/${id}/cancel`, data: { reason } }),
  },

  payments: {
    list: (params?: {
      paymentType?: string;
      method?: string;
      customerId?: string;
      saleId?: string;
      fromDate?: string;
      toDate?: string;
      search?: string;
      page?: number;
      limit?: number;
    }) => requestApi<PaginatedResult<PaymentRecord>>({ method: "GET", url: "/payments", params }),
    get: (id: string) => requestApi<PaymentRecord>({ method: "GET", url: `/payments/${id}` }),
    create: (payload: {
      paymentType?: "SALE_PAYMENT" | "CUSTOMER_CREDIT";
      saleId?: string;
      customerId?: string;
      method: string;
      amount: number;
      referenceNumber?: string;
      notes?: string;
      idempotencyKey: string;
    }) =>
      requestApi<{ payment: PaymentRecord; updatedBalance?: number }>({
        method: "POST",
        url: "/payments",
        data: payload,
      }),
  },

  gst: {
    invoices: (params?: {
      search?: string;
      status?: string;
      fromDate?: string;
      toDate?: string;
      page?: number;
      limit?: number;
    }) => requestApi<PaginatedResult<SaleInvoice>>({ method: "GET", url: "/gst/invoices", params }),
    summary: (params?: { fromDate?: string; toDate?: string }) =>
      requestApi<GstSummaryResponse>({ method: "GET", url: "/gst/summary", params }),
  },

  returns: {
    list: (params?: {
      status?: string;
      saleId?: string;
      fromDate?: string;
      toDate?: string;
      search?: string;
      page?: number;
      limit?: number;
    }) => requestApi<PaginatedResult<SalesReturn>>({ method: "GET", url: "/returns", params }),
    get: (id: string) => requestApi<SalesReturn>({ method: "GET", url: `/returns/${id}` }),
    create: (payload: {
      saleId: string;
      items: Array<{
        saleItemId?: string;
        sellableKey?: string;
        quantity: number;
        condition: "SELLABLE" | "DAMAGED";
      }>;
      reason: string;
      returnDate?: string;
      idempotencyKey: string;
    }) => requestApi<SalesReturn>({ method: "POST", url: "/returns", data: payload }),
    approve: (id: string) =>
      requestApi<SalesReturn>({ method: "POST", url: `/returns/${id}/approve` }),
    refund: (
      id: string,
      payload: { refundMethod: string; referenceNumber?: string; idempotencyKey: string },
    ) => requestApi<SalesReturn>({ method: "POST", url: `/returns/${id}/refund`, data: payload }),
  },

  expenses: {
    categories: () =>
      requestApi<Array<{ id: string; name: string; description?: string; isActive: boolean }>>({
        method: "GET",
        url: "/expenses/categories",
      }),
    list: (params?: {
      category?: string;
      status?: string;
      fromDate?: string;
      toDate?: string;
      search?: string;
      page?: number;
      limit?: number;
    }) =>
      requestApi<PaginatedResult<Expense> & { totalAmount: number }>({
        method: "GET",
        url: "/expenses",
        params,
      }),
    get: (id: string) => requestApi<Expense>({ method: "GET", url: `/expenses/${id}` }),
    create: (payload: {
      category: string;
      description: string;
      amount: number;
      paymentMethod: string;
      date: string;
      referenceNumber?: string;
      notes?: string;
      attachmentUrl?: string;
    }) => requestApi<Expense>({ method: "POST", url: "/expenses", data: payload }),
    update: (
      id: string,
      payload: {
        category?: string;
        description?: string;
        amount?: number;
        paymentMethod?: string;
        date?: string;
        referenceNumber?: string | null;
        notes?: string | null;
        attachmentUrl?: string | null;
      },
    ) => requestApi<Expense>({ method: "PATCH", url: `/expenses/${id}`, data: payload }),
    setStatus: (id: string, status: "APPROVED" | "POSTED" | "REJECTED") =>
      requestApi<Expense>({ method: "PATCH", url: `/expenses/${id}/status`, data: { status } }),
  },

  dashboard: {
    summary: (range = "7D") =>
      requestApi<DashboardSummaryResponse>({
        method: "GET",
        url: "/dashboard/summary",
        params: { range },
      }),
    salesTrend: (days = 7) =>
      requestApi<Array<{ isoDate: string; date: string; invoices: number; sales: number }>>({
        method: "GET",
        url: "/dashboard/sales-trend",
        params: { days },
      }),
    paymentSummary: (range = "7D") =>
      requestApi<Array<{ method: string; count: number; amount: number }>>({
        method: "GET",
        url: "/dashboard/payment-summary",
        params: { range },
      }),
    recentSales: (limit = 6) =>
      requestApi<
        Array<{
          id: string;
          invoiceNumber: string;
          customerName: string;
          cashierName: string;
          paymentMethod: PaymentMethod;
          paymentStatus: string;
          status: string;
          itemCount: number;
          grandTotal: number;
          createdAt: string;
        }>
      >({ method: "GET", url: "/dashboard/recent-sales", params: { limit } }),
  },

  reports: {
    fetch: <T = Record<string, unknown>>(
      reportPath: string,
      params?: Record<string, unknown>,
    ) => requestApi<ReportResult<T>>({ method: "GET", url: `/reports/${reportPath}`, params }),
    financial: (params?: { fromDate?: string; toDate?: string }) =>
      requestApi<Record<string, unknown>>({ method: "GET", url: "/reports/financial", params }),
    gst: (params?: { fromDate?: string; toDate?: string }) =>
      requestApi<GstSummaryResponse>({ method: "GET", url: "/reports/gst", params }),
    downloadCsv: (reportPath: string, params: Record<string, unknown> | undefined, filename: string) =>
      downloadBinary(`/reports/${reportPath}`, { ...(params ?? {}), export: "csv" }, filename),
  },

  users: {
    list: () => requestApi<User[]>({ method: "GET", url: "/users" }),
  },

  audit: {
    list: (params?: {
      module?: string;
      entityType?: string;
      fromDate?: string;
      toDate?: string;
      search?: string;
      page?: number;
      limit?: number;
    }) => requestApi<PaginatedResult<AuditLog>>({ method: "GET", url: "/audit-logs", params }),
  },

  settings: {
    get: () => requestApi<StoreSettings>({ method: "GET", url: "/settings" }),
    update: (payload: Partial<StoreSettings>) =>
      requestApi<StoreSettings>({ method: "PATCH", url: "/settings", data: payload }),
    getGst: () => requestApi<Record<string, unknown>>({ method: "GET", url: "/settings/gst" }),
    updateGst: (payload: Record<string, unknown>) =>
      requestApi<Record<string, unknown>>({ method: "PATCH", url: "/settings/gst", data: payload }),
  },
};
