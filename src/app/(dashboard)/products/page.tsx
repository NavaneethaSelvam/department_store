"use client";

import * as React from "react";
import Link from "next/link";
import { ColumnDef } from "@tanstack/react-table";
import * as XLSX from "xlsx";
import {
  Download,
  Edit,
  Eye,
  FileSpreadsheet,
  Package,
  Plus,
  Power,
  Tag,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { usePosStore } from "@/store/usePosStore";
import { EntityStatus, Product, ProductImportRow, ProductImportVariant } from "@/types";
import { formatCurrency, formatDateTime } from "@/utils/format";
import { getSellableItems } from "@/utils/barcode";
import { exportToExcel } from "@/utils/export";
import { apiRegistry } from "@/services/api/endpoints";
import { DATA_MODE } from "@/services/api/client";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { DataTable } from "@/components/shared/DataTable";
import { BarcodeRenderer } from "@/components/shared/BarcodeRenderer";
import { ProductForm } from "@/components/products/ProductForm";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { Drawer, Modal } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default function ProductsPage() {
  const products = usePosStore((s) => s.products);
  const categories = usePosStore((s) => s.categories);
  const brands = usePosStore((s) => s.brands);
  const stockMovements = usePosStore((s) => s.stockMovements);
  const settings = usePosStore((s) => s.settings);
  const hasPermission = usePosStore((s) => s.hasPermission);
  const toggleProductStatus = usePosStore((s) => s.toggleProductStatus);
  const bulkUpdatePrices = usePosStore((s) => s.bulkUpdatePrices);
  const importProductsBatch = usePosStore((s) => s.importProductsBatch);

  const [catFilter, setCatFilter] = React.useState("ALL");
  const [brandFilter, setBrandFilter] = React.useState("ALL");
  const [statusFilter, setStatusFilter] = React.useState<"ALL" | EntityStatus>("ALL");

  const [editingProduct, setEditingProduct] = React.useState<Product | null>(null);
  const [viewingProduct, setViewingProduct] = React.useState<Product | null>(null);
  const [bulkPriceOpen, setBulkPriceOpen] = React.useState(false);
  const [importOpen, setImportOpen] = React.useState(false);

  const [priceEdits, setPriceEdits] = React.useState<
    Record<string, { purchasePrice: number; sellingPrice: number; mrp: number }>
  >({});

  const cur = settings.currencySymbol;

  const filteredProducts = React.useMemo(() => {
    return products.filter((p) => {
      if (catFilter !== "ALL" && p.categoryId !== catFilter) return false;
      if (brandFilter !== "ALL" && p.brandId !== brandFilter) return false;
      if (statusFilter !== "ALL" && p.status !== statusFilter) return false;
      return true;
    });
  }, [products, catFilter, brandFilter, statusFilter]);

  const sellables = React.useMemo(() => getSellableItems(products), [products]);

  const openBulkPriceModal = () => {
    const initial: Record<string, { purchasePrice: number; sellingPrice: number; mrp: number }> = {};
    for (const s of sellables) {
      initial[s.key] = {
        purchasePrice: s.purchasePrice,
        sellingPrice: s.sellingPrice,
        mrp: s.mrp,
      };
    }
    setPriceEdits(initial);
    setBulkPriceOpen(true);
  };

  const handleSaveBulkPrices = async () => {
    const updates = sellables.map((s) => ({
      productId: s.productId,
      variantId: s.variantId,
      purchasePrice: priceEdits[s.key]?.purchasePrice ?? s.purchasePrice,
      sellingPrice: priceEdits[s.key]?.sellingPrice ?? s.sellingPrice,
      mrp: priceEdits[s.key]?.mrp ?? s.mrp,
    }));
    if (DATA_MODE === "api") {
      try {
        const res = await apiRegistry.products.bulkPrices({ updates });
        window.dispatchEvent(new Event("pos:refresh-app-data"));
        toast.success(`Updated pricing for ${res.updatedCount} item(s)`);
        setBulkPriceOpen(false);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Unable to update bulk prices");
      }
      return;
    }
    const res = bulkUpdatePrices(updates);
    if (res.ok) {
      toast.success("Bulk prices updated successfully");
      setBulkPriceOpen(false);
    } else {
      toast.error(res.error);
    }
  };

  const handleExportExcel = () => {
    const rows = filteredProducts.map((p) => ({
      "Product ID": p.id,
      "Product Name": p.name,
      Category: categories.find((c) => c.id === p.categoryId)?.name || "",
      Brand: brands.find((b) => b.id === p.brandId)?.name || "",
      "HSN Code": p.hsnCode,
      SKU: p.sku,
      Barcode: p.barcode,
      "Purchase Price": p.purchasePrice,
      "Selling Price": p.sellingPrice,
      MRP: p.mrp,
      "GST Rate %": p.gstRate,
      Unit: p.unit,
      "Current Stock": p.currentStock,
      "Min Stock": p.minStock,
      Status: p.status,
    }));
    exportToExcel(rows, `products-catalog-${new Date().toISOString().slice(0, 10)}`, "Products");
    toast.success("Exported products to Excel");
  };

  const handleDownloadImportTemplate = () => {
    const workbook = XLSX.utils.book_new();
    const productsSheet = XLSX.utils.json_to_sheet([
      {
        name: "Colgate Strong Teeth 200g",
        categoryName: "Personal Care",
        subcategoryName: "",
        brandName: "Colgate",
        hsnCode: "33061020",
        sku: "COL-ST-200G",
        barcode: "",
        barcodeType: "CODE128",
        purchasePrice: 82,
        sellingPrice: 98,
        mrp: 105,
        gstRate: 18,
        unit: "Piece",
        individualWeight: 200,
        weightUnit: "g",
        openingStock: 40,
        minStock: 10,
        imageUrl: "",
        status: "ACTIVE",
        expiryTracking: false,
        expiryDate: "",
        hasVariants: false,
      },
    ]);
    XLSX.utils.book_append_sheet(workbook, productsSheet, "Products");

    const variantsSheet = XLSX.utils.aoa_to_sheet([
      [
        "productSku",
        "sku",
        "barcode",
        "barcodeType",
        "size",
        "weight",
        "individualWeight",
        "weightUnit",
        "unit",
        "packQuantity",
        "color",
        "packagingQty",
        "purchasePrice",
        "sellingPrice",
        "mrp",
        "openingStock",
        "minStock",
        "status",
      ],
      ["", "", "", "CODE128", "", "", "", "g", "", "", "", "", "", "", "", "", "", "ACTIVE"],
    ]);
    XLSX.utils.book_append_sheet(workbook, variantsSheet, "Variants");
    XLSX.writeFile(workbook, "product-import-template.xlsx");
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array" });
      const productsSheetName = workbook.SheetNames.includes("Products")
        ? "Products"
        : workbook.SheetNames[0];
      if (!productsSheetName) {
        toast.error("Spreadsheet is empty");
        return;
      }
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
        workbook.Sheets[productsSheetName],
        { defval: "" }
      );
      if (rawRows.length === 0) {
        toast.error("Spreadsheet is empty");
        return;
      }

      const normalizeHeader = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
      const readValue = (row: Record<string, unknown>, keys: string[]) => {
        const normalizedKeys = keys.map(normalizeHeader);
        const match = Object.entries(row).find(([header]) =>
          normalizedKeys.includes(normalizeHeader(header))
        );
        return match?.[1];
      };
      const readText = (row: Record<string, unknown>, ...keys: string[]) => {
        const value = readValue(row, keys);
        return value == null ? "" : String(value).trim();
      };
      const readNumber = (
        row: Record<string, unknown>,
        fallback: number,
        ...keys: string[]
      ) => {
        const value = readValue(row, keys);
        if (value === undefined || value === null || value === "") return fallback;
        const parsed = Number(value);
        if (!Number.isFinite(parsed)) throw new Error(`Invalid number in column "${keys[0]}".`);
        return parsed;
      };
      const readBoolean = (value: unknown) => {
        if (value === true || value === 1) return true;
        const normalized = String(value ?? "").trim().toLowerCase();
        if (!normalized || ["false", "no", "n", "0", "off"].includes(normalized)) return false;
        if (["true", "yes", "y", "1", "on"].includes(normalized)) return true;
        throw new Error(`Invalid boolean value "${String(value)}".`);
      };

      const variantsByProductSku = new Map<string, ProductImportVariant[]>();
      const variantsSheetName = workbook.SheetNames.find((name) => name.toLowerCase() === "variants");
      if (variantsSheetName) {
        const variantRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
          workbook.Sheets[variantsSheetName],
          { defval: "" }
        );
        for (const row of variantRows) {
          const productSku = readText(row, "productSku", "Product SKU").toUpperCase();
          const sku = readText(row, "sku", "Variant SKU");
          if (!productSku && !sku) continue;
          if (!productSku || !sku) {
            throw new Error("Every variant row needs both productSku and sku.");
          }
          const barcodeType = readText(row, "barcodeType", "Barcode Type") || "CODE128";
          if (!["CODE128", "EAN13", "EAN8"].includes(barcodeType)) {
            throw new Error(`Invalid barcodeType for variant ${sku}.`);
          }
          const status = readText(row, "status", "Status") || "ACTIVE";
          if (!["ACTIVE", "INACTIVE"].includes(status)) {
            throw new Error(`Invalid status for variant ${sku}.`);
          }
          const variant: ProductImportVariant = {
            sku,
            barcode: readText(row, "barcode", "Barcode") || undefined,
            barcodeType: barcodeType as ProductImportVariant["barcodeType"],
            size: readText(row, "size", "Size") || undefined,
            weight: readText(row, "weight", "Weight") || undefined,
            individualWeight: readNumber(row, 0, "individualWeight", "Individual Weight", "Weight / Quantity"),
            weightUnit: readText(row, "weightUnit", "Weight Unit") || undefined,
            unit: readText(row, "unit", "Unit") || undefined,
            packQuantity: readNumber(row, 0, "packQuantity", "Pack Qty") || undefined,
            color: readText(row, "color", "Colour", "Color") || undefined,
            packagingQty: readText(row, "packagingQty", "Packaging Qty") || undefined,
            purchasePrice: readNumber(row, 0, "purchasePrice", "Purchase Price", "Cost Price"),
            sellingPrice: readNumber(row, 0, "sellingPrice", "Selling Price"),
            mrp: readNumber(row, 0, "mrp", "MRP"),
            currentStock: readNumber(row, 0, "openingStock", "currentStock", "Opening Stock"),
            minStock: readNumber(row, 0, "minStock", "Min Stock"),
            status: status as EntityStatus,
          };
          const variants = variantsByProductSku.get(productSku) ?? [];
          variants.push(variant);
          variantsByProductSku.set(productSku, variants);
        }
      }

      const mapped: ProductImportRow[] = rawRows
        .filter((row) => Object.values(row).some((value) => String(value ?? "").trim() !== ""))
        .map((row) => {
          const sku = readText(row, "sku", "SKU");
          const variants = variantsByProductSku.get(sku.toUpperCase()) ?? [];
          const hasVariants = readBoolean(readValue(row, ["hasVariants", "Has Variants"])) || variants.length > 0;
          const barcodeType = readText(row, "barcodeType", "Barcode Type") || "CODE128";
          if (!["CODE128", "EAN13", "EAN8"].includes(barcodeType)) {
            throw new Error(`Invalid barcodeType for product ${sku || "(missing SKU)"}.`);
          }
          const status = readText(row, "status", "Status") || "ACTIVE";
          if (!["ACTIVE", "INACTIVE"].includes(status)) {
            throw new Error(`Invalid status for product ${sku || "(missing SKU)"}.`);
          }
          const firstVariant = variants[0];
          return {
            name: readText(row, "name", "Product Name"),
            categoryName: readText(row, "categoryName", "Category"),
            subcategoryName: readText(row, "subcategoryName", "Subcategory") || undefined,
            brandName: readText(row, "brandName", "Brand"),
            hsnCode: readText(row, "hsnCode", "HSN Code"),
            sku,
            barcode: readText(row, "barcode", "Barcode") || undefined,
            barcodeType: barcodeType as ProductImportRow["barcodeType"],
            purchasePrice: readNumber(row, firstVariant?.purchasePrice ?? 0, "purchasePrice", "Purchase Price", "Cost Price"),
            sellingPrice: readNumber(row, firstVariant?.sellingPrice ?? 0, "sellingPrice", "Selling Price"),
            mrp: readNumber(row, firstVariant?.mrp ?? 0, "mrp", "MRP"),
            individualWeight: readNumber(row, 0, "individualWeight", "Individual Weight", "Weight / Quantity") || undefined,
            weightUnit: readText(row, "weightUnit", "Weight Unit") || undefined,
            gstRate: readNumber(row, 0, "gstRate", "GST Rate %"),
            unit: readText(row, "unit", "Unit") || "Piece",
            openingStock: readNumber(row, 0, "openingStock", "Opening Stock"),
            minStock: readNumber(row, 10, "minStock", "Min Stock"),
            imageUrl: readText(row, "imageUrl", "Image URL") || undefined,
            status: status as EntityStatus,
            expiryTracking: readBoolean(readValue(row, ["expiryTracking", "Expiry Tracking"])),
            expiryDate: readText(row, "expiryDate", "Expiry Date") || undefined,
            hasVariants,
            variants,
          };
        });
      const importedProductSkus = new Set(mapped.map((row) => row.sku.toUpperCase()));
      for (const productSku of variantsByProductSku.keys()) {
        if (!importedProductSkus.has(productSku)) {
          throw new Error(`Variant rows reference unknown product SKU "${productSku}".`);
        }
      }
      if (mapped.length === 0) {
        toast.error("Spreadsheet has no product rows");
        return;
      }

      if (DATA_MODE === "api") {
        const res = await apiRegistry.products.import(mapped);
        window.dispatchEvent(new Event("pos:refresh-app-data"));
        toast.success(`Imported ${res.imported} product(s). Skipped: ${res.skipped}.`);
        if (res.errors.length > 0) toast.warning(res.errors[0]);
        setImportOpen(false);
        return;
      }
      const res = importProductsBatch(mapped);
      if (res.ok && res.data) {
        toast.success(
          `Imported ${res.data.imported} product(s). Skipped: ${res.data.skipped}.`
        );
        if (res.data.errors.length > 0) {
          toast.warning(res.data.errors[0]);
        }
        setImportOpen(false);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not parse Excel file. Check column format.");
    }
  };

  const columns: ColumnDef<Product>[] = [
    {
      accessorKey: "name",
      header: "Product",
      cell: ({ row }) => {
        const cat = categories.find((c) => c.id === row.original.categoryId);
        const brand = brands.find((b) => b.id === row.original.brandId);
        return (
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-muted/40">
              {row.original.imageUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={row.original.imageUrl}
                  alt={row.original.name}
                  className="h-9 w-9 rounded-md object-cover"
                />
              ) : (
                <Package className="h-4 w-4 text-muted-foreground" />
              )}
            </div>
            <div>
              <p className="font-semibold text-foreground">{row.original.name}</p>
              <p className="text-sm text-muted-foreground">
                {cat?.name} · {brand?.name}
                {row.original.hasVariants && ` · ${row.original.variants.length} variants`}
              </p>
            </div>
          </div>
        );
      },
    },
    {
      accessorKey: "sku",
      header: "SKU & Barcode",
      cell: ({ row }) => (
        <div className="font-mono text-sm">
          <p className="font-semibold">{row.original.sku}</p>
          <p className="text-sm text-muted-foreground">{row.original.barcode}</p>
        </div>
      ),
    },
    {
      accessorKey: "sellingPrice",
      header: "Price / MRP",
      cell: ({ row }) => (
        <div className="tabular-nums text-[15px]">
          <p className="font-semibold">{formatCurrency(row.original.sellingPrice, cur)}</p>
          <p className="text-sm text-muted-foreground">
            MRP: {formatCurrency(row.original.mrp, cur)}
            {" · "}{row.original.gstRate}% GST
          </p>
        </div>
      ),
    },
    {
      accessorKey: "currentStock",
      header: "Stock",
      cell: ({ row }) => {
        const p = row.original;
        const variant = p.hasVariants
          ? p.currentStock === 0 ? "danger" : "secondary"
          : p.currentStock === 0
            ? "danger"
            : p.currentStock <= p.minStock
              ? "warning"
              : "success";
        return (
          <Badge variant={variant} className="tabular-nums">
            {p.currentStock} {p.unit}
          </Badge>
        );
      },
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => (
        <Badge variant={row.original.status === "ACTIVE" ? "success" : "danger"}>
          {row.original.status}
        </Badge>
      ),
    },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => (
        <div className="flex flex-wrap items-center gap-1">
          <Button
            variant="ghost"
            size="xs"
            onClick={() => setViewingProduct(row.original)}
            title="View Details & Stock History"
          >
            <Eye className="h-3.5 w-3.5" />
            View
          </Button>
          {hasPermission("products.edit") && (
            <Button
              variant="outline"
              size="xs"
              onClick={() => setEditingProduct(row.original)}
            >
              <Edit className="h-3.5 w-3.5" />
              Edit
            </Button>
          )}
          {hasPermission("products.delete") && (
            <Button
              variant="ghost"
              size="xs"
              onClick={async () => {
                if (DATA_MODE === "api") {
                  try {
                    const nextStatus = row.original.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
                    const saved = await apiRegistry.products.setStatus(row.original.id, nextStatus);
                    usePosStore.setState((state) => ({
                      products: state.products.map((p) => (p.id === row.original.id ? { ...p, ...saved } : p)),
                    }));
                    toast.success("Product status updated");
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "Unable to update product status");
                  }
                  return;
                }
                toggleProductStatus(row.original.id);
                toast.success("Product status updated");
              }}
            >
              <Power className="h-3.5 w-3.5" />
              {row.original.status === "ACTIVE" ? "Deactivate" : "Activate"}
            </Button>
          )}
        </div>
      ),
    },
  ];

  const productMovements = React.useMemo(() => {
    if (!viewingProduct) return [];
    return stockMovements.filter((m) => m.productId === viewingProduct.id);
  }, [viewingProduct, stockMovements]);

  return (
    <PermissionGuard permission="products.view">
      <div className="space-y-5">
        <PageHeader
          title="Product Catalog Management"
          description="Manage products, variants, pricing, GST rates, Excel import/export, and stock history."
          breadcrumbs={[{ label: "Products" }]}
          actions={
            <>
              {hasPermission("products.bulk_price") && (
                <Button variant="outline" size="sm" onClick={openBulkPriceModal}>
                  <Tag className="h-3.5 w-3.5" />
                  Bulk Price Update
                </Button>
              )}
              {hasPermission("products.create") && (
                <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
                  <Upload className="h-3.5 w-3.5" />
                  Excel Import
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={handleExportExcel}>
                <Download className="h-3.5 w-3.5" />
                Excel Export
              </Button>
              {hasPermission("products.create") && (
                <Link href="/products/new">
                  <Button size="sm">
                    <Plus className="h-3.5 w-3.5" />
                    Add Product
                  </Button>
                </Link>
              )}
            </>
          }
        />

        <DataTable
          columns={columns}
          data={filteredProducts}
          searchPlaceholder="Search by product name, SKU, or barcode..."
          toolbarExtras={
            <>
              <Select
                value={catFilter}
                onChange={(e) => setCatFilter(e.target.value)}
                className="w-44"
              >
                <option value="ALL">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
              <Select
                value={brandFilter}
                onChange={(e) => setBrandFilter(e.target.value)}
                className="w-40"
              >
                <option value="ALL">All Brands</option>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
              <Select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as "ALL" | EntityStatus)}
                className="w-32"
              >
                <option value="ALL">All Status</option>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </Select>
            </>
          }
        />

        {/* Edit Product Modal */}
        <Modal
          open={Boolean(editingProduct)}
          onClose={() => setEditingProduct(null)}
          title={`Edit Product — ${editingProduct?.name || ""}`}
          size="full"
        >
          {editingProduct && (
            <ProductForm
              key={editingProduct.id}
              initialProduct={editingProduct}
              onSuccess={() => setEditingProduct(null)}
              onCancel={() => setEditingProduct(null)}
            />
          )}
        </Modal>

        {/* View Product Details + Stock History Drawer */}
        <Drawer
          open={Boolean(viewingProduct)}
          onClose={() => setViewingProduct(null)}
          title={viewingProduct?.name || "Product Details"}
          description={`Product ID: ${viewingProduct?.id || ""} · SKU: ${viewingProduct?.sku || ""}`}
        >
          {viewingProduct && (
            <div className="space-y-5">
              <div className="flex flex-col items-center rounded-md border border-border bg-white p-3">
                <BarcodeRenderer
                  value={viewingProduct.barcode}
                  format={viewingProduct.barcodeType}
                  height={45}
                />
              </div>

              <div className="grid grid-cols-2 gap-3.5 rounded-md border border-border p-4 text-[15px]">
                <div>
                  <span className="text-muted-foreground">Purchase Cost:</span>{" "}
                  <strong className="tabular-nums">
                    {formatCurrency(viewingProduct.purchasePrice, cur)}
                  </strong>
                </div>
                <div>
                  <span className="text-muted-foreground">Selling Price:</span>{" "}
                  <strong className="tabular-nums">
                    {formatCurrency(viewingProduct.sellingPrice, cur)}
                  </strong>
                </div>
                <div>
                  <span className="text-muted-foreground">MRP:</span>{" "}
                  <strong className="tabular-nums">
                    {formatCurrency(viewingProduct.mrp, cur)}
                  </strong>
                </div>
                <div>
                  <span className="text-muted-foreground">GST / HSN:</span>{" "}
                  <strong>
                    {viewingProduct.gstRate}% ({viewingProduct.hsnCode})
                  </strong>
                </div>
                <div>
                  <span className="text-muted-foreground">Minimum Stock:</span>{" "}
                  <strong>{viewingProduct.minStock} {viewingProduct.unit}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground">Sellable Stock:</span>{" "}
                  <strong>
                    {viewingProduct.currentStock} {viewingProduct.unit}
                  </strong>
                </div>
                <div>
                  <span className="text-muted-foreground">Damaged / Expired:</span>{" "}
                  <strong>
                    {viewingProduct.damagedStock} / {viewingProduct.expiredStock}
                  </strong>
                </div>
              </div>

              {viewingProduct.hasVariants && viewingProduct.variants.length > 0 && (
                <div className="space-y-2.5">
                  <h4 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                    Sellable Variants ({viewingProduct.variants.length})
                  </h4>
                  <div className="divide-y divide-border rounded-md border border-border text-[15px]">
                    {viewingProduct.variants.map((v) => (
                      <div key={v.id} className="flex items-center justify-between p-3">
                        <div>
                          <p className="font-semibold">{v.sku}</p>
                          <p className="text-sm text-muted-foreground">
                            {[v.size, v.individualWeight == null ? v.weight : `${v.individualWeight} ${v.weightUnit || v.unit || viewingProduct.unit}`, v.color, v.packagingQty].filter(Boolean).join(" / ")} · Barcode:{" "}
                            {v.barcode}
                          </p>
                        </div>
                        <div className="text-right tabular-nums">
                          <p className="font-semibold">{formatCurrency(v.sellingPrice, cur)}</p>
                          <p className="text-sm text-muted-foreground">Stock: {v.currentStock} {viewingProduct.unit}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                <h4 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                  Product Stock Movement History
                </h4>
                {productMovements.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No stock movements recorded yet.</p>
                ) : (
                  <div className="divide-y divide-border rounded-md border border-border text-[15px]">
                    {productMovements.map((m) => (
                      <div key={m.id} className="p-3 space-y-1">
                        <div className="flex items-center justify-between">
                          <Badge variant="secondary">{m.movementType}</Badge>
                          <span className="text-sm text-muted-foreground">
                            {formatDateTime(m.createdAt)}
                          </span>
                        </div>
                        <p className="font-medium">
                          {m.addedQty > 0 ? `+${m.addedQty}` : `-${m.reducedQty}`} units · Balance:{" "}
                          {m.currentStock} (Ref: {m.reference})
                        </p>
                        <p className="text-sm text-muted-foreground">
                          By {m.userName} {m.reason ? `— ${m.reason}` : ""}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </Drawer>

        {/* Bulk Price Update Modal */}
        <Modal
          open={bulkPriceOpen}
          onClose={() => setBulkPriceOpen(false)}
          title="Bulk Product Price Update"
          description="Update Purchase Price, Selling Price, and MRP across active products and variants."
          size="xl"
          footer={
            <>
              <Button variant="outline" onClick={() => setBulkPriceOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleSaveBulkPrices}>Apply Bulk Price Updates</Button>
            </>
          }
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Product / SKU</TableHead>
                <TableHead>Purchase ({cur})</TableHead>
                <TableHead>Selling ({cur})</TableHead>
                <TableHead>MRP ({cur})</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sellables.map((s) => {
                const edit = priceEdits[s.key] || {
                  purchasePrice: s.purchasePrice,
                  sellingPrice: s.sellingPrice,
                  mrp: s.mrp,
                };
                return (
                  <TableRow key={s.key}>
                    <TableCell>
                      <p className="text-[15px] font-medium">
                        {s.name} {s.variantLabel ? `(${s.variantLabel})` : ""}
                      </p>
                      <p className="font-mono text-sm text-muted-foreground">{s.sku}</p>
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        step="0.01"
                        className="h-9 w-32"
                        value={edit.purchasePrice}
                        onChange={(e) =>
                          setPriceEdits((prev) => ({
                            ...prev,
                            [s.key]: { ...edit, purchasePrice: Number(e.target.value) },
                          }))
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        step="0.01"
                        className="h-9 w-32"
                        value={edit.sellingPrice}
                        onChange={(e) =>
                          setPriceEdits((prev) => ({
                            ...prev,
                            [s.key]: { ...edit, sellingPrice: Number(e.target.value) },
                          }))
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        step="0.01"
                        className="h-9 w-32"
                        value={edit.mrp}
                        onChange={(e) =>
                          setPriceEdits((prev) => ({
                            ...prev,
                            [s.key]: { ...edit, mrp: Number(e.target.value) },
                          }))
                        }
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Modal>

        {/* Excel Import Modal */}
        <Modal
          open={importOpen}
          onClose={() => setImportOpen(false)}
          title="Import Products via Excel"
          description="Upload an .xlsx or .csv spreadsheet matching the product catalog template."
        >
          <div className="space-y-4">
            <div className="rounded-md border border-border bg-muted/30 p-4 text-sm space-y-2.5">
              <p className="font-semibold">Step 1: Download Sample Template</p>
              <p className="text-muted-foreground">
                Products sheet includes all Add Product fields. For variants, set hasVariants to TRUE and add one row per sellable item in the Variants sheet using productSku to link it to the parent product.
              </p>
              <Button variant="outline" size="xs" onClick={handleDownloadImportTemplate}>
                <FileSpreadsheet className="h-4 w-4" />
                Download Excel Template
              </Button>
            </div>

            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border p-6 text-center hover:bg-accent/50">
              <Upload className="h-7 w-7 text-primary" />
              <span className="text-[15px] font-medium">Click to select .xlsx / .xls / .csv file</span>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={handleExcelUpload}
              />
            </label>
          </div>
        </Modal>
      </div>
    </PermissionGuard>
  );
}
