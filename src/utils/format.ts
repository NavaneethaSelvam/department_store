import { format, isValid, parseISO } from "date-fns";

export function formatCurrency(amount: number, symbol = "₹"): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${symbol}${safe.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDate(dateInput?: string | Date | null, pattern = "dd MMM yyyy"): string {
  if (!dateInput) return "-";
  const date = typeof dateInput === "string" ? parseISO(dateInput) : dateInput;
  if (!isValid(date)) return "-";
  return format(date, pattern);
}

export function formatDateTime(dateInput?: string | Date | null): string {
  return formatDate(dateInput, "dd MMM yyyy, hh:mm a");
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function generateId(prefix: string): string {
  const rand = Math.random().toString(36).substring(2, 7).toUpperCase();
  const ts = Date.now().toString(36).slice(-4).toUpperCase();
  return `${prefix}-${ts}${rand}`;
}
