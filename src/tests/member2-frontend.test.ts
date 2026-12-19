import test from "node:test";
import assert from "node:assert/strict";
import type { AxiosAdapter, InternalAxiosRequestConfig } from "axios";
import {
  calculateCartTotals,
  validateBillDiscount,
  validateProductDiscount,
} from "@/utils/gst";
import { getCustomerType, normalizeCustomerPhone } from "@/utils/customer";
import { customerSchema, expenseSchema, productSchema, quickCustomerSchema } from "@/schemas";
import { apiClient, ApiClientError } from "@/services/api/client";
import { apiRegistry } from "@/services/api/endpoints";
import { usePosStore } from "@/store/usePosStore";
import { getSellableItems } from "@/utils/barcode";
import { formatDateInputValue } from "@/utils/date";
import { getInvoiceAfterReturns } from "@/utils/invoice";
import { generateProductSkuPrefix, generateVariantSku } from "@/utils/product";
import {
  DEFAULT_DISCOUNT_SETTINGS,
  type CartItem,
  type DiscountSettings,
  type Product,
  type SaleInvoice,
} from "@/types";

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

test("Returned invoice quantities stay visible but are excluded from invoice amounts", () => {
  const invoice = {
    items: [
      {
        sellableKey: "P-RETURN",
        productId: "P-RETURN",
        name: "Returned product",
        sku: "RET-1",
        hsnCode: "1001",
        unit: "piece",
        quantity: 2,
        returnedQty: 1,
        unitPrice: 100,
        purchasePrice: 50,
        itemDiscountAmount: 0,
        taxableAmount: 180,
        gstRate: 10,
        cgstAmount: 10,
        sgstAmount: 10,
        igstAmount: 0,
        lineTotal: 200,
      },
      {
        sellableKey: "P-KEEP",
        productId: "P-KEEP",
        name: "Kept product",
        sku: "KEEP-1",
        hsnCode: "1002",
        unit: "piece",
        quantity: 1,
        returnedQty: 0,
        unitPrice: 50,
        purchasePrice: 25,
        itemDiscountAmount: 0,
        taxableAmount: 45,
        gstRate: 10,
        cgstAmount: 2.5,
        sgstAmount: 2.5,
        igstAmount: 0,
        lineTotal: 50,
      },
    ],
    grossSubtotal: 250,
    itemDiscountsTotal: 0,
    billDiscountType: "FLAT",
    billDiscountValue: 0,
    billDiscountAmount: 0,
    totalDiscount: 0,
    taxableTotal: 225,
    cgstTotal: 12.5,
    sgstTotal: 12.5,
    igstTotal: 0,
    gstTotal: 25,
    roundOff: 0,
    grandTotal: 250,
  } as SaleInvoice;

  const displayInvoice = getInvoiceAfterReturns(invoice);
  assert.equal(displayInvoice.items[0].name, "Returned product");
  assert.equal(displayInvoice.items[0].returnedQty, 1);
  assert.equal(displayInvoice.items[0].quantity, 1);
  assert.equal(displayInvoice.items[0].lineTotal, 100);
  assert.equal(displayInvoice.grandTotal, 150);
  assert.equal(displayInvoice.grossSubtotal, 150);
});

test("Product SKU prefix uses the first three brand and product letters", () => {
  assert.equal(generateProductSkuPrefix("Aashirvaad", "Atta"), "AAS-ATT-");
  assert.equal(generateProductSkuPrefix("Tata", "Salt"), "TAT-SAL-");
});

test("Variant SKU is generated from the parent SKU with a sequential suffix", () => {
  assert.equal(generateVariantSku("TAT-SAL-001", 1), "TAT-SAL-001-V1");
  assert.equal(generateVariantSku("TAT-SAL-001", 2), "TAT-SAL-001-V2");
  assert.equal(generateVariantSku("tat-sal-001", 3), "TAT-SAL-001-V3");
});

