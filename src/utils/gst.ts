import { CartItem, InvoiceLineItem } from "@/types";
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

/**
 * Calculates GST-compliant totals for POS cart items.
 * Selling price is retail GST-inclusive (standard Indian departmental store MRP/retail billing),
 * cleanly decomposing taxable value and CGST+SGST (intra-state) or IGST (inter-state).
 */
export function calculateCartTotals(
  items: CartItem[],
  billDiscountType: "PERCENT" | "FLAT",
  billDiscountValue: number,
  isInterState: boolean
): CartTotalsCalculation {
  let grossSubtotal = 0;
  let itemDiscountsTotal = 0;

  const afterItemDiscount = items.map((item) => {
    const lineGross = round2(item.unitPrice * item.quantity);
    const rawItemDiscount =
      item.discountType === "PERCENT"
        ? (lineGross * Math.min(100, Math.max(0, item.discountValue))) / 100
        : Math.max(0, item.discountValue);
    const itemDiscount = round2(Math.min(lineGross, rawItemDiscount));
    const netAfterItem = round2(lineGross - itemDiscount);

    grossSubtotal += lineGross;
    itemDiscountsTotal += itemDiscount;

    return { item, lineGross, itemDiscount, netAfterItem };
  });

  const subtotalAfterItemDiscounts = round2(
    afterItemDiscount.reduce((sum, l) => sum + l.netAfterItem, 0)
  );

  const rawBillDiscount =
    billDiscountType === "PERCENT"
      ? (subtotalAfterItemDiscounts * Math.min(100, Math.max(0, billDiscountValue))) / 100
      : Math.max(0, billDiscountValue);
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
  const rawTotal = round2(subtotalAfterItemDiscounts - billDiscountAmount);
  const grandTotal = Math.round(rawTotal);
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
