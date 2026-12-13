"use client";

import * as React from "react";
import { Toaster } from "sonner";
import { usePosStore } from "@/store/usePosStore";
import { apiRegistry } from "@/services/api/endpoints";

export function AppProviders({ children }: { children: React.ReactNode }) {
  const darkMode = usePosStore((s) => s.darkMode);

  React.useEffect(() => {
    const handleAuthExpired = () => {
      usePosStore.getState().clearAuthenticatedUser();
      if (window.location.pathname !== "/login") window.location.replace("/login");
    };
    window.addEventListener("pos:auth-expired", handleAuthExpired);
    return () => window.removeEventListener("pos:auth-expired", handleAuthExpired);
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
      usePosStore.getState().clearAuthenticatedUser();
      return;
    }
    apiRegistry.auth.me()
      .then((user) => {
        if (cancelled) return;
        usePosStore.getState().setAuthenticatedUser(user);
        if (process.env.NEXT_PUBLIC_DATA_MODE !== "mock") {
          void Promise.all([
            apiRegistry.categories.list(),
            apiRegistry.brands.list(),
            apiRegistry.products.list(),
            apiRegistry.suppliers.list(),
            apiRegistry.inventory.movements(),
          ]).then(([categories, brands, products, suppliers, movements]) => {
            const productItems = (products as any)?.items ?? [];
            usePosStore.setState({
              categories: (categories as any[]).map((c) => ({ id: c.id, name: c.name, description: c.description ?? undefined, status: c.status, subcategories: c.subcategories ?? [], createdAt: c.created_at ?? c.createdAt })),
              brands: (brands as any[]).map((b) => ({ id: b.id, name: b.name, description: b.description ?? undefined, status: b.status, createdAt: b.created_at ?? b.createdAt })),
              products: productItems.map((p: any) => ({ id: p.id, name: p.name, categoryId: p.category_id, brandId: p.brand_id, hsnCode: p.hsn_code, sku: p.sku, barcode: p.barcode, barcodeType: p.barcode_type, purchasePrice: Number(p.purchase_price), sellingPrice: Number(p.selling_price), mrp: Number(p.mrp), gstRate: Number(p.gst_rate), unit: p.unit, openingStock: 0, currentStock: Number(p.current_stock ?? 0), damagedStock: Number(p.damaged_stock ?? 0), expiredStock: Number(p.expired_stock ?? 0), minStock: Number(p.min_stock ?? 0), imageUrl: p.image_url ?? undefined, status: p.status, expiryTracking: Boolean(p.expiry_tracking), expiryDate: p.expiry_date ?? undefined, hasVariants: Boolean(p.has_variants), variants: [], createdAt: p.created_at, updatedAt: p.updated_at })),
              suppliers: (suppliers as any[]).map((s) => ({ id: s.id, name: s.name, contactPerson: s.contact_person, mobile: s.mobile, email: s.email ?? undefined, address: s.address ?? "", gstin: s.gstin ?? undefined, openingBalance: Number(s.opening_balance ?? 0), outstandingBalance: Number(s.outstanding_balance ?? 0), status: s.status, createdAt: s.created_at })),
              stockMovements: (movements as any[]).map((m) => ({ id: m.id, productId: m.product_id, variantId: m.variant_id ?? undefined, sellableKey: m.sellable_key, productName: m.product_name ?? "", sku: m.sku ?? "", movementType: m.movement_type, previousStock: Number(m.previous_stock), addedQty: Number(m.added_qty), reducedQty: Number(m.reduced_qty), currentStock: Number(m.current_stock), reference: m.reference, reason: m.reason ?? undefined, userId: m.user_id ?? "", userName: m.user_name ?? "", createdAt: m.created_at })),
            } as any);
          }).catch((error) => window.dispatchEvent(new CustomEvent("pos:api-load-error", { detail: error })));
        }
        void apiRegistry.settings.get()
          .then((settings) => {
            if (!cancelled) {
              usePosStore.setState((state) => ({ settings: { ...state.settings, ...settings } }));
            }
          })
          .catch(() => undefined);
      })
      .catch(() => { sessionStorage.removeItem("pos_access_token"); if (!cancelled) usePosStore.getState().clearAuthenticatedUser(); });
    return () => { cancelled = true; };
  }, []);

  return (
    <>
      {children}
      <Toaster position="top-right" richColors closeButton />
    </>
  );
}