test("Expiry dates from Date objects and ISO strings format for date inputs without timezone shifts", () => {
  assert.equal(formatDateInputValue(new Date(2026, 11, 25)), "2026-12-25");
  assert.equal(formatDateInputValue("2026-12-25T00:00:00.000Z"), "2026-12-25");
  assert.throws(() => formatDateInputValue("Fri Dec 25 2026"), /Unexpected expiry date format/);
});

test("Variant products accept custom variant SKUs without hidden parent price inputs", () => {
  const result = productSchema.safeParse({
    name: "Rice",
    categoryId: "CAT-1",
    brandId: "BR-1",
    hsnCode: "1006",
    sku: "RICE-001",
    purchasePrice: 0,
    sellingPrice: 0,
    mrp: 0,
    gstRate: 5,
    unit: "kg",
    openingStock: 0,
    minStock: 0,
    status: "ACTIVE",
    expiryTracking: false,
    hasVariants: true,
    variants: [{
      sku: "RICE-001-V1-XL",
      individualWeight: 10,
      unit: "kg",
      weightUnit: "g",
      purchasePrice: 100,
      sellingPrice: 120,
      mrp: 130,
      currentStock: 2.5,
    }],
  });
  assert.equal(result.success, true);
  if (result.success) assert.equal(result.data.variants[0].currentStock, 2.5);
});

test("Non-variant products can save with or without an optional parent weight", () => {
  const product = {
    name: "Rice",
    categoryId: "CAT-1",
    brandId: "BR-1",
    hsnCode: "1006",
    sku: "RICE-001",
    purchasePrice: 100,
    sellingPrice: 120,
    mrp: 130,
    individualWeight: "0.5",
    gstRate: 5,
    unit: "Packet",
    weightUnit: "g",
    openingStock: 2.5,
    minStock: 0,
    status: "ACTIVE",
    expiryTracking: false,
    hasVariants: false,
    variants: [],
  };
  const result = productSchema.safeParse(product);
  const resultWithoutWeight = productSchema.safeParse({ ...product, individualWeight: "" });

  assert.equal(result.success, true);
  assert.equal(resultWithoutWeight.success, true);
  if (result.success) {
    assert.equal(result.data.individualWeight, 0.5);
    assert.equal(result.data.unit, "Packet");
    assert.equal(result.data.weightUnit, "g");
    assert.equal(result.data.openingStock, 2.5);
  }
});

test("Opening stock is required and reports a clear validation message", () => {
  const product = {
    name: "Rice",
    categoryId: "CAT-1",
    brandId: "BR-1",
    hsnCode: "1006",
    sku: "RICE-001",
    purchasePrice: 100,
    sellingPrice: 120,
    mrp: 130,
    gstRate: 5,
    unit: "Packet",
    weightUnit: "g",
    openingStock: "",
    minStock: 0,
    status: "ACTIVE",
    expiryTracking: false,
    hasVariants: false,
    variants: [],
  };
  const result = productSchema.safeParse(product);
  assert.equal(result.success, false);
  if (!result.success) {
    assert.ok(
      result.error.issues.some(
        (issue) => issue.path.join(".") === "openingStock" &&
          issue.message.includes("Enter the opening stock")
      )
    );
  }
});

