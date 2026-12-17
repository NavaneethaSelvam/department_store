import {
  CartItem,
  DEFAULT_DISCOUNT_SETTINGS,
  DiscountRuleSettings,
  DiscountSettings,
  InvoiceLineItem,
} from "@/types";
import { round2 } from "./format";

export interface CartTotalsCalculation {
  lines: InvoiceLineItem[];
  grossSubtotal: number;
  itemDiscountsTotal: number;
  billDiscountAmount: number;
  totalDiscount: number;
  taxableTotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  gstTotal: number;
  rawTotal: number;
  roundOff: number;
  grandTotal: number;
}

function formatLimit(value: number): string {
  return Number(value.toFixed(2)).toString();
}

export function validateProductDiscount(
  type: "PERCENT" | "FLAT",
  value: number,
  eligibleAmount: number,
  rule: DiscountRuleSettings = DEFAULT_DISCOUNT_SETTINGS.individualProduct
): string | null {
  if (!Number.isFinite(value) || value < 0) {
    return "Enter a valid non-negative product discount.";
  }
  if (!rule.enabled) {
    return value === 0 ? null : "Individual product discounts are disabled.";
  }
  if (value === 0) return null;
  if (type !== rule.type) {
    return `Only ${rule.type === "PERCENT" ? "percentage" : "flat amount"} individual discounts are allowed.`;
  }

  if (type === "PERCENT") {
    if (!Number.isInteger(value) || value > 100) {
      return "Enter a valid whole percentage.";
    }
    if (value > rule.maxPercentage) {
      return `Maximum individual discount is ${formatLimit(rule.maxPercentage)}%.`;
    }
    return null;
  }

  if (value > rule.maxFlatAmount) {
    return `Maximum individual flat discount is ₹${formatLimit(rule.maxFlatAmount)}.`;
  }
  if (value > Math.max(0, eligibleAmount)) {
    return "Individual discount cannot exceed the product amount.";
  }
  return null;
}

export function validateBillDiscount(
  type: "PERCENT" | "FLAT",
  value: number,
  eligibleAmount: number,
  rule: DiscountRuleSettings = DEFAULT_DISCOUNT_SETTINGS.overallBill
): string | null {
  if (!Number.isFinite(value) || value < 0) {
    return "Enter a valid non-negative bill discount.";
  }
  if (!rule.enabled) {
    return value === 0 ? null : "Overall bill discounts are disabled.";
  }
  if (value === 0) return null;
  if (type !== rule.type) {
    return `Only ${rule.type === "PERCENT" ? "percentage" : "flat amount"} bill discounts are allowed.`;
  }
  if (type === "PERCENT" && value > rule.maxPercentage) {
    return `Maximum bill discount is ${formatLimit(rule.maxPercentage)}%.`;
  }
  if (type === "FLAT") {
    if (value > rule.maxFlatAmount) {
      return `Maximum bill flat discount is ₹${formatLimit(rule.maxFlatAmount)}.`;
    }
    if (value > Math.max(0, eligibleAmount)) {
      return "Bill discount cannot exceed the eligible subtotal.";
    }
  }
  return null;
}

/**
 * Calculates GST-compliant totals for POS cart items.
 * Selling price is retail GST-inclusive (standard Indian departmental store MRP/retail billing),
 * cleanly decomposing taxable value and CGST+SGST (intra-state) or IGST (inter-state).
 */
