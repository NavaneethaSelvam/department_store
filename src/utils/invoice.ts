import { InvoiceLineItem, SaleInvoice } from "@/types";
import { round2 } from "./format";

function scaleAmount(amount: number, remainingQuantity: number, soldQuantity: number): number {
  if (soldQuantity <= 0) return 0;
  return round2((amount * remainingQuantity) / soldQuantity);
}

export function getInvoiceAfterReturns(invoice: SaleInvoice): SaleInvoice {
  const items = invoice.items.map((item): InvoiceLineItem => {
    const returnedQty = Math.min(item.quantity, Math.max(0, item.returnedQty || 0));
    const quantity = Math.max(0, item.quantity - returnedQty);

    return {
      ...item,
      quantity,
      itemDiscountAmount: scaleAmount(item.itemDiscountAmount, quantity, item.quantity),
      taxableAmount: scaleAmount(item.taxableAmount, quantity, item.quantity),
      cgstAmount: scaleAmount(item.cgstAmount, quantity, item.quantity),
      sgstAmount: scaleAmount(item.sgstAmount, quantity, item.quantity),
      igstAmount: scaleAmount(item.igstAmount, quantity, item.quantity),
      lineTotal: scaleAmount(item.lineTotal, quantity, item.quantity),
    };
  });

  const grossSubtotal = round2(
    items.reduce((sum, item) => sum + round2(item.unitPrice * item.quantity), 0)
  );
  const itemDiscountsTotal = round2(
    items.reduce((sum, item) => sum + item.itemDiscountAmount, 0)
  );
  const taxableTotal = round2(items.reduce((sum, item) => sum + item.taxableAmount, 0));
  const cgstTotal = round2(items.reduce((sum, item) => sum + item.cgstAmount, 0));
  const sgstTotal = round2(items.reduce((sum, item) => sum + item.sgstAmount, 0));
  const igstTotal = round2(items.reduce((sum, item) => sum + item.igstAmount, 0));
  const rawTotal = round2(items.reduce((sum, item) => sum + item.lineTotal, 0));
  const grandTotal = Math.max(0, Math.round(rawTotal));
  const totalDiscount = round2(grossSubtotal - rawTotal);

  return {
    ...invoice,
    items,
    grossSubtotal,
    itemDiscountsTotal,
    totalDiscount,
    billDiscountAmount: round2(Math.max(0, totalDiscount - itemDiscountsTotal)),
    taxableTotal,
    cgstTotal,
    sgstTotal,
    igstTotal,
    gstTotal: round2(cgstTotal + sgstTotal + igstTotal),
    roundOff: round2(grandTotal - rawTotal),
    grandTotal,
  };
}