test("Variant sellables inherit the parent GST and minimum stock threshold", () => {
  const product = {
    id: "P-1",
    name: "Salt",
    categoryId: "C-1",
    brandId: "B-1",
    hsnCode: "2501",
    sku: "TAT-SAL-001",
    barcode: "PARENT-BARCODE",
    barcodeType: "CODE128",
    purchasePrice: 0,
    sellingPrice: 0,
    mrp: 0,
    gstRate: 18,
    unit: "g",
    openingStock: 0,
    currentStock: 25,
    damagedStock: 0,
    expiredStock: 0,
    minStock: 100,
    status: "ACTIVE",
    expiryTracking: false,
    hasVariants: true,
    variants: [{
      id: "V-1",
      productId: "P-1",
      sku: "TAT-SAL-100",
      barcode: "VARIANT-BARCODE",
      barcodeType: "CODE128",
      individualWeight: 100,
      unit: "bag",
      weightUnit: "kg",
      gstRate: 5,
      purchasePrice: 5,
      sellingPrice: 6,
      mrp: 7,
      currentStock: 5,
      damagedStock: 0,
      expiredStock: 0,
      minStock: 10,
      status: "ACTIVE",
    }],
    createdAt: "",
    updatedAt: "",
  } satisfies Product;
  const [variant] = getSellableItems([product]);
  assert.equal(variant.gstRate, 18);
  assert.equal(variant.minStock, 100);
  assert.equal(variant.unit, product.unit);
  assert.match(variant.variantLabel ?? "", /100 kg/);

  const [singleProduct] = getSellableItems([{
    ...product,
    hasVariants: false,
    variants: [],
    individualWeight: 0.5,
    unit: "kg",
  }]);
  assert.equal(singleProduct.variantLabel, "0.5 kg");
});

test("Frontend discount validators enforce configured product flat and bill percentage caps", () => {
  const productFlat = { ...DEFAULT_DISCOUNT_SETTINGS.individualProduct, type: "FLAT" as const };
  const billFlat = { ...DEFAULT_DISCOUNT_SETTINGS.overallBill, type: "FLAT" as const };
  assert.match(
    validateProductDiscount("FLAT", 60, 200, productFlat) ?? "",
    /Maximum individual flat discount is ₹50/,
  );
  assert.match(validateProductDiscount("PERCENT", 11, 200) ?? "", /10%/);
  assert.match(validateBillDiscount("PERCENT", 21, 500) ?? "", /20%/);
  assert.equal(validateBillDiscount("FLAT", 50, 500, billFlat), null);
});

test("Frontend discount validators reject negative and disabled discounts using saved limits", () => {
  const productRule = {
    ...DEFAULT_DISCOUNT_SETTINGS.individualProduct,
    maxPercentage: 7,
  };
  const billRule = {
    ...DEFAULT_DISCOUNT_SETTINGS.overallBill,
    enabled: false,
  };

  assert.match(validateProductDiscount("PERCENT", 8, 200, productRule) ?? "", /7%/);
  assert.match(validateProductDiscount("PERCENT", -1, 200, productRule) ?? "", /non-negative/);
  assert.match(validateBillDiscount("PERCENT", 1, 500, billRule) ?? "", /disabled/);
});

