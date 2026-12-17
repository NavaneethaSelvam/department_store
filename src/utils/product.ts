export function generateProductSkuPrefix(brandName: string, productName: string): string {
  const firstThree = (value: string) =>
    value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]/g, "").slice(0, 3).toUpperCase();
  return `${firstThree(brandName) || "PRD"}-${firstThree(productName) || "PRD"}-`;
}

export function generateVariantSku(parentSku: string, variantNumber: number): string {
  return `${parentSku.trim().toUpperCase() || "SKU"}-V${variantNumber}`;
}
