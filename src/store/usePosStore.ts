"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  AuditLog,
  AuditModule,
  BarcodePrintJob,
  BarcodeStandard,
  Brand,
  CartItem,
  Category,
  Customer,
  CustomerCreditPayment,
  DEFAULT_DISCOUNT_SETTINGS,
  EntityStatus,
  Expense,
  HeldBill,
  PaymentMethod,
  PermissionKey,
  Product,
  ProductImportRow,
  PurchaseOrder,
  PurchaseStatus,
  ReturnCondition,
  ReturnLineItem,
  RoleDefinition,
  RoleId,
  SaleInvoice,
  SalesReturn,
  SplitPaymentDetail,
  StockMovement,
  StockMovementType,
  StoreSettings,
  Supplier,
  SupplierPayment,
  User,
} from "@/types";
import {
  INITIAL_AUDIT_LOGS,
  INITIAL_BARCODE_PRINT_JOBS,
  INITIAL_BRANDS,
  INITIAL_CATEGORIES,
  INITIAL_CUSTOMER_PAYMENTS,
  INITIAL_CUSTOMERS,
  INITIAL_EXPENSES,
  INITIAL_INVOICES,
  INITIAL_PRODUCTS,
  INITIAL_PURCHASES,
  INITIAL_RETURNS,
  INITIAL_ROLES,
  INITIAL_SETTINGS,
  INITIAL_STOCK_MOVEMENTS,
  INITIAL_SUPPLIER_PAYMENTS,
  INITIAL_SUPPLIERS,
  INITIAL_USERS,
} from "@/services/mock/seedData";
import { quickCustomerSchema } from "@/schemas";
import {
  generateInternalCode128,
  getAllExistingBarcodes,
  getAllExistingSkus,
  getSellableItems,
  validateBarcodeFormat,
} from "@/utils/barcode";
import {
  calculateCartTotals,
  validateBillDiscount,
  validateProductDiscount,
} from "@/utils/gst";
import { getCustomerType, normalizeCustomerPhone } from "@/utils/customer";
import { generateId, round2 } from "@/utils/format";
import { DATA_MODE } from "@/services/api/client";

export interface ActionResult<T = void> {
  ok: boolean;
  error?: string;
  data?: T;
}

type CustomerSaveData = Omit<Customer, "id" | "createdAt" | "outstandingBalance"> & {
  id?: string;
};

interface PosState {
  // Auth & Session
  currentUserId: string | null;
  sessionStartedAt: string | null;
  authInitialized: boolean;
  darkMode: boolean;

  // Core Entities
  users: User[];
  roles: Record<RoleId, RoleDefinition>;
  categories: Category[];
  brands: Brand[];
  products: Product[];
  suppliers: Supplier[];
  supplierPayments: SupplierPayment[];
  customers: Customer[];
  customerPayments: CustomerCreditPayment[];
  invoices: SaleInvoice[];
  heldBills: HeldBill[];
  purchases: PurchaseOrder[];
  stockMovements: StockMovement[];
  returns: SalesReturn[];
  expenses: Expense[];
  printJobs: BarcodePrintJob[];
  auditLogs: AuditLog[];
  settings: StoreSettings;

  // Active POS Cart State (held in memory/persisted until checkout)
  posCart: CartItem[];
  posCustomerId: string | null;
  posBillDiscountType: "PERCENT" | "FLAT";
  posBillDiscountValue: number;
  posIsInterState: boolean;
  processedIdempotencyKeys: string[];

  // Helpers
  getCurrentUser: () => User | null;
  hasPermission: (perm: PermissionKey) => boolean;
  verifyManagerPin: (pin: string) => User | null;
  logAudit: (module: AuditModule, action: string, reference: string, details: string) => void;
  toggleDarkMode: () => void;

  // Auth Actions
  login: (email: string, password: string) => ActionResult<User>;
  setAuthenticatedUser: (user: User) => void;
  clearAuthenticatedUser: () => void;
  loginAsRole: (userId: string) => ActionResult<User>;
  logout: () => void;
  updateProfile: (data: { name: string; mobile: string }) => ActionResult;

  // Users & Roles
  saveUser: (
    data: Omit<User, "id" | "createdAt" | "avatarInitials"> & { id?: string }
  ) => ActionResult<User>;
  toggleUserStatus: (userId: string) => ActionResult;
  updateRolePermissions: (roleId: RoleId, permissions: PermissionKey[]) => ActionResult;

  // Categories & Brands
  saveCategory: (data: {
    id?: string;
    name: string;
    description?: string;
    status: EntityStatus;
  }) => ActionResult<Category>;
  addSubcategory: (categoryId: string, name: string) => ActionResult;
  toggleSubcategoryStatus: (categoryId: string, subcategoryId: string) => ActionResult;
  toggleCategoryStatus: (categoryId: string) => ActionResult;

  saveBrand: (data: {
    id?: string;
    name: string;
    description?: string;
    status: EntityStatus;
  }) => ActionResult<Brand>;
  toggleBrandStatus: (brandId: string) => ActionResult;

  // Products
  saveProduct: (
    payload: Omit<Product, "id" | "createdAt" | "updatedAt" | "currentStock" | "damagedStock" | "expiredStock"> & {
      id?: string;
      currentStock?: number;
    }
  ) => ActionResult<Product>;
  toggleProductStatus: (productId: string) => ActionResult;
  bulkUpdatePrices: (
    updates: { productId: string; variantId?: string; purchasePrice: number; sellingPrice: number; mrp: number }[]
  ) => ActionResult;
  importProductsBatch: (rows: ProductImportRow[]) => ActionResult<{
    imported: number;
    skipped: number;
    errors: string[];
  }>;

  // Barcodes & Printing
  assignOrRegenerateBarcode: (params: {
    productId: string;
    variantId?: string;
    barcode?: string;
    barcodeType: BarcodeStandard;
    isRegeneration?: boolean;
    authorizedBy?: string;
  }) => ActionResult<string>;
  bulkGenerateMissingBarcodes: (sellableKeys: string[]) => ActionResult<number>;
  recordBarcodePrintJob: (job: Omit<BarcodePrintJob, "id" | "printedAt" | "printedBy">) => ActionResult<BarcodePrintJob>;

  // POS Cart & Billing
  addToCartByBarcode: (barcode: string) => ActionResult<{ name: string; sku: string }>;
  addToCartByKey: (sellableKey: string, qty?: number) => ActionResult;
  updateCartItemQty: (sellableKey: string, qty: number) => ActionResult;
  updateCartItemDiscount: (
    sellableKey: string,
    discountType: "PERCENT" | "FLAT",
    discountValue: number
  ) => ActionResult;
  removeFromCart: (sellableKey: string) => void;
  clearCart: () => void;
  setPosCustomer: (customerId: string | null) => void;
  setPosBillDiscount: (type: "PERCENT" | "FLAT", value: number) => ActionResult;
  setPosInterState: (interState: boolean) => void;
  holdCurrentBill: (label?: string, notes?: string) => ActionResult<HeldBill>;
  resumeHeldBill: (heldId: string) => ActionResult;
  deleteHeldBill: (heldId: string) => void;
  completeSale: (params: {
    paymentMethod: PaymentMethod;
    paymentReference?: string;
    splitPayments?: SplitPaymentDetail[];
    amountTendered?: number;
    idempotencyKey: string;
  }) => ActionResult<SaleInvoice>;
  cancelInvoice: (invoiceId: string, reason: string, authorizedBy: string) => ActionResult;
  incrementInvoiceReprint: (invoiceId: string) => void;

  // Inventory
  adjustStock: (params: {
    sellableKey: string;
    adjustmentType: "ADD" | "REDUCE" | "DAMAGED" | "EXPIRED";
    quantity: number;
    reason: string;
  }) => ActionResult;

  // Suppliers & Purchases
  saveSupplier: (
    data: Omit<Supplier, "id" | "createdAt" | "outstandingBalance"> & { id?: string }
  ) => ActionResult<Supplier>;
  toggleSupplierStatus: (supplierId: string) => ActionResult;
  recordSupplierPayment: (params: {
    supplierId: string;
    purchaseId?: string;
    amount: number;
    paymentMethod: Exclude<PaymentMethod, "SPLIT" | "CREDIT">;
    referenceNumber?: string;
    notes?: string;
  }) => ActionResult;
  savePurchase: (params: {
    id?: string;
    supplierId: string;
    supplierInvoiceNumber: string;
    purchaseDate: string;
    status: PurchaseStatus;
    paidAmount: number;
    notes?: string;
    idempotencyKey: string;
    items: {
      sellableKey: string;
      quantity: number;
      purchasePrice: number;
      gstRate: number;
      discountAmount: number;
    }[];
  }) => ActionResult<PurchaseOrder>;

  // Customers
  saveCustomer: (
    data: CustomerSaveData
  ) => ActionResult<Customer>;
  createQuickCustomer: (
    data: CustomerSaveData
  ) => ActionResult<Customer>;
  toggleCustomerStatus: (customerId: string) => ActionResult;
  recordCustomerPayment: (params: {
    customerId: string;
    amount: number;
    paymentMethod: Exclude<PaymentMethod, "SPLIT" | "CREDIT">;
    referenceNumber?: string;
    notes?: string;
  }) => ActionResult;

  // Returns & Expenses
  processSalesReturn: (params: {
    invoiceId: string;
    items: {
      sellableKey: string;
      quantity: number;
      condition: ReturnCondition;
    }[];
    refundMethod: Exclude<PaymentMethod, "SPLIT" | "CREDIT">;
    reason: string;
    authorizedBy: string;
    idempotencyKey: string;
  }) => ActionResult<SalesReturn>;

  saveExpense: (
    data: Omit<Expense, "id" | "createdAt" | "recordedBy"> & { id?: string }
  ) => ActionResult<Expense>;
  deleteExpense: (expenseId: string) => ActionResult;

  // Settings & Backup
  updateSettings: (partial: Partial<StoreSettings>) => ActionResult;
  exportBackupSnapshot: () => string;
  restoreBackupSnapshot: (jsonStr: string) => ActionResult;
  resetDemoData: () => void;
}

function adjustProductItemStock(
  products: Product[],
  productId: string,
  variantId: string | undefined,
  deltaSellable: number,
  deltaDamaged = 0,
  deltaExpired = 0
): { updated: Product[]; prevStock: number; nextStock: number } {
  let prevStock = 0;
  let nextStock = 0;

  const updated = products.map((p) => {
    if (p.id !== productId) return p;

    if (variantId && p.hasVariants) {
      const nextVariants = p.variants.map((v) => {
        if (v.id !== variantId) return v;
        prevStock = v.currentStock;
        nextStock = prevStock + deltaSellable;
        return {
          ...v,
          currentStock: nextStock,
          damagedStock: Math.max(0, v.damagedStock + deltaDamaged),
          expiredStock: Math.max(0, v.expiredStock + deltaExpired),
        };
      });
      const aggCurrent = nextVariants.reduce((s, v) => s + v.currentStock, 0);
      const aggDamaged = nextVariants.reduce((s, v) => s + v.damagedStock, 0);
      const aggExpired = nextVariants.reduce((s, v) => s + v.expiredStock, 0);
      return {
        ...p,
        variants: nextVariants,
        currentStock: aggCurrent,
        damagedStock: aggDamaged,
        expiredStock: aggExpired,
        updatedAt: new Date().toISOString(),
      };
    }

    prevStock = p.currentStock;
    nextStock = prevStock + deltaSellable;
    return {
      ...p,
      currentStock: nextStock,
      damagedStock: Math.max(0, p.damagedStock + deltaDamaged),
      expiredStock: Math.max(0, p.expiredStock + deltaExpired),
      updatedAt: new Date().toISOString(),
    };
  });

  return { updated, prevStock, nextStock };
}

