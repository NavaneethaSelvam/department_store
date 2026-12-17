import type { PurchaseOrder } from "@/types";

export function getFinancialYear(purchaseDate: string): string {
  const match = /^(\d{4})-(\d{2})-\d{2}$/.exec(purchaseDate);
  if (!match) {
    throw new Error("Purchase date must use YYYY-MM-DD format.");
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(purchaseDate.slice(-2));
  const parsedDate = new Date(Date.UTC(year, month - 1, day));
  if (
    month < 1 ||
    month > 12 ||
    parsedDate.getUTCFullYear() !== year ||
    parsedDate.getUTCMonth() !== month - 1 ||
    parsedDate.getUTCDate() !== day
  ) {
    throw new Error("Purchase date is invalid.");
  }

  const financialYearStart = month >= 4 ? year : year - 1;
  return `${String(financialYearStart).slice(-2)}-${String(financialYearStart + 1).slice(-2)}`;
}

export function getNextLocalSupplierInvoiceNumber(
  purchaseDate: string,
  purchases: PurchaseOrder[]
): string {
  const financialYear = getFinancialYear(purchaseDate);
  const sequencePattern = new RegExp(`^SIN/${financialYear}/(\\d+)$`, "i");
  const lastSequence = purchases.reduce((highest, purchase) => {
    const match = sequencePattern.exec(purchase.supplierInvoiceNumber.trim());
    return match ? Math.max(highest, Number(match[1])) : highest;
  }, 0);

  return `SIN/${financialYear}/${String(lastSequence + 1).padStart(4, "0")}`;
}