test("Frontend calculator supports every configured product and bill discount type combination", () => {
  const cases: Array<{
    individualType: "PERCENT" | "FLAT";
    billType: "PERCENT" | "FLAT";
    individualValue: number;
    billValue: number;
    expected: number;
  }> = [
    { individualType: "PERCENT", billType: "PERCENT", individualValue: 10, billValue: 20, expected: 720 },
    { individualType: "PERCENT", billType: "FLAT", individualValue: 10, billValue: 100, expected: 800 },
    { individualType: "FLAT", billType: "PERCENT", individualValue: 50, billValue: 20, expected: 760 },
    { individualType: "FLAT", billType: "FLAT", individualValue: 50, billValue: 100, expected: 850 },
  ];

  for (const testCase of cases) {
    const discountSettings: DiscountSettings = {
      individualProduct: {
        ...DEFAULT_DISCOUNT_SETTINGS.individualProduct,
        type: testCase.individualType,
      },
      overallBill: {
        ...DEFAULT_DISCOUNT_SETTINGS.overallBill,
        type: testCase.billType,
      },
    };
    const cartItem: CartItem = {
      sellableKey: "P-1",
      productId: "P-1",
      name: "Test item",
      sku: "TEST-1",
      barcode: "123",
      hsnCode: "1001",
      unit: "piece",
      quantity: 1,
      unitPrice: 1000,
      mrp: 1000,
      purchasePrice: 800,
      gstRate: 0,
      maxStock: 10,
      discountType: testCase.individualType,
      discountValue: testCase.individualValue,
    };
    const totals = calculateCartTotals(
      [cartItem],
      testCase.billType,
      testCase.billValue,
      false,
      discountSettings,
    );
    assert.equal(totals.grandTotal, testCase.expected);
  }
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

test("Barcode lookup adds products and variants, increments repeat scans, and rejects unknown or inactive codes", () => {
  const store = usePosStore.getState();
  const originalProducts = store.products;
  store.clearCart();

  const product = getSellableItems(originalProducts).find(
    (item) => item.status === "ACTIVE" && !item.variantId && item.currentStock > 2
  );
  assert.ok(product);
  const firstScan = store.addToCartByBarcode(product.barcode);
  assert.equal(firstScan.ok, true);

  let cartItem = usePosStore.getState().posCart[0];
  assert.equal(cartItem.sellableKey, product.key);
  assert.equal(cartItem.unitPrice, product.sellingPrice);
  assert.equal(cartItem.gstRate, product.gstRate);

  const secondScan = store.addToCartByBarcode(product.barcode);
  assert.equal(secondScan.ok, true);
  assert.equal(usePosStore.getState().posCart[0].quantity, 2);

  const variant = getSellableItems(originalProducts).find(
    (item) => item.status === "ACTIVE" && item.variantId && item.currentStock > 0
  );
  assert.ok(variant);
  const variantScan = store.addToCartByBarcode(variant.barcode);
  assert.equal(variantScan.ok, true);
  cartItem = usePosStore.getState().posCart.find((item) => item.sellableKey === variant.key)!;
  assert.equal(cartItem.variantId, variant.variantId);
  assert.equal(cartItem.unitPrice, variant.sellingPrice);
  assert.equal(cartItem.gstRate, variant.gstRate);

  const unknownScan = store.addToCartByBarcode("NOT-REGISTERED-123");
  assert.equal(unknownScan.ok, false);
  assert.match(unknownScan.error ?? "", /Product not found/i);

  try {
    usePosStore.setState({
      products: originalProducts.map((item) =>
        item.id === product.productId ? { ...item, status: "INACTIVE" } : item
      ),
    });
    const inactiveScan = store.addToCartByBarcode(product.barcode);
    assert.equal(inactiveScan.ok, false);
    assert.match(inactiveScan.error ?? "", /inactive/i);
  } finally {
    usePosStore.setState({ products: originalProducts });
    store.clearCart();
  }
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
  const addRes = store.addToCartByBarcode(product.barcode);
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
  const stockAfterSale = getSellableItems(usePosStore.getState().products)
    .find((item) => item.key === sellableKey)?.currentStock;
  assert.equal(stockAfterSale, product.currentStock - inv.items[0].quantity);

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

  const validReturn = store.processSalesReturn({
    invoiceId: inv.id,
    reason: "Customer return",
    items: [
      {
        sellableKey: inv.items[0].sellableKey,
        quantity: 1,
        condition: "SELLABLE",
      },
    ],
    refundMethod: "UPI",
    authorizedBy: manager.name,
    idempotencyKey: "fe-ret-valid",
  });
  assert.equal(validReturn.ok, true);
  assert.equal(validReturn.data?.refund?.amount, validReturn.data?.totalRefundAmount);
  assert.equal(validReturn.data?.refund?.refundMethod, "UPI");
  assert.equal(validReturn.data?.status, "REFUNDED");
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
    await apiRegistry.inventory.adjust({
      sellableKey: "PRODUCT:PRD-1",
      adjustmentType: "ADD",
      quantity: 1,
      reason: "Stock count correction",
    });

    assert.equal(captured[0].url, "/dashboard/summary");
    assert.deepEqual(captured[0].params, { range: "30D" });
    assert.equal(captured[1].url, "/reports/gst");
    assert.equal(captured[2].url, "/sales");
    assert.equal(captured[3].url, "/inventory/adjust");
    assert.deepEqual(JSON.parse(String(captured[3].data)), {
      sellableKey: "PRODUCT:PRD-1",
      adjustmentType: "ADD",
      quantity: 1,
      reason: "Stock count correction",
    });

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
