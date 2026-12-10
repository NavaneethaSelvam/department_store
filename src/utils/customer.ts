import type { Customer, CustomerType } from "@/types";

export function getCustomerType(
  customer: Pick<Customer, "customerType" | "gstin">
): CustomerType {
  return customer.customerType ?? (customer.gstin?.trim() ? "B2B" : "B2C");
}

export function normalizeCustomerPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  const hasIndianCountryPrefix =
    /^\s*\+91/.test(phone) || (digits.length === 12 && digits.startsWith("91"));
  return hasIndianCountryPrefix ? digits.slice(2) : digits;
}
