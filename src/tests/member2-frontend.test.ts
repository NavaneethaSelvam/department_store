import test from "node:test";
import assert from "node:assert/strict";
import type { AxiosAdapter, InternalAxiosRequestConfig } from "axios";
import {
  calculateCartTotals,
  validateBillDiscount,
  validateProductDiscount,
} from "@/utils/gst";
import { getCustomerType, normalizeCustomerPhone } from "@/utils/customer";
import { customerSchema, expenseSchema, quickCustomerSchema } from "@/schemas";
import { apiClient, ApiClientError } from "@/services/api/client";
import { apiRegistry } from "@/services/api/endpoints";
import { usePosStore } from "@/store/usePosStore";
import type { CartItem } from "@/types";

function ensureBrowserStubs() {
  const storage = new Map<string, string>();
  const events: string[] = [];

  (globalThis as unknown as { window?: unknown }).window = {
    dispatchEvent: (evt: { type?: string }) => {
      events.push(evt?.type ?? "event");
      return true;
    },
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    localStorage: {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => storage.set(k, v),
      removeItem: (k: string) => storage.delete(k),
    },
    sessionStorage: {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => storage.set(k, v),
      removeItem: (k: string) => storage.delete(k),
    },
  };

  (globalThis as unknown as { sessionStorage?: unknown }).sessionStorage = (
    globalThis as unknown as { window: { sessionStorage: unknown } }
  ).window.sessionStorage;

  if (typeof globalThis.Event === "undefined") {
    (globalThis as unknown as { Event: unknown }).Event = class {
      type: string;
      constructor(type: string) {
        this.type = type;
      }
    };
  }

  return { storage, events };
}

test("Frontend GST calculator splits CGST+SGST for intra-state and IGST for inter-state", () => {
  const items: CartItem[] = [
    {
      sellableKey: "PRD-SOAP",
      productId: "PRD-SOAP",
      name: "Herbal Bath Soap",
      sku: "SOAP-01",
      barcode: "8901234500028",
      hsnCode: "3401",
      unit: "Box",
      quantity: 2,
      unitPrice: 118,
      mrp: 130,
      purchasePrice: 80,
      gstRate: 18,
      maxStock: 20,
      discountType: "FLAT",
      discountValue: 0,
    },
  ];

  const intra = calculateCartTotals(items, "FLAT", 0, false);
  assert.equal(intra.grandTotal, 236);
  assert.equal(intra.taxableTotal, 200);
  assert.equal(intra.cgstTotal, 18);
  assert.equal(intra.sgstTotal, 18);
  assert.equal(intra.igstTotal, 0);

  const inter = calculateCartTotals(items, "FLAT", 0, true);
  assert.equal(inter.grandTotal, 236);
  assert.equal(inter.cgstTotal, 0);
  assert.equal(inter.sgstTotal, 0);
  assert.equal(inter.igstTotal, 36);
});

test("Frontend discount validators enforce product flat ₹50 cap and cashier 20% bill cap", () => {
  assert.match(validateProductDiscount("FLAT", 60, 200) ?? "", /exceed ₹50/);
  assert.equal(validateProductDiscount("PERCENT", 15, 200), null);
  assert.match(validateBillDiscount("PERCENT", 25, 500) ?? "", /20%/);
  assert.equal(validateBillDiscount("FLAT", 50, 500), null);
});

test("Customer forms, phone normalization, B2B/B2C classification & Expense validation", () => {
  assert.equal(normalizeCustomerPhone("+91 98765-43210"), "9876543210");
  assert.equal(getCustomerType({ gstin: "33AABCU9603R1ZM" }), "B2B");
  assert.equal(getCustomerType({ gstin: "" }), "B2C");

  const validCust = customerSchema.safeParse({
    name: "Anitha Stores",
    mobile: "9876543210",
    customerType: "B2B",
    gstin: "33AABCU9603R1ZM",
    creditEnabled: true,
    creditLimit: 5000,
    status: "ACTIVE",
  });
  assert.equal(validCust.success, true);

  const invalidQuick = quickCustomerSchema.safeParse({ name: "A", mobile: "12345" });
  assert.equal(invalidQuick.success, false);

  const validExpense = expenseSchema.safeParse({
    category: "Electricity",
    description: "EB Monthly Bill",
    amount: 1450,
    paymentMethod: "UPI",
    date: "2026-12-12",
  });
  assert.equal(validExpense.success, true);

  const badExpense = expenseSchema.safeParse({
    category: "Electricity",
    description: "No",
    amount: 0,
    paymentMethod: "CASH",
    date: "",
  });
  assert.equal(badExpense.success, false);
});

