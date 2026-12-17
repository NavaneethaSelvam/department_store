"use client";

import * as React from "react";
import { Toaster, toast } from "sonner";
import { usePosStore } from "@/store/usePosStore";
import { apiRegistry } from "@/services/api/endpoints";
import { DATA_MODE } from "@/services/api/client";
import { formatDateInputValue } from "@/utils/date";
import type { RoleDefinition, RoleId, User } from "@/types";

export async function hydrateStoreFromApi(user: User & { role?: { id: RoleId; name: string; permissions: string[] } }) {
  if (DATA_MODE === "mock") return;
  const perms = new Set<string>(user.role?.permissions ?? []);
  const can = (p: string) => perms.has(p);

  const safe = <T,>(promise: Promise<T>): Promise<T | null> =>
    promise.catch(() => null);

  const [
    categories,
    brands,
    productsRes,
    suppliers,
    supplierPayments,
    purchasesRes,
    movementsRes,
    printJobs,
    customersRes,
    invoicesRes,
    users,
    roles,
    settings,
  ] = await Promise.all([
    can("products.view") ? safe(apiRegistry.categories.list()) : Promise.resolve(null),
    can("products.view") ? safe(apiRegistry.brands.list()) : Promise.resolve(null),
    can("products.view") ? safe(apiRegistry.products.list({ limit: 500 })) : Promise.resolve(null),
    can("suppliers.view") ? safe(apiRegistry.suppliers.list()) : Promise.resolve(null),
    can("suppliers.view") ? safe(apiRegistry.suppliers.listAllPayments()) : Promise.resolve(null),
    can("purchases.view") ? safe(apiRegistry.purchases.list({ limit: 200 })) : Promise.resolve(null),
    can("inventory.view") ? safe(apiRegistry.inventory.movements({ limit: 200 })) : Promise.resolve(null),
    can("barcode.print") ? safe(apiRegistry.barcodes.listPrintJobs()) : Promise.resolve(null),
    can("customers.view") ? safe(apiRegistry.customers.list({ limit: 200 })) : Promise.resolve(null),
    can("invoices.view") ? safe(apiRegistry.sales.list({ limit: 100 })) : Promise.resolve(null),
    can("users.manage") ? safe(apiRegistry.users.list()) : Promise.resolve(null),
    can("users.manage") ? safe(apiRegistry.users.roles()) : Promise.resolve(null),
    safe(apiRegistry.settings.get()),
  ]);

  usePosStore.setState((state) => {
    const patch: Record<string, unknown> = {};
    if (categories) {
      patch.categories = categories.map((c: any) => ({
        id: c.id,
        name: c.name,
        description: c.description ?? undefined,
        status: c.status,
        subcategories: (c.subcategories ?? []).map((sc: any) => ({
          id: sc.id,
          name: sc.name,
          categoryId: sc.categoryId ?? c.id,
          status: sc.status ?? "ACTIVE",
        })),
        createdAt: c.createdAt ?? c.created_at ?? new Date().toISOString(),
      }));
    }
    if (brands) {
      patch.brands = brands.map((b: any) => ({
        id: b.id,
        name: b.name,
        description: b.description ?? undefined,
        status: b.status,
        createdAt: b.createdAt ?? b.created_at ?? new Date().toISOString(),
      }));
    }
    if (productsRes?.items) {
      patch.products = productsRes.items.map((p: any) => {
        const expiryDate = p.expiryDate || p.expiry_date || undefined;
        const expiryDateInput = formatDateInputValue(expiryDate);
        return {
          id: p.id,
          name: p.name,
          categoryId: p.categoryId ?? p.category_id,
          subcategoryId: p.subcategoryId ?? p.subcategory_id ?? undefined,
          brandId: p.brandId ?? p.brand_id,
          hsnCode: p.hsnCode ?? p.hsn_code,
          sku: p.sku,
          barcode: p.barcode,
          barcodeType: p.barcodeType ?? p.barcode_type ?? "CODE128",
          purchasePrice: Number(p.purchasePrice ?? p.purchase_price ?? 0),
          sellingPrice: Number(p.sellingPrice ?? p.selling_price ?? 0),
          mrp: Number(p.mrp ?? 0),
          gstRate: Number(p.gstRate ?? p.gst_rate ?? 0),
          unit: p.unit ?? "PCS",
          weightUnit: p.weightUnit ?? p.weight_unit ?? p.unit ?? "g",
          individualWeight: p.individualWeight == null && p.individual_weight == null
            ? undefined
            : Number(p.individualWeight ?? p.individual_weight),
          openingStock: 0,
          currentStock: Number(p.currentStock ?? p.current_stock ?? 0),
          damagedStock: Number(p.damagedStock ?? p.damaged_stock ?? 0),
          expiredStock: Number(p.expiredStock ?? p.expired_stock ?? 0),
          minStock: Number(p.minStock ?? p.min_stock ?? 0),
          imageUrl: p.imageUrl ?? p.image_url ?? undefined,
          status: p.status ?? "ACTIVE",
          expiryTracking: Boolean(p.expiryTracking ?? p.expiry_tracking),
          expiryDate: expiryDateInput,
          hasVariants: Boolean(p.hasVariants ?? p.has_variants),
          variants: (p.variants ?? []).map((v: any) => ({
            id: v.id,
            productId: v.productId ?? p.id,
            sku: v.sku,
            barcode: v.barcode,
            barcodeType: v.barcodeType ?? v.barcode_type ?? "CODE128",
            size: v.size ?? undefined,
            weight: v.weight ?? undefined,
            individualWeight: v.individualWeight ?? v.individual_weight ?? undefined,
            unit: p.unit ?? v.unit ?? "PCS",
            weightUnit: v.weightUnit ?? v.weight_unit ?? v.unit ?? p.unit ?? "PCS",
            gstRate: v.gstRate ?? v.gst_rate ?? undefined,
            packQuantity: v.packQuantity ?? v.pack_quantity ?? undefined,
            color: v.color ?? undefined,
            packagingQty: v.packagingQty ?? v.packaging_qty ?? undefined,
            purchasePrice: Number(v.purchasePrice ?? v.purchase_price ?? 0),
            sellingPrice: Number(v.sellingPrice ?? v.selling_price ?? 0),
            mrp: Number(v.mrp ?? 0),
            currentStock: Number(v.currentStock ?? v.current_stock ?? 0),
            damagedStock: Number(v.damagedStock ?? v.damaged_stock ?? 0),
            expiredStock: Number(v.expiredStock ?? v.expired_stock ?? 0),
            minStock: Number(v.minStock ?? v.min_stock ?? 0),
            status: v.status ?? "ACTIVE",
          })),
          createdAt: p.createdAt ?? p.created_at ?? new Date().toISOString(),
          updatedAt: p.updatedAt ?? p.updated_at ?? new Date().toISOString(),
        };
      });
    }
    if (suppliers) {
      patch.suppliers = suppliers.map((s: any) => ({
        id: s.id,
        name: s.name,
        contactPerson: s.contactPerson ?? s.contact_person ?? "",
        mobile: s.mobile,
        email: s.email ?? undefined,
        address: s.address ?? "",
        gstin: s.gstin ?? undefined,
        openingBalance: Number(s.openingBalance ?? s.opening_balance ?? 0),
        outstandingBalance: Number(s.outstandingBalance ?? s.outstanding_balance ?? 0),
        status: s.status ?? "ACTIVE",
        createdAt: s.createdAt ?? s.created_at ?? new Date().toISOString(),
      }));
    }
    if (supplierPayments) {
      patch.supplierPayments = supplierPayments;
    }
    if (purchasesRes?.items) {
      patch.purchases = purchasesRes.items;
    }
    if (movementsRes) {
      const movItems = Array.isArray(movementsRes) ? movementsRes : (movementsRes.items ?? []);
      patch.stockMovements = movItems;
    }
    if (printJobs) {
      patch.printJobs = printJobs;
    }
    if (customersRes?.items) {
      patch.customers = customersRes.items;
    }
    if (invoicesRes?.items) {
      patch.invoices = invoicesRes.items;
    }
    if (users) {
      patch.users = users;
    }
    if (roles && roles.length > 0) {
      const roleMap = { ...state.roles };
      for (const r of roles) {
        roleMap[r.id] = {
          id: r.id,
          name: r.name,
          description: r.description,
          permissions: r.permissions as RoleDefinition["permissions"],
        };
      }
      patch.roles = roleMap;
    }
    if (settings) {
      patch.settings = { ...state.settings, ...settings };
    }
    return patch as any;
  });
}

