"use client";

import * as React from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Sparkles, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { usePosStore } from "@/store/usePosStore";
import { Product } from "@/types";
import { productSchema } from "@/schemas";
import { generateInternalCode128, getAllExistingBarcodes } from "@/utils/barcode";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BarcodeRenderer } from "@/components/shared/BarcodeRenderer";
import { apiRegistry } from "@/services/api/endpoints";
import { DATA_MODE } from "@/services/api/client";

type ProductFormValues = z.infer<typeof productSchema>;

interface ProductFormProps {
  initialProduct?: Product | null;
  onSuccess: (product: Product) => void;
  onCancel?: () => void;
}

export function ProductForm({ initialProduct, onSuccess, onCancel }: ProductFormProps) {
  const categories = usePosStore((s) => s.categories);
  const brands = usePosStore((s) => s.brands);
  const products = usePosStore((s) => s.products);
  const settings = usePosStore((s) => s.settings);
  const saveProduct = usePosStore((s) => s.saveProduct);

  const activeCategories = React.useMemo(
    () => categories.filter((c) => c.status === "ACTIVE"),
    [categories]
  );
  const activeBrands = React.useMemo(
    () => brands.filter((b) => b.status === "ACTIVE"),
    [brands]
  );

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<ProductFormValues>({
    resolver: zodResolver(productSchema),
    defaultValues: initialProduct
      ? {
          name: initialProduct.name,
          categoryId: initialProduct.categoryId,
          subcategoryId: initialProduct.subcategoryId || "",
          brandId: initialProduct.brandId,
          hsnCode: initialProduct.hsnCode,
          sku: initialProduct.sku,
          barcode: initialProduct.barcode,
          barcodeType: initialProduct.barcodeType,
          purchasePrice: initialProduct.purchasePrice,
          sellingPrice: initialProduct.sellingPrice,
          mrp: initialProduct.mrp,
          gstRate: initialProduct.gstRate,
          unit: initialProduct.unit,
          openingStock: initialProduct.openingStock,
          minStock: initialProduct.minStock,
          imageUrl: initialProduct.imageUrl || "",
          status: initialProduct.status,
          expiryTracking: initialProduct.expiryTracking,
          expiryDate: initialProduct.expiryDate || "",
          hasVariants: initialProduct.hasVariants,
          variants: initialProduct.variants,
        }
      : {
          name: "",
          categoryId: activeCategories[0]?.id || "",
          subcategoryId: "",
          brandId: activeBrands[0]?.id || "",
          hsnCode: "21069099",
          sku: "",
          barcode: "",
          barcodeType: settings.defaultBarcodeFormat,
          purchasePrice: 0,
          sellingPrice: 0,
          mrp: 0,
          gstRate: settings.taxRates[2] ?? 12,
          unit: settings.productUnits[0] || "Piece",
          openingStock: 0,
          minStock: settings.defaultLowStockThreshold,
          imageUrl: "",
          status: "ACTIVE",
          expiryTracking: false,
          expiryDate: "",
          hasVariants: false,
          variants: [],
        },
  });

  const { fields, append, remove } = useFieldArray({ control, name: "variants" });

  const selectedCategoryId = watch("categoryId");
  const hasVariants = watch("hasVariants");
  const expiryTracking = watch("expiryTracking");
  const barcodeValue = watch("barcode") || "";
  const barcodeType = watch("barcodeType");
  const imageUrl = watch("imageUrl");

  const subcategories = React.useMemo(() => {
    const cat = categories.find((c) => c.id === selectedCategoryId);
    return cat ? cat.subcategories.filter((s) => s.status === "ACTIVE") : [];
  }, [categories, selectedCategoryId]);

  const handleAutoGenerateBarcode = () => {
    const existing = getAllExistingBarcodes(products, initialProduct?.id);
    const code = generateInternalCode128(existing);
    setValue("barcodeType", "CODE128");
    setValue("barcode", code);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1024 * 1024) {
      toast.error("Please select an image smaller than 1MB");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setValue("imageUrl", reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const onSubmit = async (values: ProductFormValues) => {
    const payload = {
      ...values,
      barcode: values.barcode || undefined,
      variants: values.hasVariants
        ? values.variants.map((v, idx) => ({
            id: v.id || undefined,
            sku: v.sku,
            barcode: v.barcode || undefined,
            barcodeType: v.barcodeType,
            size: v.size || undefined,
            weight: v.weight || undefined,
            color: v.color || undefined,
            packagingQty: v.packagingQty || undefined,
            purchasePrice: v.purchasePrice,
            sellingPrice: v.sellingPrice,
            mrp: v.mrp,
            currentStock: v.currentStock ?? initialProduct?.variants[idx]?.currentStock ?? 0,
            minStock: v.minStock,
            status: v.status,
          }))
        : [],
    };

    if (DATA_MODE === "api") {
      try {
        const saved = initialProduct
          ? await apiRegistry.products.update(initialProduct.id, payload)
          : await apiRegistry.products.create(payload);
        usePosStore.setState((state) => ({
          products: initialProduct
            ? state.products.map((p) => (p.id === initialProduct.id ? saved : p))
            : [saved, ...state.products],
        }));
        window.dispatchEvent(new Event("pos:refresh-app-data"));
        toast.success(
          initialProduct
            ? `Updated ${saved.name}`
            : `Created ${saved.name} (Barcode: ${saved.barcode})`
        );
        onSuccess(saved);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Unable to save product");
      }
      return;
    }

    const res = saveProduct({
      id: initialProduct?.id,
      ...values,
      barcode: values.barcode || "",
      currentStock: initialProduct?.currentStock,
      variants: values.variants.map((v, idx) => ({
        id: v.id || `VAR-NEW-${idx}-${Date.now()}`,
        productId: initialProduct?.id || "",
        sku: v.sku,
        barcode: v.barcode || "",
        barcodeType: v.barcodeType,
        size: v.size,
        weight: v.weight,
        color: v.color,
        packagingQty: v.packagingQty,
        purchasePrice: v.purchasePrice,
        sellingPrice: v.sellingPrice,
        mrp: v.mrp,
        currentStock: v.currentStock,
        damagedStock: initialProduct?.variants[idx]?.damagedStock ?? 0,
        expiredStock: initialProduct?.variants[idx]?.expiredStock ?? 0,
        minStock: v.minStock,
        status: v.status,
      })),
    });

    if (!res.ok || !res.data) {
      toast.error(res.error || "Unable to save product");
      return;
    }

    toast.success(
      initialProduct
        ? `Updated ${res.data.name}`
        : `Created ${res.data.name} (Barcode: ${res.data.barcode})`
    );
    onSuccess(res.data);
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="w-full min-w-0 space-y-5">
      <div className="grid w-full min-w-0 grid-cols-1 gap-5 xl:grid-cols-3">
        <Card className="min-w-0 xl:col-span-2">
          <CardHeader>
            <CardTitle>Core Product Details</CardTitle>
            <CardDescription>
              {initialProduct
                ? `Editing Product ID: ${initialProduct.id}`
                : "Product ID will be auto-generated upon creation"}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid min-w-0 grid-cols-1 gap-5 sm:grid-cols-2 [&>*]:min-w-0">
              <div className="space-y-2 sm:col-span-2">
                <Label requiredMark>Product Name</Label>
                <Input {...register("name")} placeholder="e.g., Lux Velvet Touch Soap 100g" />
                {errors.name && <p className="text-sm font-medium text-destructive">{errors.name.message}</p>}
              </div>

              <div className="space-y-2">
                <Label requiredMark>Category</Label>
                <Select {...register("categoryId")}>
                  <option value="">Select category...</option>
                  {activeCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
                {errors.categoryId && (
                  <p className="text-sm font-medium text-destructive">{errors.categoryId.message}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label>Subcategory (Optional)</Label>
                <Select {...register("subcategoryId")}>
                  <option value="">None</option>
                  {subcategories.map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      {sc.name}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-2">
                <Label requiredMark>Brand</Label>
                <Select {...register("brandId")}>
                  <option value="">Select brand...</option>
                  {activeBrands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </Select>
                {errors.brandId && (
                  <p className="text-sm font-medium text-destructive">{errors.brandId.message}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label requiredMark>HSN / SAC Code</Label>
                <Input {...register("hsnCode")} placeholder="e.g., 34011190" />
                {errors.hsnCode && (
                  <p className="text-sm font-medium text-destructive">{errors.hsnCode.message}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label requiredMark>SKU (Unique Internal Code)</Label>
                <Input {...register("sku")} placeholder="e.g., LUX-VT-100G" />
                {errors.sku && <p className="text-sm font-medium text-destructive">{errors.sku.message}</p>}
              </div>

              <div className="space-y-2">
                <Label requiredMark>Status</Label>
                <Select {...register("status")}>
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                </Select>
              </div>
            </div>

            <div className="grid min-w-0 grid-cols-1 gap-5 pt-3 border-t border-border sm:grid-cols-2 xl:grid-cols-4 [&>*]:min-w-0">
              <div className="space-y-2">
                <Label requiredMark>Purchase Price ({settings.currencySymbol})</Label>
                <Input type="number" step="0.01" {...register("purchasePrice")} />
                {errors.purchasePrice && (
                  <p className="text-sm font-medium text-destructive">{errors.purchasePrice.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label requiredMark>Selling Price ({settings.currencySymbol})</Label>
                <Input type="number" step="0.01" {...register("sellingPrice")} />
                {errors.sellingPrice && (
                  <p className="text-sm font-medium text-destructive">{errors.sellingPrice.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label requiredMark>MRP ({settings.currencySymbol})</Label>
                <Input type="number" step="0.01" {...register("mrp")} />
                {errors.mrp && <p className="text-sm font-medium text-destructive">{errors.mrp.message}</p>}
              </div>
              <div className="space-y-2">
                <Label requiredMark>GST Rate (%)</Label>
                <Select {...register("gstRate")}>
                  {settings.taxRates.map((rate) => (
                    <option key={rate} value={rate}>
                      {rate}% GST
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="grid min-w-0 grid-cols-1 gap-5 pt-3 border-t border-border sm:grid-cols-3 [&>*]:min-w-0">
              <div className="space-y-2">
                <Label requiredMark>Unit</Label>
                <Select {...register("unit")}>
                  {settings.productUnits.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-2">
                <Label requiredMark>Opening Stock</Label>
                <Input
                  type="number"
                  {...register("openingStock")}
                  disabled={Boolean(initialProduct) || hasVariants}
                />
                {errors.openingStock && (
                  <p className="text-sm font-medium text-destructive">{errors.openingStock.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label requiredMark>Minimum Stock Alert</Label>
                <Input type="number" {...register("minStock")} />
                {errors.minStock && (
                  <p className="text-sm font-medium text-destructive">{errors.minStock.message}</p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-3 border-t border-border">
              <div className="flex items-center gap-2.5">
                <Switch
                  checked={expiryTracking}
                  onCheckedChange={(val) => setValue("expiryTracking", val)}
                  label="Enable expiry tracking"
                />
                <span className="text-[15px] font-medium">Enable Expiry Tracking</span>
              </div>
              {expiryTracking && (
                <div className="flex items-center gap-3">
                  <Label>Expiry Date</Label>
                  <Input type="date" className="w-48" {...register("expiryDate")} />
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Right Column: Barcode & Image */}
        <div className="min-w-0 space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Barcode Assignment</CardTitle>
              <CardDescription>
                Leave blank to auto-generate a unique internal Code 128 barcode.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="min-w-0 space-y-1.5">
                <Label>Barcode Standard</Label>
                <Select {...register("barcodeType")}>
                  <option value="CODE128">Code 128 (Internal Store Barcode)</option>
                  <option value="EAN13">EAN-13 (Licensed Product Packaging)</option>
                  <option value="EAN8">EAN-8 (Compact Retail Packaging)</option>
                </Select>
              </div>

              <div className="min-w-0 space-y-1.5">
                <Label>Barcode Value</Label>
                <div className="flex min-w-0 gap-2">
                  <Input
                    {...register("barcode")}
                    placeholder="Auto-generate or scan..."
                    className="min-w-0 font-mono"
                  />
                  <Button type="button" variant="outline" size="sm" onClick={handleAutoGenerateBarcode} className="shrink-0">
                    <Sparkles className="h-3.5 w-3.5" />
                    Auto
                  </Button>
                </div>
              </div>

              <div className="flex min-h-[84px] items-center justify-center rounded-md border border-dashed border-border bg-white p-3">
                {barcodeValue ? (
                  <BarcodeRenderer value={barcodeValue} format={barcodeType} height={42} />
                ) : (
                  <span className="text-sm text-slate-600 text-center">
                    Code 128 barcode will be auto-generated on save
                  </span>
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="min-w-0">
            <CardHeader>
              <CardTitle>Product Image (Optional)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {imageUrl && (
                <div className="flex justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={imageUrl}
                    alt="Product preview"
                    className="h-28 w-28 rounded-md border border-border object-cover"
                  />
                </div>
              )}
              <div className="space-y-2">
                <Label>Image URL</Label>
                <Input {...register("imageUrl")} placeholder="https://... or upload below" />
              </div>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-border px-4 py-2.5 text-sm font-medium text-muted-foreground hover:bg-accent">
                <Upload className="h-4 w-4" />
                <span>Upload Image (&lt;1MB)</span>
                <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
              </label>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Product Variants Section */}
      <Card className="min-w-0">
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Product Variants (Size, Weight, Colour, Packaging)</CardTitle>
            <CardDescription>
              Each sellable variant maintains its own unique SKU, unique barcode, pricing, and stock.
            </CardDescription>
          </div>
          <div className="flex shrink-0 items-center gap-2.5">
            <Switch
              checked={hasVariants}
              onCheckedChange={(val) => {
                setValue("hasVariants", val);
                if (val && fields.length === 0) {
                  append({
                    sku: `${watch("sku") || "SKU"}-V1`,
                    barcode: "",
                    barcodeType: "CODE128",
                    size: "",
                    weight: "",
                    color: "",
                    packagingQty: "",
                    purchasePrice: watch("purchasePrice") || 0,
                    sellingPrice: watch("sellingPrice") || 1,
                    mrp: watch("mrp") || 1,
                    currentStock: 0,
                    minStock: watch("minStock") || 10,
                    status: "ACTIVE",
                  });
                }
              }}
              label="Enable variants"
            />
            <span className="text-[15px] font-medium">Has Variants</span>
          </div>
        </CardHeader>

        {hasVariants && (
          <CardContent className="space-y-4">
            {fields.map((field, index) => (
              <div
                key={field.id}
                className="grid min-w-0 grid-cols-1 gap-4 rounded-md border border-border bg-muted/20 p-4 sm:grid-cols-2 xl:grid-cols-4 [&>*]:min-w-0"
              >
                <div className="space-y-1.5">
                  <Label requiredMark>Variant SKU</Label>
                  <Input {...register(`variants.${index}.sku`)} placeholder="SKU-V1" />
                </div>
                <div className="space-y-1.5">
                  <Label>Barcode (blank=auto)</Label>
                  <Input {...register(`variants.${index}.barcode`)} placeholder="Auto Code 128" />
                </div>
                <div className="space-y-1.5">
                  <Label>Size</Label>
                  <Input {...register(`variants.${index}.size`)} placeholder="M / L" />
                </div>
                <div className="space-y-1.5">
                  <Label>Weight</Label>
                  <Input {...register(`variants.${index}.weight`)} placeholder="500g" />
                </div>
                <div className="space-y-1.5">
                  <Label>Colour</Label>
                  <Input {...register(`variants.${index}.color`)} placeholder="Blue" />
                </div>
                <div className="space-y-1.5">
                  <Label>Pack Qty</Label>
                  <Input {...register(`variants.${index}.packagingQty`)} placeholder="1 Box" />
                </div>
                <div className="space-y-1.5">
                  <Label requiredMark>Cost Price</Label>
                  <Input type="number" step="0.01" {...register(`variants.${index}.purchasePrice`)} />
                </div>
                <div className="space-y-1.5">
                  <Label requiredMark>Selling Price / MRP</Label>
                  <div className="flex min-w-0 gap-2">
                    <Input
                      type="number"
                      step="0.01"
                      {...register(`variants.${index}.sellingPrice`)}
                      title="Selling Price"
                      className="min-w-0"
                    />
                    <Input
                      type="number"
                      step="0.01"
                      {...register(`variants.${index}.mrp`)}
                      title="MRP"
                      className="min-w-0"
                    />
                  </div>
                </div>
                <div className="flex min-w-0 items-end gap-2 sm:col-span-2 xl:col-span-4">
                  <div className="space-y-1.5 w-40">
                    <Label>Opening Stock</Label>
                    <Input type="number" {...register(`variants.${index}.currentStock`)} />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => remove(index)}
                    className="text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                    Remove Variant
                  </Button>
                </div>
              </div>
            ))}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                append({
                  sku: `${watch("sku") || "SKU"}-V${fields.length + 1}`,
                  barcode: "",
                  barcodeType: "CODE128",
                  size: "",
                  weight: "",
                  color: "",
                  packagingQty: "",
                  purchasePrice: watch("purchasePrice") || 0,
                  sellingPrice: watch("sellingPrice") || 1,
                  mrp: watch("mrp") || 1,
                  currentStock: 0,
                  minStock: watch("minStock") || 10,
                  status: "ACTIVE",
                })
              }
            >
              <Plus className="h-3.5 w-3.5" />
              Add Another Variant
            </Button>
          </CardContent>
        )}
      </Card>

      <div className="flex items-center justify-end gap-3">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" isLoading={isSubmitting}>
          {initialProduct ? "Update Product" : "Save Product"}
        </Button>
      </div>
    </form>
  );
}