test("POS Zustand store supports cart mutations, hold/resume, split payments, return qty validation & customer duplicate check", () => {
  const store = usePosStore.getState();
  const manager = store.users.find((u) => u.roleId === "STORE_MANAGER");
  assert.ok(manager);
  store.loginAsRole(manager.id);
  store.clearCart();

  const product = store.products.find((p) => p.status === "ACTIVE" && !p.hasVariants);
  assert.ok(product);
  const sellableKey = product.id;
  const addRes = store.addToCartByKey(sellableKey);
  assert.equal(addRes.ok, true);
  assert.equal(usePosStore.getState().posCart.length, 1);

  store.updateCartItemQty(sellableKey, 2);
  assert.equal(usePosStore.getState().posCart[0].quantity, 2);

  // Hold and resume bill
  const holdRes = store.holdCurrentBill("Test Hold Counter 1");
  assert.equal(holdRes.ok, true);
  assert.equal(usePosStore.getState().posCart.length, 0);
  const heldId = usePosStore.getState().heldBills[0].id;

  const resumeRes = store.resumeHeldBill(heldId);
  assert.equal(resumeRes.ok, true);
  assert.equal(usePosStore.getState().posCart.length, 1);

  // Customer duplicate mobile check
  const c1 = store.saveCustomer({
    name: "Kavin Raj",
    mobile: "9888877777",
    customerType: "B2C",
    creditEnabled: false,
    creditLimit: 0,
    status: "ACTIVE",
  });
  assert.equal(c1.ok, true);

  const dup = store.saveCustomer({
    name: "Duplicate Kavin",
    mobile: "9888877777",
    customerType: "B2C",
    creditEnabled: false,
    creditLimit: 0,
    status: "ACTIVE",
  });
  assert.equal(dup.ok, false);
  assert.match(dup.error ?? "", /mobile/i);

  // Split payment mismatch fails, exact split payment completes sale
  const totals = calculateCartTotals(
    usePosStore.getState().posCart,
    usePosStore.getState().posBillDiscountType,
    usePosStore.getState().posBillDiscountValue,
    usePosStore.getState().posIsInterState
  );
  const badSplit = store.completeSale({
    paymentMethod: "SPLIT",
    splitPayments: [{ method: "CASH", amount: 1 }],
    idempotencyKey: "fe-bad-split",
  });
  assert.equal(badSplit.ok, false);

  const okSplit = store.completeSale({
    paymentMethod: "SPLIT",
    splitPayments: [
      { method: "CASH", amount: Math.floor(totals.grandTotal / 2) },
      {
        method: "UPI",
        amount: Number((totals.grandTotal - Math.floor(totals.grandTotal / 2)).toFixed(2)),
        reference: "UPI-FE-1",
      },
    ],
    idempotencyKey: "fe-good-split",
  });
  assert.equal(okSplit.ok, true);
  assert.ok(okSplit.data?.invoiceNumber);

  // Return quantity exceeding sold quantity fails
  const inv = okSplit.data!;
  const badReturn = store.processSalesReturn({
    invoiceId: inv.id,
    reason: "Damaged",
    items: [
      {
        sellableKey: inv.items[0].sellableKey,
        quantity: inv.items[0].quantity + 5,
        condition: "DAMAGED",
      },
    ],
    refundMethod: "CASH",
    authorizedBy: manager.name,
    idempotencyKey: "fe-ret-overqty",
  });
  assert.equal(badReturn.ok, false);
});

test("Frontend API endpoint registry sends expected Member 2 routes and surfaces 401/403/503 errors cleanly", async () => {
  const { storage, events } = ensureBrowserStubs();
  storage.set("pos_access_token", "test-jwt-token");

  const captured: Array<{ method?: string; url?: string; params?: unknown; data?: unknown }> = [];
  const originalAdapter = apiClient.defaults.adapter;

  const mockAdapter: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
    captured.push({
      method: config.method?.toUpperCase(),
      url: config.url,
      params: config.params,
      data: config.data,
    });

    if (config.url === "/pos/catalog") {
      throw {
        isAxiosError: true,
        config,
        message: "Service Unavailable",
        response: {
          status: 503,
          data: {
            code: "MEMBER1_PRODUCT_CATALOG_UNAVAILABLE",
            message: "Product catalog integration is not available yet.",
          },
        },
      };
    }

    if (config.url === "/settings") {
      throw {
        isAxiosError: true,
        config,
        message: "Forbidden",
        response: { status: 403, data: { message: "Forbidden" } },
      };
    }

    if (config.url === "/audit-logs") {
      throw {
        isAxiosError: true,
        config,
        message: "Unauthorized",
        response: { status: 401, data: { message: "Token expired" } },
      };
    }

    return {
      data: { success: true, data: { ok: true } },
      status: 200,
      statusText: "OK",
      headers: {},
      config,
    };
  };

  apiClient.defaults.adapter = mockAdapter;

  try {
    await apiRegistry.dashboard.summary("30D");
    await apiRegistry.reports.fetch("gst", { fromDate: "2026-12-01", toDate: "2026-12-12" });
    await apiRegistry.sales.list({ search: "INV-01001", paymentMethod: "CASH" });

    assert.equal(captured[0].url, "/dashboard/summary");
    assert.deepEqual(captured[0].params, { range: "30D" });
    assert.equal(captured[1].url, "/reports/gst");
    assert.equal(captured[2].url, "/sales");

    await assert.rejects(
      () => apiRegistry.pos.catalog({ search: "rice" }),
      (err: unknown) =>
        err instanceof ApiClientError &&
        err.status === 503 &&
        err.code === "MEMBER1_PRODUCT_CATALOG_UNAVAILABLE"
    );

    await assert.rejects(
      () => apiRegistry.settings.get(),
      (err: unknown) => err instanceof ApiClientError && err.status === 403
    );

    await assert.rejects(
      () => apiRegistry.audit.list(),
      (err: unknown) => err instanceof ApiClientError && err.status === 401
    );
    assert.equal(events.includes("pos:auth-expired"), true);
    assert.equal(storage.has("pos_access_token"), false);
  } finally {
    apiClient.defaults.adapter = originalAdapter;
  }
});