const EMPTY_API_LISTS = {
  users: [],
  categories: [],
  brands: [],
  products: [],
  suppliers: [],
  supplierPayments: [],
  customers: [],
  customerPayments: [],
  invoices: [],
  heldBills: [],
  purchases: [],
  stockMovements: [],
  returns: [],
  expenses: [],
  printJobs: [],
  auditLogs: [],
};

export function AppProviders({ children }: { children: React.ReactNode }) {
  const darkMode = usePosStore((s) => s.darkMode);
  const currentUserId = usePosStore((s) => s.currentUserId);

  React.useEffect(() => {
    const handleAuthExpired = () => {
      if (DATA_MODE === "api") usePosStore.setState(EMPTY_API_LISTS as any);
      usePosStore.getState().clearAuthenticatedUser();
      if (window.location.pathname !== "/login") window.location.replace("/login");
    };
    const handleLoadError = (ev: Event) => {
      const detail = (ev as CustomEvent).detail;
      if (detail?.message) toast.error(String(detail.message));
    };
    window.addEventListener("pos:auth-expired", handleAuthExpired);
    window.addEventListener("pos:api-load-error", handleLoadError);
    return () => {
      window.removeEventListener("pos:auth-expired", handleAuthExpired);
      window.removeEventListener("pos:api-load-error", handleLoadError);
    };
  }, []);

  React.useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [darkMode]);

  React.useEffect(() => {
    let cancelled = false;
    const token = sessionStorage.getItem("pos_access_token");
    if (!token) {
      if (DATA_MODE === "api") {
        usePosStore.setState(EMPTY_API_LISTS as any);
        usePosStore.getState().clearAuthenticatedUser();
      }
      return;
    }

    const syncAll = () =>
      apiRegistry.auth
        .me()
        .then((user) => {
          if (cancelled) return;
          if (DATA_MODE === "api") {
            usePosStore.setState((s) => ({
              ...(s.authInitialized ? {} : EMPTY_API_LISTS),
            }) as any);
          }
          usePosStore.getState().setAuthenticatedUser(user);
          return hydrateStoreFromApi(user);
        })
        .catch(() => {
          sessionStorage.removeItem("pos_access_token");
          if (!cancelled) {
            if (DATA_MODE === "api") usePosStore.setState(EMPTY_API_LISTS as any);
            usePosStore.getState().clearAuthenticatedUser();
          }
        });

    void syncAll();

    const onRefresh = () => {
      if (!cancelled) void syncAll();
    };
    window.addEventListener("pos:refresh-app-data", onRefresh);
    return () => {
      cancelled = true;
      window.removeEventListener("pos:refresh-app-data", onRefresh);
    };
  }, [currentUserId]);

  return (
    <>
      {children}
      <Toaster position="top-right" richColors closeButton />
    </>
  );
}