export const usePosStore = create<PosState>()(
  persist(
    (set, get) => ({
      currentUserId: null,
      sessionStartedAt: null,
      authInitialized: false,
      darkMode: false,

      users: INITIAL_USERS,
      roles: INITIAL_ROLES,
      categories: INITIAL_CATEGORIES,
      brands: INITIAL_BRANDS,
      products: INITIAL_PRODUCTS,
      suppliers: INITIAL_SUPPLIERS,
      supplierPayments: INITIAL_SUPPLIER_PAYMENTS,
      customers: INITIAL_CUSTOMERS,
      customerPayments: INITIAL_CUSTOMER_PAYMENTS,
      invoices: INITIAL_INVOICES,
      heldBills: [],
      purchases: INITIAL_PURCHASES,
      stockMovements: INITIAL_STOCK_MOVEMENTS,
      returns: INITIAL_RETURNS,
      expenses: INITIAL_EXPENSES,
      printJobs: INITIAL_BARCODE_PRINT_JOBS,
      auditLogs: INITIAL_AUDIT_LOGS,
      settings: INITIAL_SETTINGS,

      posCart: [],
      posCustomerId: null,
      posBillDiscountType: INITIAL_SETTINGS.discountSettings.overallBill.type,
      posBillDiscountValue: 0,
      posIsInterState: false,
      processedIdempotencyKeys: [],

      getCurrentUser: () => {
        const { users, currentUserId } = get();
        if (!currentUserId) return null;
        return users.find((u) => u.id === currentUserId) || null;
      },

      hasPermission: (perm) => {
        const user = get().getCurrentUser();
        if (!user || user.status !== "ACTIVE") return false;
        const role = get().roles[user.roleId];
        return role ? role.permissions.includes(perm) : false;
      },

      verifyManagerPin: (pin) => {
        const user = get().users.find(
          (u) =>
            u.status === "ACTIVE" &&
            (u.roleId === "SUPER_ADMIN" || u.roleId === "STORE_MANAGER") &&
            u.pinCode === pin.trim()
        );
        return user || null;
      },

      logAudit: (module, action, reference, details) => {
        const user = get().getCurrentUser();
        const entry: AuditLog = {
          id: generateId("AUD"),
          userId: user?.id || "SYSTEM",
          userName: user?.name || "System",
          roleId: user?.roleId || "SUPER_ADMIN",
          action,
          module,
          reference,
          details,
          createdAt: new Date().toISOString(),
        };
        set((s) => ({ auditLogs: [entry, ...s.auditLogs].slice(0, 500) }));
      },

      toggleDarkMode: () => set((s) => ({ darkMode: !s.darkMode })),

      setAuthenticatedUser: (user) => set((s) => ({
        currentUserId: user.id,
        sessionStartedAt: new Date().toISOString(),
        authInitialized: true,
        users: s.users.some((existing) => existing.id === user.id)
          ? s.users.map((existing) => existing.id === user.id ? { ...existing, ...user } : existing)
          : [user, ...s.users],
        roles: {
          ...s.roles,
          [user.roleId]: s.roles[user.roleId]
            ? { ...s.roles[user.roleId], name: user.roleId.replaceAll("_", " "), permissions: (user as User & { role?: { permissions: PermissionKey[] } }).role?.permissions ?? s.roles[user.roleId].permissions }
            : { id: user.roleId, name: user.roleId.replaceAll("_", " "), description: "Backend-assigned role", permissions: (user as User & { role?: { permissions: PermissionKey[] } }).role?.permissions ?? [] },
        },
      })),

      clearAuthenticatedUser: () => set({ currentUserId: null, sessionStartedAt: null, authInitialized: true }),

      login: (email, password) => {
        const cleanEmail = email.trim().toLowerCase();
        const user = get().users.find((u) => u.email.toLowerCase() === cleanEmail);
        if (!user) {
          return { ok: false, error: "Invalid email or password" };
        }
        if (user.status !== "ACTIVE") {
          return { ok: false, error: "This user account has been deactivated. Contact Store Owner." };
        }
        if (password.trim().length < 4) {
          return { ok: false, error: "Invalid credentials" };
        }
        const now = new Date().toISOString();
        set((s) => ({
          currentUserId: user.id,
          sessionStartedAt: now,
          users: s.users.map((u) => (u.id === user.id ? { ...u, lastLoginAt: now } : u)),
        }));
        get().logAudit("AUTH", "USER_LOGIN", user.email, `${user.name} signed in`);
        return { ok: true, data: user };
      },

      loginAsRole: (userId) => {
        if (DATA_MODE === "api") {
          return { ok: false, error: "Role switching is disabled in API mode" };
        }
        const user = get().users.find((u) => u.id === userId);
        if (!user || user.status !== "ACTIVE") {
          return { ok: false, error: "User unavailable or inactive" };
        }
        const now = new Date().toISOString();
        set((s) => ({
          currentUserId: user.id,
          sessionStartedAt: now,
          users: s.users.map((u) => (u.id === user.id ? { ...u, lastLoginAt: now } : u)),
        }));
        get().logAudit("AUTH", "ROLE_SWITCH_LOGIN", user.email, `Switched session to ${user.name}`);
        return { ok: true, data: user };
      },

      logout: () => {
        const user = get().getCurrentUser();
        if (user) {
          get().logAudit("AUTH", "USER_LOGOUT", user.email, `${user.name} logged out`);
        }
        set({ currentUserId: null, sessionStartedAt: null, authInitialized: true });
      },

      updateProfile: ({ name, mobile }) => {
        const user = get().getCurrentUser();
        if (!user) return { ok: false, error: "Not authenticated" };
        const initials = name
          .split(" ")
          .filter(Boolean)
          .slice(0, 2)
          .map((p) => p[0].toUpperCase())
          .join("");
        set((s) => ({
          users: s.users.map((u) =>
            u.id === user.id ? { ...u, name, mobile, avatarInitials: initials || u.avatarInitials } : u
          ),
        }));
        get().logAudit("AUTH", "PROFILE_UPDATED", user.id, `Updated profile details for ${name}`);
        return { ok: true };
      },

      saveUser: (data) => {
        const existingEmail = get().users.find(
          (u) => u.email.toLowerCase() === data.email.toLowerCase() && u.id !== data.id
        );
        if (existingEmail) {
          return { ok: false, error: "A user with this email already exists" };
        }
        const initials = data.name
          .split(" ")
          .filter(Boolean)
          .slice(0, 2)
          .map((p) => p[0].toUpperCase())
          .join("");

        if (data.id) {
          let updatedUser: User | undefined;
          set((s) => ({
            users: s.users.map((u) => {
              if (u.id !== data.id) return u;
              updatedUser = { ...u, ...data, avatarInitials: initials || u.avatarInitials };
              return updatedUser;
            }),
          }));
          get().logAudit("USERS", "USER_UPDATED", data.id, `Updated user ${data.name} (${data.roleId})`);
          return { ok: true, data: updatedUser };
        }

        const newUser: User = {
          ...data,
          id: generateId("USR"),
          avatarInitials: initials || "ST",
          createdAt: new Date().toISOString(),
        };
        set((s) => ({ users: [newUser, ...s.users] }));
        get().logAudit("USERS", "USER_CREATED", newUser.id, `Created user ${newUser.name} (${newUser.roleId})`);
        return { ok: true, data: newUser };
      },

      toggleUserStatus: (userId) => {
        const target = get().users.find((u) => u.id === userId);
        if (!target) return { ok: false, error: "User not found" };
        if (target.id === get().currentUserId) {
          return { ok: false, error: "You cannot deactivate your own active account" };
        }
        const nextStatus: EntityStatus = target.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
        set((s) => ({
          users: s.users.map((u) => (u.id === userId ? { ...u, status: nextStatus } : u)),
        }));
        get().logAudit(
          "USERS",
          nextStatus === "ACTIVE" ? "USER_ACTIVATED" : "USER_DEACTIVATED",
          target.id,
          `${target.name} marked as ${nextStatus}`
        );
        return { ok: true };
      },

      updateRolePermissions: (roleId, permissions) => {
        set((s) => ({
          roles: {
            ...s.roles,
            [roleId]: {
              ...s.roles[roleId],
              permissions,
            },
          },
        }));
        get().logAudit("USERS", "PERMISSIONS_UPDATED", roleId, `Updated permissions for role ${roleId}`);
        return { ok: true };
      },

      saveCategory: (data) => {
        const duplicate = get().categories.find(
          (c) => c.name.toLowerCase() === data.name.trim().toLowerCase() && c.id !== data.id
        );
        if (duplicate) return { ok: false, error: "Category name already exists" };

        if (data.id) {
          let updated: Category | undefined;
          set((s) => ({
            categories: s.categories.map((c) => {
              if (c.id !== data.id) return c;
              updated = { ...c, ...data, name: data.name.trim() };
              return updated;
            }),
          }));
          get().logAudit("CATEGORIES", "CATEGORY_UPDATED", data.id, `Updated category ${data.name}`);
          return { ok: true, data: updated };
        }

        const cat: Category = {
          id: generateId("CAT"),
          name: data.name.trim(),
          description: data.description,
          status: data.status,
          subcategories: [],
          createdAt: new Date().toISOString(),
        };
        set((s) => ({ categories: [cat, ...s.categories] }));
        get().logAudit("CATEGORIES", "CATEGORY_CREATED", cat.id, `Created category ${cat.name}`);
        return { ok: true, data: cat };
      },

      addSubcategory: (categoryId, name) => {
        const clean = name.trim();
        if (!clean) return { ok: false, error: "Subcategory name is required" };
        const cat = get().categories.find((c) => c.id === categoryId);
        if (!cat) return { ok: false, error: "Category not found" };
        if (cat.subcategories.some((sc) => sc.name.toLowerCase() === clean.toLowerCase())) {
          return { ok: false, error: "Subcategory already exists in this category" };
        }
        const subId = generateId("SUB");
        set((s) => ({
          categories: s.categories.map((c) =>
            c.id === categoryId
              ? {
                  ...c,
                  subcategories: [
                    ...c.subcategories,
                    { id: subId, name: clean, categoryId, status: "ACTIVE" },
                  ],
                }
              : c
          ),
        }));
        get().logAudit("CATEGORIES", "SUBCATEGORY_ADDED", subId, `Added subcategory ${clean} to ${cat.name}`);
        return { ok: true };
      },

      toggleSubcategoryStatus: (categoryId, subcategoryId) => {
        set((s) => ({
          categories: s.categories.map((c) =>
            c.id === categoryId
              ? {
                  ...c,
                  subcategories: c.subcategories.map((sc) =>
                    sc.id === subcategoryId
                      ? { ...sc, status: sc.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" }
                      : sc
                  ),
                }
              : c
          ),
        }));
        return { ok: true };
      },

      toggleCategoryStatus: (categoryId) => {
        const target = get().categories.find((c) => c.id === categoryId);
        if (!target) return { ok: false, error: "Category not found" };
        const nextStatus: EntityStatus = target.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
        set((s) => ({
          categories: s.categories.map((c) =>
            c.id === categoryId ? { ...c, status: nextStatus } : c
          ),
        }));
        get().logAudit("CATEGORIES", "CATEGORY_STATUS", categoryId, `${target.name} set to ${nextStatus}`);
        return { ok: true };
      },

      saveBrand: (data) => {
        const duplicate = get().brands.find(
          (b) => b.name.toLowerCase() === data.name.trim().toLowerCase() && b.id !== data.id
        );
        if (duplicate) return { ok: false, error: "Brand name already exists" };

        if (data.id) {
          let updated: Brand | undefined;
          set((s) => ({
            brands: s.brands.map((b) => {
              if (b.id !== data.id) return b;
              updated = { ...b, ...data, name: data.name.trim() };
              return updated;
            }),
          }));
          get().logAudit("BRANDS", "BRAND_UPDATED", data.id, `Updated brand ${data.name}`);
          return { ok: true, data: updated };
        }

        const brand: Brand = {
          id: generateId("BRD"),
          name: data.name.trim(),
          description: data.description,
          status: data.status,
          createdAt: new Date().toISOString(),
        };
        set((s) => ({ brands: [brand, ...s.brands] }));
        get().logAudit("BRANDS", "BRAND_CREATED", brand.id, `Created brand ${brand.name}`);
        return { ok: true, data: brand };
      },

      toggleBrandStatus: (brandId) => {
        const target = get().brands.find((b) => b.id === brandId);
        if (!target) return { ok: false, error: "Brand not found" };
        const nextStatus: EntityStatus = target.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
        set((s) => ({
          brands: s.brands.map((b) => (b.id === brandId ? { ...b, status: nextStatus } : b)),
        }));
        get().logAudit("BRANDS", "BRAND_STATUS", brandId, `${target.name} set to ${nextStatus}`);
        return { ok: true };
      },

      saveProduct: (payload) => {
        const state = get();
        const cat = state.categories.find((c) => c.id === payload.categoryId);
        if (!cat || cat.status !== "ACTIVE") {
          return { ok: false, error: "Selected category is invalid or inactive" };
        }
        const brand = state.brands.find((b) => b.id === payload.brandId);
        if (!brand || brand.status !== "ACTIVE") {
          return { ok: false, error: "Selected brand is invalid or inactive" };
        }

        const existingProduct = payload.id
          ? state.products.find((p) => p.id === payload.id)
          : undefined;

        const existingSkus = getAllExistingSkus(
          state.products.filter((p) => p.id !== payload.id)
        );
        const existingBarcodes = getAllExistingBarcodes(
          state.products.filter((p) => p.id !== payload.id)
        );

        const cleanSku = payload.sku.trim().toUpperCase();
        if (existingSkus.has(cleanSku)) {
          return { ok: false, error: `Duplicate SKU "${cleanSku}" already exists` };
        }

        let productBarcode = (payload.barcode || "").trim();
        if (!payload.hasVariants) {
          if (!productBarcode) {
            productBarcode = generateInternalCode128(existingBarcodes);
          } else {
            const fmtCheck = validateBarcodeFormat(productBarcode, payload.barcodeType);
            if (!fmtCheck.valid) return { ok: false, error: fmtCheck.error };
            if (existingBarcodes.has(productBarcode.toUpperCase())) {
              return { ok: false, error: `Duplicate barcode "${productBarcode}" already assigned` };
            }
          }
          existingSkus.add(cleanSku);
          existingBarcodes.add(productBarcode.toUpperCase());
        } else {
          if (!payload.variants || payload.variants.length === 0) {
            return { ok: false, error: "Add at least one sellable variant" };
          }
          if (!productBarcode) {
            productBarcode = generateInternalCode128(existingBarcodes);
          }
        }

        const processedVariants = (payload.variants || []).map((v) => {
          const vSku = v.sku.trim().toUpperCase();
          let vBarcode = (v.barcode || "").trim();
          if (!vBarcode) {
            vBarcode = generateInternalCode128(existingBarcodes);
          }
          return { ...v, sku: vSku, barcode: vBarcode };
        });

        if (payload.hasVariants) {
          for (const v of processedVariants) {
            if (existingSkus.has(v.sku)) {
              return { ok: false, error: `Duplicate variant SKU "${v.sku}"` };
            }
            const fmtCheck = validateBarcodeFormat(v.barcode, v.barcodeType);
            if (!fmtCheck.valid) {
              return { ok: false, error: `Variant ${v.sku}: ${fmtCheck.error}` };
            }
            if (existingBarcodes.has(v.barcode.toUpperCase())) {
              return { ok: false, error: `Duplicate variant barcode "${v.barcode}"` };
            }
            existingSkus.add(v.sku);
            existingBarcodes.add(v.barcode.toUpperCase());
          }
        }

        const now = new Date().toISOString();
        const user = state.getCurrentUser();

        if (existingProduct) {
          const totalVariantStock = payload.hasVariants
            ? processedVariants.reduce((sum, v) => sum + v.currentStock, 0)
            : payload.openingStock;
          const stockDifference = totalVariantStock - existingProduct.currentStock;
          const stockMovement: StockMovement | undefined =
            !payload.hasVariants && stockDifference !== 0
              ? {
                  id: generateId("STK"),
                  productId: existingProduct.id,
                  sellableKey: existingProduct.id,
                  productName: payload.name,
                  sku: cleanSku,
                  movementType: "MANUAL_ADJUSTMENT",
                  previousStock: existingProduct.currentStock,
                  addedQty: Math.max(stockDifference, 0),
                  reducedQty: Math.max(-stockDifference, 0),
                  currentStock: totalVariantStock,
                  reference: existingProduct.id,
                  reason: "Opening stock updated from product editor",
                  userId: user?.id || "SYSTEM",
                  userName: user?.name || "System",
                  createdAt: now,
                }
              : undefined;

          const updated: Product = {
            ...existingProduct,
            ...payload,
            sku: cleanSku,
            barcode: productBarcode,
            currentStock: totalVariantStock,
            variants: processedVariants.map((v) => ({
              ...v,
              productId: existingProduct.id,
              ...(!payload.hasVariants ? { status: "INACTIVE" as const } : {}),
            })),
            updatedAt: now,
          };

          set((s) => ({
            products: s.products.map((p) => (p.id === existingProduct.id ? updated : p)),
            ...(stockMovement ? { stockMovements: [stockMovement, ...s.stockMovements] } : {}),
          }));
          get().logAudit("PRODUCTS", "PRODUCT_UPDATED", updated.id, `Updated product ${updated.name} (${updated.sku})`);
          return { ok: true, data: updated };
        }

        const newId = generateId("PRD");
        const variantsWithId = processedVariants.map((v) => ({
          ...v,
          id: v.id || generateId("VAR"),
          productId: newId,
        }));
        const initialStock = payload.hasVariants
          ? variantsWithId.reduce((sum, v) => sum + v.currentStock, 0)
          : payload.openingStock;

        const newProduct: Product = {
          ...payload,
          id: newId,
          sku: cleanSku,
          barcode: productBarcode,
          currentStock: initialStock,
          damagedStock: 0,
          expiredStock: 0,
          variants: variantsWithId,
          createdAt: now,
          updatedAt: now,
        };

        const movements: StockMovement[] = [];
        if (payload.hasVariants) {
          for (const v of variantsWithId) {
            if (v.currentStock > 0) {
              movements.push({
                id: generateId("STK"),
                productId: newId,
                variantId: v.id,
                sellableKey: `${newId}__${v.id}`,
                productName: `${newProduct.name} (${[v.size, v.weight, v.color].filter(Boolean).join("/") || v.sku})`,
                sku: v.sku,
                movementType: "OPENING",
                previousStock: 0,
                addedQty: v.currentStock,
                reducedQty: 0,
                currentStock: v.currentStock,
                reference: newId,
                reason: "Opening stock on creation",
                userId: user?.id || "SYSTEM",
                userName: user?.name || "System",
                createdAt: now,
              });
            }
          }
        } else if (initialStock > 0) {
          movements.push({
            id: generateId("STK"),
            productId: newId,
            sellableKey: newId,
            productName: newProduct.name,
            sku: newProduct.sku,
            movementType: "OPENING",
            previousStock: 0,
            addedQty: initialStock,
            reducedQty: 0,
            currentStock: initialStock,
            reference: newId,
            reason: "Opening stock on creation",
            userId: user?.id || "SYSTEM",
            userName: user?.name || "System",
            createdAt: now,
          });
        }

        set((s) => ({
          products: [newProduct, ...s.products],
          stockMovements: [...movements, ...s.stockMovements],
        }));
        get().logAudit("PRODUCTS", "PRODUCT_CREATED", newId, `Created product ${newProduct.name} (${newProduct.sku})`);
        return { ok: true, data: newProduct };
      },

      toggleProductStatus: (productId) => {
        const target = get().products.find((p) => p.id === productId);
        if (!target) return { ok: false, error: "Product not found" };
        const nextStatus: EntityStatus = target.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
        set((s) => ({
          products: s.products.map((p) =>
            p.id === productId ? { ...p, status: nextStatus, updatedAt: new Date().toISOString() } : p
          ),
        }));
        get().logAudit("PRODUCTS", "PRODUCT_STATUS", productId, `${target.name} set to ${nextStatus}`);
        return { ok: true };
      },

      bulkUpdatePrices: (updates) => {
        if (updates.length === 0) return { ok: false, error: "No updates provided" };
        for (const u of updates) {
          if (u.mrp < u.sellingPrice || u.sellingPrice <= 0 || u.purchasePrice < 0) {
            return { ok: false, error: "Invalid price values detected (MRP must be >= Selling Price)" };
          }
        }

        set((s) => ({
          products: s.products.map((p) => {
            const direct = updates.find((u) => u.productId === p.id && !u.variantId);
            let next = p;
            if (direct) {
              next = {
                ...next,
                purchasePrice: direct.purchasePrice,
                sellingPrice: direct.sellingPrice,
                mrp: direct.mrp,
                updatedAt: new Date().toISOString(),
              };
            }
            if (p.hasVariants) {
              const nextVariants = p.variants.map((v) => {
                const vu = updates.find((u) => u.productId === p.id && u.variantId === v.id);
                return vu
                  ? {
                      ...v,
                      purchasePrice: vu.purchasePrice,
                      sellingPrice: vu.sellingPrice,
                      mrp: vu.mrp,
                    }
                  : v;
              });
              next = { ...next, variants: nextVariants, updatedAt: new Date().toISOString() };
            }
            return next;
          }),
        }));

        get().logAudit(
          "PRODUCTS",
          "BULK_PRICE_UPDATE",
          `${updates.length} items`,
          `Updated prices for ${updates.length} sellable items`
        );
        return { ok: true };
      },

      importProductsBatch: (rows) => {
        let imported = 0;
        let skipped = 0;
        const errors: string[] = [];

        rows.forEach((row, idx) => {
          const state = get();
          let cat = state.categories.find(
            (c) => c.name.toLowerCase() === row.categoryName.trim().toLowerCase() && c.status === "ACTIVE"
          );
          if (!cat) {
            const res = state.saveCategory({
              name: row.categoryName.trim() || "General",
              status: "ACTIVE",
            });
            cat = res.data;
          }

          let brand = get().brands.find(
            (b) => b.name.toLowerCase() === row.brandName.trim().toLowerCase() && b.status === "ACTIVE"
          );
          if (!brand) {
            const res = get().saveBrand({
              name: row.brandName.trim() || "Generic",
              status: "ACTIVE",
            });
            brand = res.data;
          }

          if (!cat || !brand) {
            skipped++;
            errors.push(`Row ${idx + 2}: Invalid category/brand`);
            return;
          }

          const subcategory = row.subcategoryName
            ? cat.subcategories.find(
                (item) => item.name.toLowerCase() === row.subcategoryName?.trim().toLowerCase()
              )
            : undefined;
          if (row.subcategoryName && !subcategory) {
            skipped++;
            errors.push(`Row ${idx + 2}: Subcategory "${row.subcategoryName}" was not found`);
            return;
          }

          const variants = (row.variants ?? []).map((variant) => ({
            ...variant,
            id: generateId("VAR"),
            productId: "",
            barcode: variant.barcode ?? "",
            barcodeType: variant.barcodeType ?? "CODE128",
            individualWeight: variant.individualWeight,
            purchasePrice: variant.purchasePrice,
            sellingPrice: variant.sellingPrice,
            mrp: variant.mrp,
            currentStock: variant.currentStock ?? 0,
            damagedStock: 0,
            expiredStock: 0,
            minStock: variant.minStock ?? row.minStock ?? 0,
            status: variant.status ?? "ACTIVE",
          }));

          const res = get().saveProduct({
            name: row.name,
            categoryId: cat.id,
            subcategoryId: subcategory?.id,
            brandId: brand.id,
            hsnCode: row.hsnCode,
            sku: row.sku,
            barcode: row.barcode || "",
            barcodeType: row.barcodeType ?? "CODE128",
            purchasePrice: row.purchasePrice,
            sellingPrice: row.sellingPrice,
            mrp: row.mrp,
            individualWeight: row.individualWeight,
            weightUnit: row.weightUnit,
            gstRate: row.gstRate,
            unit: row.unit || "Piece",
            openingStock: row.openingStock ?? 0,
            minStock: row.minStock ?? 10,
            imageUrl: row.imageUrl,
            status: row.status ?? "ACTIVE",
            expiryTracking: row.expiryTracking ?? false,
            expiryDate: row.expiryDate,
            hasVariants: row.hasVariants ?? variants.length > 0,
            variants,
          });

          if (res.ok) {
            imported++;
          } else {
            skipped++;
            errors.push(`Row ${idx + 2} (${row.sku}): ${res.error}`);
          }
        });

        return { ok: true, data: { imported, skipped, errors } };
      },

      assignOrRegenerateBarcode: ({
        productId,
        variantId,
        barcode,
        barcodeType,
        isRegeneration,
        authorizedBy,
      }) => {
        const state = get();
        const excludeKey = variantId ? `${productId}__${variantId}` : productId;
        const existingBarcodes = getAllExistingBarcodes(state.products, excludeKey);

        let nextBarcode = (barcode || "").trim();
        if (!nextBarcode) {
          if (barcodeType !== "CODE128") {
            return {
              ok: false,
              error: "Only Code 128 can be auto-generated internally. Official GS1 EAN-13/EAN-8 numbers must be entered from licensed product packaging.",
            };
          }
          nextBarcode = generateInternalCode128(existingBarcodes);
        } else {
          const check = validateBarcodeFormat(nextBarcode, barcodeType);
          if (!check.valid) return { ok: false, error: check.error };
          if (existingBarcodes.has(nextBarcode.toUpperCase())) {
            return { ok: false, error: `Barcode "${nextBarcode}" is already assigned to another active item` };
          }
        }

        let oldBarcode = "";
        let itemName = "";

        set((s) => ({
          products: s.products.map((p) => {
            if (p.id !== productId) return p;
            itemName = p.name;
            if (variantId && p.hasVariants) {
              return {
                ...p,
                updatedAt: new Date().toISOString(),
                variants: p.variants.map((v) => {
                  if (v.id !== variantId) return v;
                  oldBarcode = v.barcode;
                  return { ...v, barcode: nextBarcode, barcodeType };
                }),
              };
            }
            oldBarcode = p.barcode;
            return {
              ...p,
              barcode: nextBarcode,
              barcodeType,
              updatedAt: new Date().toISOString(),
            };
          }),
        }));

        get().logAudit(
          "BARCODE",
          isRegeneration ? "BARCODE_REGENERATED" : "BARCODE_ASSIGNED",
          nextBarcode,
          `${isRegeneration ? "Regenerated" : "Assigned"} ${barcodeType} barcode for ${itemName}${
            oldBarcode ? ` (previous: ${oldBarcode})` : ""
          }${authorizedBy ? ` | Authorized by: ${authorizedBy}` : ""}`
        );

        return { ok: true, data: nextBarcode };
      },

      bulkGenerateMissingBarcodes: (sellableKeys) => {
        let count = 0;
        const sellables = getSellableItems(get().products);
        for (const key of sellableKeys) {
          const item = sellables.find((s) => s.key === key);
          if (!item) continue;
          if (!item.barcode) {
            const res = get().assignOrRegenerateBarcode({
              productId: item.productId,
              variantId: item.variantId,
              barcodeType: "CODE128",
            });
            if (res.ok) count++;
          }
        }
        return { ok: true, data: count };
      },

      recordBarcodePrintJob: (job) => {
        const user = get().getCurrentUser();
        const entry: BarcodePrintJob = {
          ...job,
          id: generateId("PRT"),
          printedBy: user?.name || "System",
          printedAt: new Date().toISOString(),
        };
        set((s) => ({ printJobs: [entry, ...s.printJobs] }));
        get().logAudit(
          "BARCODE",
          job.isReprint ? "BARCODE_REPRINTED" : "BARCODE_PRINTED",
          entry.id,
          `${job.isReprint ? "Reprinted" : "Printed"} ${job.totalLabels} label(s) [${job.template}] on ${job.printerName}`
        );
        return { ok: true, data: entry };
      },

      addToCartByBarcode: (rawBarcode) => {
        const clean = rawBarcode.trim().toUpperCase();
        if (!clean) return { ok: false, error: "Scan or enter a barcode" };

        const sellables = getSellableItems(get().products);
        const match = sellables.find((item) => item.barcode.trim().toUpperCase() === clean);
        if (!match) {
          return {
            ok: false,
            error: `Product not found for barcode "${rawBarcode.trim()}".`,
          };
        }
        if (match.status !== "ACTIVE") {
          return { ok: false, error: `${match.name} is inactive and cannot be billed` };
        }

        const res = get().addToCartByKey(match.key, 1);
        if (!res.ok) return { ok: false, error: res.error };
        return { ok: true, data: { name: match.name, sku: match.sku } };
      },

      addToCartByKey: (sellableKey, qty = 1) => {
        const sellables = getSellableItems(get().products);
        const item = sellables.find((s) => s.key === sellableKey);
        if (!item) return { ok: false, error: "Product not found" };
        if (item.status !== "ACTIVE") {
          return { ok: false, error: `${item.name} is inactive and cannot be billed` };
        }
        if (item.currentStock <= 0) {
          get().logAudit(
            "POS",
            "NEGATIVE_STOCK_BLOCKED",
            item.sku,
            `Attempted to add out-of-stock item ${item.name} (${item.sku}) to POS cart`
          );
          return { ok: false, error: `${item.name} is out of stock (0 available)` };
        }

        const existing = get().posCart.find((c) => c.sellableKey === sellableKey);
        const nextQty = (existing?.quantity || 0) + qty;
        if (nextQty > item.currentStock) {
          return {
            ok: false,
            error: `Insufficient stock for ${item.name}. Available: ${item.currentStock} ${item.unit}`,
          };
        }

        set((s) => {
          if (existing) {
            return {
              posCart: s.posCart.map((c) =>
                c.sellableKey === sellableKey
                  ? { ...c, quantity: nextQty, maxStock: item.currentStock }
                  : c
              ),
            };
          }
          const newItem: CartItem = {
            sellableKey: item.key,
            productId: item.productId,
            variantId: item.variantId,
            name: item.name,
            variantLabel: item.variantLabel,
            sku: item.sku,
            barcode: item.barcode,
            hsnCode: item.hsnCode,
            unit: item.unit,
            imageUrl: item.imageUrl,
            quantity: qty,
            unitPrice: item.sellingPrice,
            mrp: item.mrp,
            purchasePrice: item.purchasePrice,
            discountType: get().settings.discountSettings.individualProduct.type,
            discountValue: 0,
            gstRate: item.gstRate,
            maxStock: item.currentStock,
          };
          return { posCart: [...s.posCart, newItem] };
        });

        return { ok: true };
      },

      updateCartItemQty: (sellableKey, qty) => {
        if (qty <= 0) {
          get().removeFromCart(sellableKey);
          return { ok: true };
        }
        const sellables = getSellableItems(get().products);
        const live = sellables.find((s) => s.key === sellableKey);
        const maxAvail = live?.currentStock ?? 0;
        if (qty > maxAvail) {
          return {
            ok: false,
            error: `Only ${maxAvail} ${live?.unit || "units"} available in sellable stock`,
          };
        }
        set((s) => ({
          posCart: s.posCart.map((c) =>
            c.sellableKey === sellableKey ? { ...c, quantity: qty, maxStock: maxAvail } : c
          ),
        }));
        return { ok: true };
      },

      updateCartItemDiscount: (sellableKey, discountType, discountValue) => {
        const item = get().posCart.find((cartItem) => cartItem.sellableKey === sellableKey);
        if (!item) return { ok: false, error: "Cart item not found" };

        const validationError = validateProductDiscount(
          discountType,
          discountValue,
          item.unitPrice * item.quantity,
          get().settings.discountSettings.individualProduct
        );
        if (validationError) return { ok: false, error: validationError };

        const configuredType = get().settings.discountSettings.individualProduct.type;
        set((s) => ({
          posCart: s.posCart.map((c) =>
            c.sellableKey === sellableKey
              ? { ...c, discountType: configuredType, discountValue }
              : c
          ),
        }));
        return { ok: true };
      },

      removeFromCart: (sellableKey) => {
        set((s) => ({
          posCart: s.posCart.filter((c) => c.sellableKey !== sellableKey),
        }));
      },

      clearCart: () => {
        const discountType = get().settings.discountSettings.overallBill.type;
        set({
          posCart: [],
          posCustomerId: null,
          posBillDiscountType: discountType,
          posBillDiscountValue: 0,
          posIsInterState: false,
        });
      },

      setPosCustomer: (customerId) => set({ posCustomerId: customerId }),
      setPosBillDiscount: (type, value) => {
        const state = get();
        const preDiscountTotals = calculateCartTotals(
          state.posCart,
          "FLAT",
          0,
          state.posIsInterState,
          state.settings.discountSettings
        );
        const eligibleSubtotal =
          preDiscountTotals.grossSubtotal - preDiscountTotals.itemDiscountsTotal;
        const rule = state.settings.discountSettings.overallBill;
        const validationError = validateBillDiscount(type, value, eligibleSubtotal, rule);
        if (validationError) return { ok: false, error: validationError };

        set({ posBillDiscountType: rule.type, posBillDiscountValue: value });
        return { ok: true };
      },
      setPosInterState: (interState) => set({ posIsInterState: interState }),

      holdCurrentBill: (label, notes) => {
        const state = get();
        if (state.posCart.length === 0) {
          return { ok: false, error: "Cart is empty. Add items before holding a bill." };
        }
        const user = state.getCurrentUser();
        const customer = state.customers.find((c) => c.id === state.posCustomerId);
        const discountType = state.settings.discountSettings.overallBill.type;
        const held: HeldBill = {
          id: generateId("HOLD"),
          label: label?.trim() || `Bill #${state.heldBills.length + 1}`,
          customerId: customer?.id,
          customerName: customer?.name || "Walk-in Customer",
          items: state.posCart,
          billDiscountType: discountType,
          billDiscountValue: state.posBillDiscountValue,
          isInterState: state.posIsInterState,
          notes,
          heldBy: user?.name || "Staff",
          heldAt: new Date().toISOString(),
        };

        // SRS Rule: Holding a bill does NOT deduct stock!
        set((s) => ({
          heldBills: [held, ...s.heldBills],
          posCart: [],
          posCustomerId: null,
          posBillDiscountType: discountType,
          posBillDiscountValue: 0,
          posIsInterState: false,
        }));
        get().logAudit("POS", "BILL_HELD", held.id, `Held bill "${held.label}" (${held.items.length} items) without deducting stock`);
        return { ok: true, data: held };
      },

      resumeHeldBill: (heldId) => {
        const held = get().heldBills.find((h) => h.id === heldId);
        if (!held) return { ok: false, error: "Held bill not found" };
        if (get().posCart.length > 0) {
          return { ok: false, error: "Clear or hold the current active cart before resuming another bill" };
        }
        const state = get();
        const productRule = state.settings.discountSettings.individualProduct;
        const resumedItems = held.items.map((item) => {
          const canKeepDiscount =
            productRule.enabled &&
            item.discountType === productRule.type &&
            !validateProductDiscount(
              productRule.type,
              item.discountValue,
              item.unitPrice * item.quantity,
              productRule
            );
          return {
            ...item,
            discountType: productRule.type,
            discountValue: canKeepDiscount ? item.discountValue : 0,
          };
        });
        const billRule = state.settings.discountSettings.overallBill;
        const preBillDiscountTotals = calculateCartTotals(
          resumedItems,
          billRule.type,
          0,
          state.posIsInterState,
          state.settings.discountSettings
        );
        const eligibleSubtotal =
          preBillDiscountTotals.grossSubtotal - preBillDiscountTotals.itemDiscountsTotal;
        const billDiscountValue =
          billRule.enabled &&
          held.billDiscountType === billRule.type &&
          !validateBillDiscount(
            billRule.type,
            held.billDiscountValue,
            eligibleSubtotal,
            billRule
          )
            ? held.billDiscountValue
            : 0;
        set((s) => ({
          posCart: resumedItems,
          posCustomerId: held.customerId || null,
          posBillDiscountType: billRule.type,
          posBillDiscountValue: billDiscountValue,
          posIsInterState: held.isInterState,
          heldBills: s.heldBills.filter((h) => h.id !== heldId),
        }));
        get().logAudit("POS", "BILL_RESUMED", held.id, `Resumed held bill "${held.label}"`);
        return { ok: true };
      },

      deleteHeldBill: (heldId) => {
        set((s) => ({ heldBills: s.heldBills.filter((h) => h.id !== heldId) }));
        get().logAudit("POS", "HELD_BILL_DISCARDED", heldId, `Discarded held bill ${heldId}`);
      },

      completeSale: ({
        paymentMethod,
        paymentReference,
        splitPayments,
        amountTendered,
        idempotencyKey,
      }) => {
        const state = get();
        if (state.processedIdempotencyKeys.includes(idempotencyKey)) {
          return { ok: false, error: "Duplicate transaction submission prevented." };
        }
        if (state.posCart.length === 0) {
          return { ok: false, error: "Billing cart is empty" };
        }

        // Validate live stock for all items before committing
        const sellables = getSellableItems(state.products);
        for (const cartItem of state.posCart) {
          const live = sellables.find((s) => s.key === cartItem.sellableKey);
          if (!live || live.status !== "ACTIVE") {
            return { ok: false, error: `${cartItem.name} is unavailable or inactive` };
          }
          if (cartItem.quantity > live.currentStock) {
            return {
              ok: false,
              error: `Insufficient stock for ${cartItem.name} (Requested: ${cartItem.quantity}, Available: ${live.currentStock})`,
            };
          }

          const discountError = validateProductDiscount(
            cartItem.discountType,
            cartItem.discountValue,
            cartItem.unitPrice * cartItem.quantity,
            state.settings.discountSettings.individualProduct
          );
          if (discountError) {
            return { ok: false, error: `${cartItem.name}: ${discountError}` };
          }
        }

        const preDiscountTotals = calculateCartTotals(
          state.posCart,
          "FLAT",
          0,
          state.posIsInterState,
          state.settings.discountSettings
        );
        const billDiscountError = validateBillDiscount(
          state.posBillDiscountType,
          state.posBillDiscountValue,
          preDiscountTotals.grossSubtotal - preDiscountTotals.itemDiscountsTotal,
          state.settings.discountSettings.overallBill
        );
        if (billDiscountError) {
          return { ok: false, error: billDiscountError };
        }

        const totals = calculateCartTotals(
          state.posCart,
          state.posBillDiscountType,
          state.posBillDiscountValue,
          state.posIsInterState,
          state.settings.discountSettings
        );

        const customer = state.customers.find((c) => c.id === state.posCustomerId);
        if (paymentMethod === "CREDIT") {
          if (!customer) {
            return { ok: false, error: "Select a registered customer for Credit Sale" };
          }
          if (!customer.creditEnabled) {
            return { ok: false, error: `Credit billing is not enabled for ${customer.name}` };
          }
          if (customer.outstandingBalance + totals.grandTotal > customer.creditLimit) {
            return {
              ok: false,
              error: `Credit limit exceeded for ${customer.name} (Limit: ₹${customer.creditLimit})`,
            };
          }
        }

        if (paymentMethod === "SPLIT") {
          const splitSum = round2((splitPayments || []).reduce((s, p) => s + p.amount, 0));
          if (Math.abs(splitSum - totals.grandTotal) > 0.5) {
            return {
              ok: false,
              error: `Split payment total (₹${splitSum}) must equal Grand Total (₹${totals.grandTotal})`,
            };
          }
        }

        if (paymentMethod === "CASH" && amountTendered !== undefined && amountTendered < totals.grandTotal) {
          return { ok: false, error: "Cash tendered cannot be less than Grand Total" };
        }

        const user = state.getCurrentUser();
        const invNum = `${state.settings.invoicePrefix}${state.settings.nextInvoiceNumber}`;
        const now = new Date().toISOString();

        const invoice: SaleInvoice = {
          id: generateId("INV"),
          invoiceNumber: invNum,
          createdAt: now,
          cashierId: user?.id || "USR-001",
          cashierName: user?.name || "Staff",
          customerId: customer?.id,
          customerName: customer?.name || "Walk-in Customer",
          customerMobile: customer?.mobile,
          customerGstin: customer?.gstin,
          isInterState: state.posIsInterState,
          items: totals.lines,
          grossSubtotal: totals.grossSubtotal,
          itemDiscountsTotal: totals.itemDiscountsTotal,
          billDiscountType: state.posBillDiscountType,
          billDiscountValue: state.posBillDiscountValue,
          billDiscountAmount: totals.billDiscountAmount,
          totalDiscount: totals.totalDiscount,
          taxableTotal: totals.taxableTotal,
          cgstTotal: totals.cgstTotal,
          sgstTotal: totals.sgstTotal,
          igstTotal: totals.igstTotal,
          gstTotal: totals.gstTotal,
          roundOff: totals.roundOff,
          grandTotal: totals.grandTotal,
          paymentMethod,
          paymentReference,
          splitPayments,
          amountTendered,
          changeGiven:
            paymentMethod === "CASH" && amountTendered !== undefined
              ? round2(Math.max(0, amountTendered - totals.grandTotal))
              : undefined,
          creditAmount: paymentMethod === "CREDIT" ? totals.grandTotal : 0,
          status: "COMPLETED",
          reprintCount: 0,
          idempotencyKey,
        };

        // Deduct stock atomically and log stock movements
        let nextProducts = state.products;
        const newMovements: StockMovement[] = [];
        for (const line of totals.lines) {
          const res = adjustProductItemStock(
            nextProducts,
            line.productId,
            line.variantId,
            -line.quantity
          );
          nextProducts = res.updated;
          newMovements.push({
            id: generateId("STK"),
            productId: line.productId,
            variantId: line.variantId,
            sellableKey: line.sellableKey,
            productName: line.variantLabel ? `${line.name} (${line.variantLabel})` : line.name,
            sku: line.sku,
            movementType: "SALE_OUT",
            previousStock: res.prevStock,
            addedQty: 0,
            reducedQty: line.quantity,
            currentStock: res.nextStock,
            reference: invNum,
            userId: user?.id || "SYSTEM",
            userName: user?.name || "System",
            createdAt: now,
          });
        }

        set((s) => ({
          products: nextProducts,
          stockMovements: [...newMovements, ...s.stockMovements],
          invoices: [invoice, ...s.invoices],
          customers:
            paymentMethod === "CREDIT" && customer
              ? s.customers.map((c) =>
                  c.id === customer.id
                    ? { ...c, outstandingBalance: round2(c.outstandingBalance + totals.grandTotal) }
                    : c
                )
              : s.customers,
          settings: {
            ...s.settings,
            nextInvoiceNumber: s.settings.nextInvoiceNumber + 1,
          },
          posCart: [],
          posCustomerId: null,
          posBillDiscountType: s.settings.discountSettings.overallBill.type,
          posBillDiscountValue: 0,
          posIsInterState: false,
          processedIdempotencyKeys: [...s.processedIdempotencyKeys, idempotencyKey].slice(-100),
        }));

        get().logAudit(
          "POS",
          "INVOICE_COMPLETED",
          invNum,
          `Completed sale ${invNum} via ${paymentMethod} for ₹${totals.grandTotal.toFixed(2)}`
        );

        return { ok: true, data: invoice };
      },

      cancelInvoice: (invoiceId, reason, authorizedBy) => {
        const state = get();
        const inv = state.invoices.find((i) => i.id === invoiceId);
        if (!inv) return { ok: false, error: "Invoice not found" };
        if (inv.status === "CANCELLED") {
          return { ok: false, error: "Invoice is already cancelled" };
        }
        if (inv.status === "RETURNED" || inv.status === "PARTIALLY_RETURNED") {
          return { ok: false, error: "Invoices with processed returns cannot be cancelled" };
        }

        const now = new Date().toISOString();
        const user = state.getCurrentUser();
        let nextProducts = state.products;
        const restoreMovements: StockMovement[] = [];

        for (const line of inv.items) {
          const res = adjustProductItemStock(
            nextProducts,
            line.productId,
            line.variantId,
            line.quantity
          );
          nextProducts = res.updated;
          restoreMovements.push({
            id: generateId("STK"),
            productId: line.productId,
            variantId: line.variantId,
            sellableKey: line.sellableKey,
            productName: line.variantLabel ? `${line.name} (${line.variantLabel})` : line.name,
            sku: line.sku,
            movementType: "SALE_CANCEL_IN",
            previousStock: res.prevStock,
            addedQty: line.quantity,
            reducedQty: 0,
            currentStock: res.nextStock,
            reference: inv.invoiceNumber,
            reason: `Cancelled invoice: ${reason}`,
            userId: user?.id || "SYSTEM",
            userName: user?.name || "System",
            createdAt: now,
          });
        }

        set((s) => ({
          products: nextProducts,
          stockMovements: [...restoreMovements, ...s.stockMovements],
          invoices: s.invoices.map((i) =>
            i.id === invoiceId
              ? {
                  ...i,
                  status: "CANCELLED",
                  cancelledReason: reason,
                  cancelledBy: authorizedBy,
                  cancelledAt: now,
                }
              : i
          ),
          customers:
            inv.creditAmount > 0 && inv.customerId
              ? s.customers.map((c) =>
                  c.id === inv.customerId
                    ? { ...c, outstandingBalance: Math.max(0, round2(c.outstandingBalance - inv.creditAmount)) }
                    : c
                )
              : s.customers,
        }));

        get().logAudit(
          "INVOICES",
          "INVOICE_CANCELLED",
          inv.invoiceNumber,
          `Cancelled ${inv.invoiceNumber} (Authorized by ${authorizedBy}). Reason: ${reason}`
        );
        return { ok: true };
      },

      incrementInvoiceReprint: (invoiceId) => {
        const inv = get().invoices.find((i) => i.id === invoiceId);
        if (!inv) return;
        set((s) => ({
          invoices: s.invoices.map((i) =>
            i.id === invoiceId ? { ...i, reprintCount: i.reprintCount + 1 } : i
          ),
        }));
        get().logAudit(
          "INVOICES",
          "INVOICE_REPRINTED",
          inv.invoiceNumber,
          `Reprinted duplicate copy #${inv.reprintCount + 1} of ${inv.invoiceNumber}`
        );
      },

      adjustStock: ({ sellableKey, adjustmentType, quantity, reason }) => {
        const state = get();
        const sellable = getSellableItems(state.products).find((s) => s.key === sellableKey);
        if (!sellable) return { ok: false, error: "Product not found" };
        if (quantity <= 0) return { ok: false, error: "Quantity must be positive" };

        if (adjustmentType !== "ADD" && quantity > sellable.currentStock) {
          return {
            ok: false,
            error: `Cannot deduct ${quantity}; only ${sellable.currentStock} sellable units in stock`,
          };
        }

        const deltaSellable = adjustmentType === "ADD" ? quantity : -quantity;
        const deltaDamaged = adjustmentType === "DAMAGED" ? quantity : 0;
        const deltaExpired = adjustmentType === "EXPIRED" ? quantity : 0;

        const res = adjustProductItemStock(
          state.products,
          sellable.productId,
          sellable.variantId,
          deltaSellable,
          deltaDamaged,
          deltaExpired
        );

        const movementTypeMap: Record<typeof adjustmentType, StockMovementType> = {
          ADD: "MANUAL_ADJUSTMENT",
          REDUCE: "MANUAL_ADJUSTMENT",
          DAMAGED: "DAMAGED_ENTRY",
          EXPIRED: "EXPIRED_ENTRY",
        };

        const user = state.getCurrentUser();
        const movement: StockMovement = {
          id: generateId("STK"),
          productId: sellable.productId,
          variantId: sellable.variantId,
          sellableKey,
          productName: sellable.variantLabel
            ? `${sellable.name} (${sellable.variantLabel})`
            : sellable.name,
          sku: sellable.sku,
          movementType: movementTypeMap[adjustmentType],
          previousStock: res.prevStock,
          addedQty: adjustmentType === "ADD" ? quantity : 0,
          reducedQty: adjustmentType === "ADD" ? 0 : quantity,
          currentStock: res.nextStock,
          reference: `ADJ-${Date.now().toString().slice(-6)}`,
          reason,
          userId: user?.id || "SYSTEM",
          userName: user?.name || "System",
          createdAt: new Date().toISOString(),
        };

        set((s) => ({
          products: res.updated,
          stockMovements: [movement, ...s.stockMovements],
        }));

        get().logAudit(
          "INVENTORY",
          `STOCK_${adjustmentType}`,
          sellable.sku,
          `${adjustmentType} ${quantity} ${sellable.unit} of ${sellable.name}. Reason: ${reason}`
        );
        return { ok: true };
      },

      saveSupplier: (data) => {
        const dup = get().suppliers.find(
          (s) => s.name.toLowerCase() === data.name.trim().toLowerCase() && s.id !== data.id
        );
        if (dup) return { ok: false, error: "Supplier with this name already exists" };

        if (data.id) {
          let updated: Supplier | undefined;
          set((s) => ({
            suppliers: s.suppliers.map((sup) => {
              if (sup.id !== data.id) return sup;
              updated = { ...sup, ...data };
              return updated;
            }),
          }));
          get().logAudit("SUPPLIERS", "SUPPLIER_UPDATED", data.id, `Updated supplier ${data.name}`);
          return { ok: true, data: updated };
        }

        const sup: Supplier = {
          ...data,
          id: generateId("SUP"),
          outstandingBalance: data.openingBalance || 0,
          createdAt: new Date().toISOString(),
        };
        set((s) => ({ suppliers: [sup, ...s.suppliers] }));
        get().logAudit("SUPPLIERS", "SUPPLIER_CREATED", sup.id, `Registered supplier ${sup.name}`);
        return { ok: true, data: sup };
      },

      toggleSupplierStatus: (supplierId) => {
        const sup = get().suppliers.find((s) => s.id === supplierId);
        if (!sup) return { ok: false, error: "Supplier not found" };
        const nextStatus: EntityStatus = sup.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
        set((s) => ({
          suppliers: s.suppliers.map((item) =>
            item.id === supplierId ? { ...item, status: nextStatus } : item
          ),
        }));
        get().logAudit("SUPPLIERS", "SUPPLIER_STATUS", supplierId, `${sup.name} set to ${nextStatus}`);
        return { ok: true };
      },

      recordSupplierPayment: ({
        supplierId,
        purchaseId,
        amount,
        paymentMethod,
        referenceNumber,
        notes,
      }) => {
        const state = get();
        const sup = state.suppliers.find((s) => s.id === supplierId);
        if (!sup) return { ok: false, error: "Supplier not found" };
        if (amount <= 0) return { ok: false, error: "Payment amount must be greater than 0" };
        if (amount > sup.outstandingBalance) {
          return {
            ok: false,
            error: `Payment exceeds supplier outstanding balance (₹${sup.outstandingBalance.toFixed(2)})`,
          };
        }

        const po = purchaseId ? state.purchases.find((p) => p.id === purchaseId) : undefined;
        const user = state.getCurrentUser();
        const payment: SupplierPayment = {
          id: generateId("SPAY"),
          supplierId,
          supplierName: sup.name,
          purchaseId,
          purchaseNumber: po?.purchaseNumber,
          amount: round2(amount),
          paymentMethod,
          referenceNumber,
          notes,
          paidAt: new Date().toISOString(),
          recordedBy: user?.name || "Staff",
        };

        set((s) => ({
          supplierPayments: [payment, ...s.supplierPayments],
          suppliers: s.suppliers.map((item) =>
            item.id === supplierId
              ? { ...item, outstandingBalance: Math.max(0, round2(item.outstandingBalance - amount)) }
              : item
          ),
          purchases: purchaseId
            ? s.purchases.map((p) => {
                if (p.id !== purchaseId) return p;
                const nextPaid = round2(p.paidAmount + amount);
                return {
                  ...p,
                  paidAmount: nextPaid,
                  paymentStatus:
                    nextPaid >= p.grandTotal ? "PAID" : nextPaid > 0 ? "PARTIAL" : "PENDING",
                };
              })
            : s.purchases,
        }));

        get().logAudit(
          "SUPPLIERS",
          "SUPPLIER_PAYMENT",
          payment.id,
          `Paid ₹${amount.toFixed(2)} to ${sup.name} via ${paymentMethod}`
        );
        return { ok: true };
      },

      savePurchase: ({
        id,
        supplierId,
        supplierInvoiceNumber,
        purchaseDate,
        status,
        paidAmount,
        notes,
        idempotencyKey,
        items,
      }) => {
        const state = get();
        if (state.processedIdempotencyKeys.includes(idempotencyKey)) {
          return { ok: false, error: "Duplicate purchase submission prevented" };
        }
        const supplier = state.suppliers.find((s) => s.id === supplierId);
        if (!supplier || supplier.status !== "ACTIVE") {
          return { ok: false, error: "Select an active supplier" };
        }
        if (items.length === 0) {
          return { ok: false, error: "Add at least one product to the purchase entry" };
        }

        const normalizedSupplierInvoiceNumber = supplierInvoiceNumber.trim().toLowerCase();
        const isGeneratedSupplierInvoiceNumber =
          /^sin\/\d{2}-\d{2}\/\d+$/i.test(supplierInvoiceNumber.trim());
        const dupInvoice = state.purchases.find(
          (p) =>
            p.supplierInvoiceNumber.trim().toLowerCase() === normalizedSupplierInvoiceNumber &&
            p.id !== id &&
            (isGeneratedSupplierInvoiceNumber || p.supplierId === supplierId)
        );
        if (dupInvoice) {
          return {
            ok: false,
            error: `Supplier invoice "${supplierInvoiceNumber}" is already recorded for ${supplier.name}`,
          };
        }

        const sellables = getSellableItems(state.products);
        let subtotal = 0;
        let discountTotal = 0;
        let gstTotal = 0;

        const computedItems = items.map((item) => {
          const sellable = sellables.find((s) => s.key === item.sellableKey);
          const lineGross = round2(item.quantity * item.purchasePrice);
          const disc = round2(Math.min(lineGross, Math.max(0, item.discountAmount)));
          const taxableAmount = round2(lineGross - disc);
          const gstAmount = round2((taxableAmount * item.gstRate) / 100);
          const lineTotal = round2(taxableAmount + gstAmount);

          subtotal += lineGross;
          discountTotal += disc;
          gstTotal += gstAmount;

          return {
            sellableKey: item.sellableKey,
            productId: sellable?.productId || item.sellableKey,
            variantId: sellable?.variantId,
            name: sellable
              ? sellable.variantLabel
                ? `${sellable.name} (${sellable.variantLabel})`
                : sellable.name
              : "Unknown Product",
            sku: sellable?.sku || "",
            barcode: sellable?.barcode || "",
            quantity: item.quantity,
            purchasePrice: item.purchasePrice,
            gstRate: item.gstRate,
            discountAmount: disc,
            taxableAmount,
            gstAmount,
            lineTotal,
          };
        });

        const grandTotal = round2(subtotal - discountTotal + gstTotal);
        const clampedPaid = round2(Math.min(grandTotal, Math.max(0, paidAmount)));
        const paymentStatus =
          clampedPaid >= grandTotal ? "PAID" : clampedPaid > 0 ? "PARTIAL" : "PENDING";

        const user = state.getCurrentUser();
        const now = new Date().toISOString();
        const existingDraft = id ? state.purchases.find((p) => p.id === id) : undefined;
        const purchaseNumber = existingDraft?.purchaseNumber || `PUR-2026-${2001 + state.purchases.length}`;

        const po: PurchaseOrder = {
          id: existingDraft?.id || generateId("PO"),
          purchaseNumber,
          supplierId,
          supplierName: supplier.name,
          supplierInvoiceNumber: supplierInvoiceNumber.trim(),
          purchaseDate,
          items: computedItems,
          subtotal: round2(subtotal),
          discountTotal: round2(discountTotal),
          gstTotal: round2(gstTotal),
          grandTotal,
          paidAmount: clampedPaid,
          paymentStatus,
          status,
          notes,
          createdBy: user?.name || "Staff",
          createdAt: existingDraft?.createdAt || now,
          idempotencyKey,
        };

        let nextProducts = state.products;
        const newMovements: StockMovement[] = [];
        let nextSuppliers = state.suppliers;
        let nextSupplierPayments = state.supplierPayments;

        if (status === "RECEIVED" && existingDraft?.status !== "RECEIVED") {
          for (const line of computedItems) {
            const res = adjustProductItemStock(
              nextProducts,
              line.productId,
              line.variantId,
              line.quantity
            );
            nextProducts = res.updated;
            newMovements.push({
              id: generateId("STK"),
              productId: line.productId,
              variantId: line.variantId,
              sellableKey: line.sellableKey,
              productName: line.name,
              sku: line.sku,
              movementType: "PURCHASE_IN",
              previousStock: res.prevStock,
              addedQty: line.quantity,
              reducedQty: 0,
              currentStock: res.nextStock,
              reference: purchaseNumber,
              reason: `Purchase receipt from ${supplier.name}`,
              userId: user?.id || "SYSTEM",
              userName: user?.name || "System",
              createdAt: now,
            });
          }

          const balanceAdded = round2(grandTotal - clampedPaid);
          if (balanceAdded > 0) {
            nextSuppliers = state.suppliers.map((s) =>
              s.id === supplierId
                ? { ...s, outstandingBalance: round2(s.outstandingBalance + balanceAdded) }
                : s
            );
          }

          if (clampedPaid > 0) {
            nextSupplierPayments = [
              {
                id: generateId("SPAY"),
                supplierId,
                supplierName: supplier.name,
                purchaseId: po.id,
                purchaseNumber,
                amount: clampedPaid,
                paymentMethod: "CASH",
                notes: "Paid at purchase receipt",
                paidAt: now,
                recordedBy: user?.name || "Staff",
              },
              ...state.supplierPayments,
            ];
          }
        }

        set((s) => ({
          products: nextProducts,
          stockMovements: [...newMovements, ...s.stockMovements],
          suppliers: nextSuppliers,
          supplierPayments: nextSupplierPayments,
          purchases: existingDraft
            ? s.purchases.map((p) => (p.id === existingDraft.id ? po : p))
            : [po, ...s.purchases],
          processedIdempotencyKeys: [...s.processedIdempotencyKeys, idempotencyKey].slice(-100),
        }));

        get().logAudit(
          "PURCHASES",
          status === "RECEIVED" ? "PURCHASE_RECEIVED" : "PURCHASE_DRAFT_SAVED",
          purchaseNumber,
          `${status === "RECEIVED" ? "Received" : "Saved draft"} purchase ${purchaseNumber} from ${supplier.name} (₹${grandTotal.toFixed(2)})`
        );

        return { ok: true, data: po };
      },

      saveCustomer: (data) => {
        const dup = get().customers.find(
          (c) =>
            normalizeCustomerPhone(c.mobile) === normalizeCustomerPhone(data.mobile) &&
            c.id !== data.id
        );
        if (dup) return { ok: false, error: "A customer with this mobile number already exists" };
        const normalizedData = {
          ...data,
          customerType: getCustomerType(data),
        };

        if (data.id) {
          let updated: Customer | undefined;
          set((s) => ({
            customers: s.customers.map((c) => {
              if (c.id !== data.id) return c;
              updated = { ...c, ...normalizedData };
              return updated;
            }),
          }));
          get().logAudit("CUSTOMERS", "CUSTOMER_UPDATED", data.id, `Updated customer ${data.name}`);
          return { ok: true, data: updated };
        }

        const cust: Customer = {
          ...normalizedData,
          id: generateId("CUS"),
          outstandingBalance: 0,
          createdAt: new Date().toISOString(),
        };
        set((s) => ({ customers: [cust, ...s.customers] }));
        get().logAudit("CUSTOMERS", "CUSTOMER_CREATED", cust.id, `Added customer ${cust.name}`);
        return { ok: true, data: cust };
      },

      createQuickCustomer: (data) => {
        const normalizedName = data.name.replace(/\s+/g, " ").trim();
        const parsed = quickCustomerSchema.safeParse({
          name: normalizedName,
          mobile: data.mobile,
        });
        if (!parsed.success) {
          return { ok: false, error: parsed.error.issues[0]?.message || "Invalid customer details" };
        }

        return get().saveCustomer({
          ...data,
          name: parsed.data.name,
          mobile: parsed.data.mobile,
        });
      },

      toggleCustomerStatus: (customerId) => {
        const target = get().customers.find((c) => c.id === customerId);
        if (!target) return { ok: false, error: "Customer not found" };
        const nextStatus: EntityStatus = target.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
        set((s) => ({
          customers: s.customers.map((c) =>
            c.id === customerId ? { ...c, status: nextStatus } : c
          ),
        }));
        return { ok: true };
      },

      recordCustomerPayment: ({
        customerId,
        amount,
        paymentMethod,
        referenceNumber,
        notes,
      }) => {
        const state = get();
        const cust = state.customers.find((c) => c.id === customerId);
        if (!cust) return { ok: false, error: "Customer not found" };
        if (amount <= 0) return { ok: false, error: "Amount must be greater than 0" };
        if (amount > cust.outstandingBalance) {
          return { ok: false, error: "Amount exceeds customer outstanding balance" };
        }

        const user = state.getCurrentUser();
        const payment: CustomerCreditPayment = {
          id: generateId("CPAY"),
          customerId,
          customerName: cust.name,
          amount: round2(amount),
          paymentMethod,
          referenceNumber,
          notes,
          receivedAt: new Date().toISOString(),
          recordedBy: user?.name || "Staff",
        };

        set((s) => ({
          customerPayments: [payment, ...s.customerPayments],
          customers: s.customers.map((c) =>
            c.id === customerId
              ? { ...c, outstandingBalance: Math.max(0, round2(c.outstandingBalance - amount)) }
              : c
          ),
        }));

        get().logAudit(
          "CUSTOMERS",
          "CREDIT_PAYMENT_RECEIVED",
          payment.id,
          `Received ₹${amount.toFixed(2)} from ${cust.name} via ${paymentMethod}`
        );
        return { ok: true };
      },

      processSalesReturn: ({
        invoiceId,
        items,
        refundMethod,
        reason,
        authorizedBy,
        idempotencyKey,
      }) => {
        const state = get();
        if (state.processedIdempotencyKeys.includes(idempotencyKey)) {
          return { ok: false, error: "Duplicate return submission prevented" };
        }
        const invoice = state.invoices.find((i) => i.id === invoiceId);
        if (!invoice) return { ok: false, error: "Original invoice not found" };
        if (invoice.status === "CANCELLED") {
          return { ok: false, error: "Cannot process return on a cancelled invoice" };
        }

        const activeReturnLines = items.filter((i) => i.quantity > 0);
        if (activeReturnLines.length === 0) {
          return { ok: false, error: "Select at least one item with quantity > 0 to return" };
        }

        // Validate against original eligible quantities
        const returnItemsComputed: ReturnLineItem[] = [];
        for (const reqItem of activeReturnLines) {
          const origLine = invoice.items.find((l) => l.sellableKey === reqItem.sellableKey);
          if (!origLine) {
            return { ok: false, error: "Returned product not found on original invoice" };
          }
          const eligible = origLine.quantity - origLine.returnedQty;
          if (reqItem.quantity > eligible) {
            return {
              ok: false,
              error: `Return quantity (${reqItem.quantity}) exceeds eligible quantity (${eligible}) for ${origLine.name}`,
            };
          }
          const perUnitEffective = round2(origLine.lineTotal / origLine.quantity);
          const refundAmount = round2(perUnitEffective * reqItem.quantity);

          returnItemsComputed.push({
            sellableKey: origLine.sellableKey,
            productId: origLine.productId,
            variantId: origLine.variantId,
            name: origLine.variantLabel ? `${origLine.name} (${origLine.variantLabel})` : origLine.name,
            sku: origLine.sku,
            quantity: reqItem.quantity,
            unitPrice: origLine.unitPrice,
            gstRate: origLine.gstRate,
            refundAmount,
            condition: reqItem.condition,
          });
        }

        const totalRefundAmount = round2(
          returnItemsComputed.reduce((sum, i) => sum + i.refundAmount, 0)
        );
        const user = state.getCurrentUser();
        const now = new Date().toISOString();
        const returnNumber = `SRN-2026-${3001 + state.returns.length}`;

        const salesReturn: SalesReturn = {
          id: generateId("RET"),
          returnNumber,
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          customerName: invoice.customerName,
          items: returnItemsComputed,
          totalRefundAmount,
          refundMethod,
          refund: {
            id: generateId("RRF"),
            refundMethod,
            amount: totalRefundAmount,
            refundedBy: user?.name || "Staff",
            refundedAt: now,
          },
          status: "REFUNDED",
          reason,
          authorizedBy,
          processedBy: user?.name || "Staff",
          createdAt: now,
          idempotencyKey,
        };

        // SRS Rule: Sellable returned goods go to currentStock; Damaged go ONLY to damagedStock!
        let nextProducts = state.products;
        const movements: StockMovement[] = [];

        for (const retLine of returnItemsComputed) {
          if (retLine.condition === "SELLABLE") {
            const res = adjustProductItemStock(
              nextProducts,
              retLine.productId,
              retLine.variantId,
              retLine.quantity,
              0
            );
            nextProducts = res.updated;
            movements.push({
              id: generateId("STK"),
              productId: retLine.productId,
              variantId: retLine.variantId,
              sellableKey: retLine.sellableKey,
              productName: retLine.name,
              sku: retLine.sku,
              movementType: "SALES_RETURN_IN",
              previousStock: res.prevStock,
              addedQty: retLine.quantity,
              reducedQty: 0,
              currentStock: res.nextStock,
              reference: returnNumber,
              reason: `Sellable return from ${invoice.invoiceNumber}: ${reason}`,
              userId: user?.id || "SYSTEM",
              userName: user?.name || "System",
              createdAt: now,
            });
          } else {
            const res = adjustProductItemStock(
              nextProducts,
              retLine.productId,
              retLine.variantId,
              0,
              retLine.quantity
            );
            nextProducts = res.updated;
            movements.push({
              id: generateId("STK"),
              productId: retLine.productId,
              variantId: retLine.variantId,
              sellableKey: retLine.sellableKey,
              productName: retLine.name,
              sku: retLine.sku,
              movementType: "DAMAGED_ENTRY",
              previousStock: res.prevStock,
              addedQty: 0,
              reducedQty: 0,
              currentStock: res.nextStock, // Sellable stock unchanged!
              reference: returnNumber,
              reason: `Damaged return (+${retLine.quantity} to damaged stock, excluded from sellable stock): ${reason}`,
              userId: user?.id || "SYSTEM",
              userName: user?.name || "System",
              createdAt: now,
            });
          }
        }

        // Update invoice returned quantities & status
        const updatedInvoiceItems = invoice.items.map((orig) => {
          const matched = returnItemsComputed.find((r) => r.sellableKey === orig.sellableKey);
          return matched ? { ...orig, returnedQty: orig.returnedQty + matched.quantity } : orig;
        });
        const allReturned = updatedInvoiceItems.every((l) => l.returnedQty >= l.quantity);

        set((s) => ({
          products: nextProducts,
          stockMovements: [...movements, ...s.stockMovements],
          returns: [salesReturn, ...s.returns],
          invoices: s.invoices.map((inv) =>
            inv.id === invoice.id
              ? {
                  ...inv,
                  items: updatedInvoiceItems,
                  status: allReturned ? "RETURNED" : "PARTIALLY_RETURNED",
                }
              : inv
          ),
          processedIdempotencyKeys: [...s.processedIdempotencyKeys, idempotencyKey].slice(-100),
        }));

        get().logAudit(
          "RETURNS",
          "SALES_RETURN_PROCESSED",
          returnNumber,
          `Processed return ${returnNumber} for ${invoice.invoiceNumber} (₹${totalRefundAmount.toFixed(2)}, Authorized by: ${authorizedBy})`
        );

        return { ok: true, data: salesReturn };
      },

      saveExpense: (data) => {
        const user = get().getCurrentUser();
        if (data.id) {
          let updated: Expense | undefined;
          set((s) => ({
            expenses: s.expenses.map((e) => {
              if (e.id !== data.id) return e;
              updated = { ...e, ...data };
              return updated;
            }),
          }));
          get().logAudit("EXPENSES", "EXPENSE_UPDATED", data.id, `Updated expense ${data.description} (₹${data.amount})`);
          return { ok: true, data: updated };
        }

        const exp: Expense = {
          ...data,
          id: generateId("EXP"),
          recordedBy: user?.name || "Staff",
          createdAt: new Date().toISOString(),
        };
        set((s) => ({ expenses: [exp, ...s.expenses] }));
        get().logAudit("EXPENSES", "EXPENSE_RECORDED", exp.id, `Recorded ${exp.category} expense: ₹${exp.amount}`);
        return { ok: true, data: exp };
      },

      deleteExpense: (expenseId) => {
        const exp = get().expenses.find((e) => e.id === expenseId);
        if (!exp) return { ok: false, error: "Expense not found" };
        set((s) => ({ expenses: s.expenses.filter((e) => e.id !== expenseId) }));
        get().logAudit("EXPENSES", "EXPENSE_DELETED", expenseId, `Deleted expense ${exp.description}`);
        return { ok: true };
      },

      updateSettings: (partial) => {
        set((s) => ({
          settings: {
            ...s.settings,
            ...partial,
            printerConfig: partial.printerConfig
              ? { ...s.settings.printerConfig, ...partial.printerConfig }
              : s.settings.printerConfig,
          },
        }));
        get().logAudit("SETTINGS", "SETTINGS_UPDATED", "STORE_SETTINGS", "Updated store & system configuration");
        return { ok: true };
      },

      exportBackupSnapshot: () => {
        const s = get();
        const now = new Date().toISOString();
        set((prev) => ({ settings: { ...prev.settings, lastBackupAt: now } }));
        get().logAudit("SETTINGS", "BACKUP_EXPORTED", "SNAPSHOT", "Exported full store data backup JSON");
        return JSON.stringify(
          {
            exportedAt: now,
            version: "1.0",
            data: {
              users: s.users,
              roles: s.roles,
              categories: s.categories,
              brands: s.brands,
              products: s.products,
              suppliers: s.suppliers,
              supplierPayments: s.supplierPayments,
              customers: s.customers,
              customerPayments: s.customerPayments,
              invoices: s.invoices,
              heldBills: s.heldBills,
              purchases: s.purchases,
              stockMovements: s.stockMovements,
              returns: s.returns,
              expenses: s.expenses,
              printJobs: s.printJobs,
              auditLogs: s.auditLogs,
              settings: { ...s.settings, lastBackupAt: now },
            },
          },
          null,
          2
        );
      },

      restoreBackupSnapshot: (jsonStr) => {
        try {
          const parsed = JSON.parse(jsonStr);
          const d = parsed?.data;
          if (!d || !Array.isArray(d.products) || !Array.isArray(d.invoices) || !d.settings) {
            return { ok: false, error: "Invalid backup snapshot format" };
          }
          set({
            users: d.users || INITIAL_USERS,
            roles: d.roles || INITIAL_ROLES,
            categories: d.categories || [],
            brands: d.brands || [],
            products: d.products || [],
            suppliers: d.suppliers || [],
            supplierPayments: d.supplierPayments || [],
            customers: d.customers || [],
            customerPayments: d.customerPayments || [],
            invoices: d.invoices || [],
            heldBills: d.heldBills || [],
            purchases: d.purchases || [],
            stockMovements: d.stockMovements || [],
            returns: d.returns || [],
            expenses: d.expenses || [],
            printJobs: d.printJobs || [],
            auditLogs: d.auditLogs || [],
            settings: {
              ...INITIAL_SETTINGS,
              ...d.settings,
              discountSettings: {
                individualProduct: {
                  ...DEFAULT_DISCOUNT_SETTINGS.individualProduct,
                  ...d.settings.discountSettings?.individualProduct,
                },
                overallBill: {
                  ...DEFAULT_DISCOUNT_SETTINGS.overallBill,
                  ...d.settings.discountSettings?.overallBill,
                },
              },
            },
          });
          get().logAudit("SETTINGS", "BACKUP_RESTORED", "SNAPSHOT", "Restored store data from backup snapshot");
          return { ok: true };
        } catch {
          return { ok: false, error: "Failed to parse backup JSON file" };
        }
      },

      resetDemoData: () => {
        set({
          currentUserId: "USR-001",
          users: INITIAL_USERS,
          roles: INITIAL_ROLES,
          categories: INITIAL_CATEGORIES,
          brands: INITIAL_BRANDS,
          products: INITIAL_PRODUCTS,
          suppliers: INITIAL_SUPPLIERS,
          supplierPayments: INITIAL_SUPPLIER_PAYMENTS,
          customers: INITIAL_CUSTOMERS,
          customerPayments: INITIAL_CUSTOMER_PAYMENTS,
          invoices: INITIAL_INVOICES,
          heldBills: [],
          purchases: INITIAL_PURCHASES,
          stockMovements: INITIAL_STOCK_MOVEMENTS,
          returns: INITIAL_RETURNS,
          expenses: INITIAL_EXPENSES,
          printJobs: INITIAL_BARCODE_PRINT_JOBS,
          auditLogs: INITIAL_AUDIT_LOGS,
          settings: INITIAL_SETTINGS,
          posCart: [],
          posCustomerId: null,
          posBillDiscountType: INITIAL_SETTINGS.discountSettings.overallBill.type,
          posBillDiscountValue: 0,
          posIsInterState: false,
          processedIdempotencyKeys: [],
        });
      },
    }),
    {
      name: "durozen-pos-storage-v1",
      partialize: (state) => ({
        currentUserId: state.currentUserId,
        sessionStartedAt: state.sessionStartedAt,
        darkMode: state.darkMode,
        users: state.users,
        roles: state.roles,
        categories: state.categories,
        brands: state.brands,
        products: state.products,
        suppliers: state.suppliers,
        supplierPayments: state.supplierPayments,
        customers: state.customers,
        customerPayments: state.customerPayments,
        invoices: state.invoices,
        heldBills: state.heldBills,
        purchases: state.purchases,
        stockMovements: state.stockMovements,
        returns: state.returns,
        expenses: state.expenses,
        printJobs: state.printJobs,
        auditLogs: state.auditLogs,
        settings: state.settings,
        posCart: state.posCart,
        posCustomerId: state.posCustomerId,
        posBillDiscountType: state.posBillDiscountType,
        posBillDiscountValue: state.posBillDiscountValue,
        posIsInterState: state.posIsInterState,
      }),
      merge: (persistedState, currentState) => {
        const persisted = (persistedState ?? {}) as Partial<PosState>;
        const persistedSettings = persisted.settings ?? currentState.settings;
        return {
          ...currentState,
          ...persisted,
          settings: {
            ...currentState.settings,
            ...persistedSettings,
            discountSettings: {
              individualProduct: {
                ...DEFAULT_DISCOUNT_SETTINGS.individualProduct,
                ...persistedSettings.discountSettings?.individualProduct,
              },
              overallBill: {
                ...DEFAULT_DISCOUNT_SETTINGS.overallBill,
                ...persistedSettings.discountSettings?.overallBill,
              },
            },
          },
        };
      },
    }
  )
);
