import { BarcodeStandard, Product, SellableItem } from "@/types";

/**
 * Generates an internal store Code 128 barcode (never mimics licensed GS1 prefixes).
 */
export function generateInternalCode128(existingBarcodes: Set<string>): string {
  for (let i = 0; i < 50; i++) {
    const num = Math.floor(10000000 + Math.random() * 89999999);
    const candidate = `DZ${num}`;
    if (!existingBarcodes.has(candidate)) {
      return candidate;
    }
  }
  return `DZ${Date.now().toString().slice(-8)}`;
}

/**
 * Computes EAN check digit for EAN-13 (12-digit payload) or EAN-8 (7-digit payload).
 */
export function computeEanCheckDigit(digitsWithoutCheck: string): number {
  const digits = digitsWithoutCheck.split("").map(Number);
  const isEan13 = digits.length === 12;
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    const weight = isEan13 ? (i % 2 === 0 ? 1 : 3) : i % 2 === 0 ? 3 : 1;
    sum += digits[i] * weight;
  }
  return (10 - (sum % 10)) % 10;
}

export function validateBarcodeFormat(
  value: string,
  standard: BarcodeStandard
): { valid: boolean; error?: string } {
  const trimmed = value.trim();
  if (!trimmed) {
    return { valid: false, error: "Barcode value is required" };
  }

  if (standard === "CODE128") {
    if (trimmed.length < 4 || trimmed.length > 32) {
      return { valid: false, error: "Code 128 barcode must be 4 to 32 characters" };
    }
    if (!/^[\x20-\x7E]+$/.test(trimmed)) {
      return { valid: false, error: "Code 128 supports printable ASCII characters only" };
    }
    return { valid: true };
  }

  if (standard === "EAN13") {
    if (!/^\d{13}$/.test(trimmed)) {
      return { valid: false, error: "EAN-13 must be exactly 13 numeric digits" };
    }
    const expected = computeEanCheckDigit(trimmed.slice(0, 12));
    if (Number(trimmed[12]) !== expected) {
      return {
        valid: false,
        error: `Invalid EAN-13 check digit (expected ${expected})`,
      };
    }
    return { valid: true };
  }

  if (standard === "EAN8") {
    if (!/^\d{8}$/.test(trimmed)) {
      return { valid: false, error: "EAN-8 must be exactly 8 numeric digits" };
    }
    const expected = computeEanCheckDigit(trimmed.slice(0, 7));
    if (Number(trimmed[7]) !== expected) {
      return {
        valid: false,
        error: `Invalid EAN-8 check digit (expected ${expected})`,
      };
    }
    return { valid: true };
  }

  return { valid: true };
}

/**
 * Flattens products and their variants into sellable items.
 * SRS Rule: Every sellable product or variant must have its own unique SKU & barcode.
 */
export function getSellableItems(products: Product[]): SellableItem[] {
  const items: SellableItem[] = [];

  for (const p of products) {
    if (p.hasVariants && p.variants.length > 0) {
      for (const v of p.variants) {
        const variantUnit = v.weightUnit || v.unit || p.unit;
        const individualWeight = v.individualWeight == null
          ? v.weight
          : variantUnit.toLowerCase() === "bundle"
            ? `${v.individualWeight} per bundle`
            : `${v.individualWeight} ${variantUnit}`;
        const parts = [v.size, individualWeight, v.color, v.packagingQty].filter(Boolean);
        const variantLabel = parts.join(" / ") || v.sku;
        items.push({
          key: `${p.id}__${v.id}`,
          productId: p.id,
          variantId: v.id,
          name: p.name,
          variantLabel,
          categoryId: p.categoryId,
          brandId: p.brandId,
          hsnCode: p.hsnCode,
          sku: v.sku,
          barcode: v.barcode,
          barcodeType: v.barcodeType,
          purchasePrice: v.purchasePrice,
          sellingPrice: v.sellingPrice,
          mrp: v.mrp,
          gstRate: p.gstRate,
          unit: p.unit,
          currentStock: v.currentStock,
          damagedStock: v.damagedStock,
          expiredStock: v.expiredStock,
          minStock: p.minStock,
          imageUrl: p.imageUrl,
          status: p.status === "INACTIVE" ? "INACTIVE" : v.status,
          expiryTracking: p.expiryTracking,
          expiryDate: p.expiryDate,
        });
      }
    } else {
      const individualWeight = p.individualWeight == null
        ? undefined
        : (p.weightUnit || p.unit).toLowerCase() === "bundle"
          ? `${p.individualWeight} per bundle`
          : `${p.individualWeight} ${p.weightUnit || p.unit}`;
      items.push({
        key: p.id,
        productId: p.id,
        name: p.name,
        variantLabel: individualWeight,
        categoryId: p.categoryId,
        brandId: p.brandId,
        hsnCode: p.hsnCode,
        sku: p.sku,
        barcode: p.barcode,
        barcodeType: p.barcodeType,
        purchasePrice: p.purchasePrice,
        sellingPrice: p.sellingPrice,
        mrp: p.mrp,
        gstRate: p.gstRate,
        unit: p.unit,
        currentStock: p.currentStock,
        damagedStock: p.damagedStock,
        expiredStock: p.expiredStock,
        minStock: p.minStock,
        imageUrl: p.imageUrl,
        status: p.status,
        expiryTracking: p.expiryTracking,
        expiryDate: p.expiryDate,
      });
    }
  }

  return items;
}

export function getAllExistingBarcodes(products: Product[], excludeKey?: string): Set<string> {
  const set = new Set<string>();
  for (const item of getSellableItems(products)) {
    if (excludeKey && item.key === excludeKey) continue;
    if (item.barcode) set.add(item.barcode.trim().toUpperCase());
  }
  return set;
}

export function getAllExistingSkus(products: Product[], excludeKey?: string): Set<string> {
  const set = new Set<string>();
  for (const item of getSellableItems(products)) {
    if (excludeKey && item.key === excludeKey) continue;
    if (item.sku) set.add(item.sku.trim().toUpperCase());
  }
  return set;
}
