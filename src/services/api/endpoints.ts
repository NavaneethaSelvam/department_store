import { DATA_MODE, requestApi } from "./client";
import {
  AuditLog,
  BarcodePrintJob,
  Brand,
  Category,
  Customer,
  Expense,
  Product,
  PurchaseOrder,
  SaleInvoice,
  SalesReturn,
  StockMovement,
  StoreSettings,
  Supplier,
  User,
} from "@/types";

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

  products: {
    list: (params?: { search?: string; categoryId?: string; brandId?: string; status?: string }) =>
      requestApi<Product[]>({ method: "GET", url: "/products", params }),
    create: (payload: Partial<Product>) =>
      requestApi<Product>({ method: "POST", url: "/products", data: payload }),
    update: (id: string, payload: Partial<Product>) =>
      requestApi<Product>({ method: "PATCH", url: `/products/${id}`, data: payload }),
  },

  categories: {
    list: () => requestApi<Category[]>({ method: "GET", url: "/categories" }),
    create: (payload: Partial<Category>) =>
      requestApi<Category>({ method: "POST", url: "/categories", data: payload }),
  },

  brands: {
    list: () => requestApi<Brand[]>({ method: "GET", url: "/brands" }),
    create: (payload: Partial<Brand>) =>
      requestApi<Brand>({ method: "POST", url: "/brands", data: payload }),
  },

  barcodes: {
    lookup: (barcode: string) =>
      requestApi<Product>({ method: "GET", url: `/barcodes/lookup/${encodeURIComponent(barcode)}` }),
    recordPrintJob: (payload: BarcodePrintJob) =>
      requestApi<BarcodePrintJob>({ method: "POST", url: "/barcodes/print-jobs", data: payload }),
  },

  sales: {
    list: () => requestApi<SaleInvoice[]>({ method: "GET", url: "/sales" }),
    create: (payload: Partial<SaleInvoice>) =>
      requestApi<SaleInvoice>({ method: "POST", url: "/sales", data: payload }),
    cancel: (id: string, reason: string) =>
      requestApi<SaleInvoice>({ method: "POST", url: `/sales/${id}/cancel`, data: { reason } }),
  },

  purchases: {
    list: () => requestApi<PurchaseOrder[]>({ method: "GET", url: "/purchases" }),
    create: (payload: Partial<PurchaseOrder>) =>
      requestApi<PurchaseOrder>({ method: "POST", url: "/purchases", data: payload }),
  },

  inventory: {
    movements: () => requestApi<StockMovement[]>({ method: "GET", url: "/inventory/movements" }),
    adjust: (payload: Record<string, unknown>) =>
      requestApi<StockMovement>({ method: "POST", url: "/inventory/adjust", data: payload }),
  },

  suppliers: {
    list: () => requestApi<Supplier[]>({ method: "GET", url: "/suppliers" }),
  },

  customers: {
    list: () => requestApi<Customer[]>({ method: "GET", url: "/customers" }),
  },

  returns: {
    list: () => requestApi<SalesReturn[]>({ method: "GET", url: "/returns" }),
  },

  expenses: {
    list: () => requestApi<Expense[]>({ method: "GET", url: "/expenses" }),
  },

  users: {
    list: () => requestApi<User[]>({ method: "GET", url: "/users" }),
  },

  audit: {
    list: () => requestApi<AuditLog[]>({ method: "GET", url: "/audit-logs" }),
  },

  settings: {
    get: () => requestApi<StoreSettings>({ method: "GET", url: "/settings" }),
    update: (payload: Partial<StoreSettings>) =>
      requestApi<StoreSettings>({ method: "PATCH", url: "/settings", data: payload }),
  },
};