export function calculateCartTotals(
  items: CartItem[],
  billDiscountType: "PERCENT" | "FLAT",
  billDiscountValue: number,
  isInterState: boolean,
  discountSettings: DiscountSettings = DEFAULT_DISCOUNT_SETTINGS
): CartTotalsCalculation {
  const productRule = discountSettings.individualProduct;
  const billRule = discountSettings.overallBill;
  let grossSubtotal = 0;
  let itemDiscountsTotal = 0;

  const afterItemDiscount = items.map((item) => {
    const lineGross = round2(Math.max(0, item.unitPrice * item.quantity));
    const discountValue = productRule.enabled && item.discountType === productRule.type && Number.isFinite(item.discountValue)
      ? Math.max(0, item.discountValue)
      : 0;
    const rawItemDiscount =
      item.discountType === "PERCENT"
        ? (lineGross * Math.min(productRule.maxPercentage, discountValue)) / 100
        : Math.min(productRule.maxFlatAmount, discountValue);
    const itemDiscount = round2(Math.min(lineGross, rawItemDiscount));
    const netAfterItem = round2(lineGross - itemDiscount);

    grossSubtotal += lineGross;
    itemDiscountsTotal += itemDiscount;

    return { item, lineGross, itemDiscount, netAfterItem };
  });

  const subtotalAfterItemDiscounts = round2(
    afterItemDiscount.reduce((sum, l) => sum + l.netAfterItem, 0)
  );

  const billDiscountValueSafe = billRule.enabled && billDiscountType === billRule.type && Number.isFinite(billDiscountValue)
    ? Math.max(0, billDiscountValue)
    : 0;
  const rawBillDiscount =
    billDiscountType === "PERCENT"
      ? (subtotalAfterItemDiscounts *
          Math.min(billRule.maxPercentage, billDiscountValueSafe)) /
        100
      : Math.min(billRule.maxFlatAmount, billDiscountValueSafe);
  const billDiscountAmount = round2(Math.min(subtotalAfterItemDiscounts, rawBillDiscount));

  let taxableTotal = 0;
  let cgstTotal = 0;
  let sgstTotal = 0;
  let igstTotal = 0;

  const lines: InvoiceLineItem[] = afterItemDiscount.map((entry, idx) => {
    // Proportionally distribute bill-level discount across taxable lines
    let lineBillShare = 0;
    if (subtotalAfterItemDiscounts > 0 && billDiscountAmount > 0) {
      if (idx === afterItemDiscount.length - 1) {
        const prevShares = afterItemDiscount
          .slice(0, idx)
          .reduce(
            (acc, prev) =>
              acc + round2((prev.netAfterItem / subtotalAfterItemDiscounts) * billDiscountAmount),
            0
          );
        lineBillShare = round2(billDiscountAmount - prevShares);
      } else {
        lineBillShare = round2(
          (entry.netAfterItem / subtotalAfterItemDiscounts) * billDiscountAmount
        );
      }
    }

    const finalLineAmount = round2(Math.max(0, entry.netAfterItem - lineBillShare));
    const rate = entry.item.gstRate;
    const taxableAmount = round2(finalLineAmount / (1 + rate / 100));
    const gstAmount = round2(finalLineAmount - taxableAmount);

    let cgstAmount = 0;
    let sgstAmount = 0;
    let igstAmount = 0;

    if (isInterState) {
      igstAmount = gstAmount;
    } else {
      cgstAmount = round2(gstAmount / 2);
      sgstAmount = round2(gstAmount - cgstAmount);
    }

    taxableTotal += taxableAmount;
    cgstTotal += cgstAmount;
    sgstTotal += sgstAmount;
    igstTotal += igstAmount;

    return {
      sellableKey: entry.item.sellableKey,
      productId: entry.item.productId,
      variantId: entry.item.variantId,
      name: entry.item.name,
      variantLabel: entry.item.variantLabel,
      sku: entry.item.sku,
      hsnCode: entry.item.hsnCode,
      unit: entry.item.unit,
      quantity: entry.item.quantity,
      returnedQty: 0,
      unitPrice: entry.item.unitPrice,
      purchasePrice: entry.item.purchasePrice,
      itemDiscountAmount: entry.itemDiscount,
      taxableAmount,
      gstRate: rate,
      cgstAmount,
      sgstAmount,
      igstAmount,
      lineTotal: finalLineAmount,
    };
  });

  taxableTotal = round2(taxableTotal);
  cgstTotal = round2(cgstTotal);
  sgstTotal = round2(sgstTotal);
  igstTotal = round2(igstTotal);
  const gstTotal = round2(cgstTotal + sgstTotal + igstTotal);
  const rawTotal = round2(
    Math.max(0, subtotalAfterItemDiscounts - billDiscountAmount)
  );
  const grandTotal = Math.max(0, Math.round(rawTotal));
  const roundOff = round2(grandTotal - rawTotal);

  return {
    lines,
    grossSubtotal: round2(grossSubtotal),
    itemDiscountsTotal: round2(itemDiscountsTotal),
    billDiscountAmount,
    totalDiscount: round2(itemDiscountsTotal + billDiscountAmount),
    taxableTotal,
    cgstTotal,
    sgstTotal,
    igstTotal,
    gstTotal,
    rawTotal,
    roundOff,
    grandTotal,
  };
}
