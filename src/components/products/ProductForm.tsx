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
import { formatDateInputValue } from "@/utils/date";
import { generateProductSkuPrefix, generateVariantSku } from "@/utils/product";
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
    setError,
    clearErrors,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<ProductFormValues, undefined, ProductFormValues>({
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
          individualWeight: initialProduct.individualWeight ?? "",
          weightUnit: initialProduct.weightUnit || initialProduct.unit || "g",
          gstRate: initialProduct.hasVariants
            ? initialProduct.variants[0]?.gstRate ?? initialProduct.gstRate
            : initialProduct.gstRate,
          unit: initialProduct.unit,
          openingStock: initialProduct.currentStock,
          minStock: initialProduct.hasVariants
            ? initialProduct.variants[0]?.minStock ?? initialProduct.minStock
            : initialProduct.minStock,
          imageUrl: initialProduct.imageUrl || "",
          status: initialProduct.status,
          expiryTracking: initialProduct.expiryTracking,
          expiryDate: formatDateInputValue(initialProduct.expiryDate) || "",
          hasVariants: initialProduct.hasVariants,
          variants: initialProduct.variants.map((variant) => ({
            ...variant,
            sku: variant.sku,
            individualWeight: variant.individualWeight ?? undefined,
            weightUnit: variant.weightUnit || variant.unit || initialProduct.unit,
            unit: initialProduct.unit,
          })),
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
          sellingPrice: undefined,
          mrp: undefined,
          individualWeight: "",
          weightUnit: "g",
          gstRate: settings.taxRates[2] ?? 12,
          unit: settings.productUnits[0] || "Piece",
          openingStock: undefined,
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
  const selectedBrandId = watch("brandId");
  const productName = watch("name");
  const parentUnit = watch("unit");
  const parentSku = watch("sku");
  const parentGstRate = watch("gstRate");
  const parentWeightUnit = watch("weightUnit");
  const hasVariants = watch("hasVariants");
  const expiryTracking = watch("expiryTracking");
  const barcodeValue = watch("barcode") || "";
  const barcodeType = watch("barcodeType");
  const imageUrl = watch("imageUrl");
  const previousParentSku = React.useRef(parentSku);

  const variantWeightText = (unit: string) => {
    const key = unit.trim().toLowerCase();
    if (key === "bundle") return "Quantity per bundle";
    if (key === "kg" || key.includes("kilogram")) return "Weight (kg)";
    if (key === "g" || key.includes("gram")) return "Weight (g)";
    return `Weight (${unit || "unit"})`;
  };

  const unitOptions = React.useMemo(() => {
    const options: string[] = [];
    const seen = new Set<string>();
    for (const unit of [
      initialProduct?.unit,
      initialProduct?.weightUnit,
      ...(initialProduct?.variants.map((variant) => variant.weightUnit || variant.unit) ?? []),
      ...settings.productUnits,
      "kg",
      "g",
      "Bundle",
    ]) {
      if (!unit) continue;
      const key = unit.toLowerCase().includes("kilogram") || unit.toLowerCase() === "kg"
        ? "kg"
        : unit.toLowerCase().includes("gram") || unit.toLowerCase() === "g"
          ? "g"
          : unit.toLowerCase() === "bundle"
            ? "bundle"
            : unit.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        options.push(unit);
      }
    }
    return options;
  }, [initialProduct?.unit, initialProduct?.weightUnit, initialProduct?.variants, settings.productUnits]);

  const productUnitOptions = React.useMemo(() => {
    const availableUnits = new Set([
      ...settings.productUnits.map((unit) => unit.toLowerCase()),
      ...(initialProduct?.unit ? [initialProduct.unit.toLowerCase()] : []),
    ]);
    return unitOptions.filter((unit) => availableUnits.has(unit.toLowerCase()));
  }, [initialProduct?.unit, settings.productUnits, unitOptions]);

  const weightUnitOptions = React.useMemo(() => {
    const options = ["g", "kg", "ml", "L", "Bundle"];
    const selectedWeightUnit = initialProduct?.weightUnit || initialProduct?.unit;
    if (selectedWeightUnit && !options.some((unit) => unit.toLowerCase() === selectedWeightUnit.toLowerCase())) {
      options.push(selectedWeightUnit);
    }
    return options;
  }, [initialProduct?.unit, initialProduct?.weightUnit]);

  const unitLabel = (unit: string) => {
    const normalized = unit.toLowerCase();
    if (normalized === "kg" || normalized.includes("kilogram")) return "Kilogram (kg)";
    if (normalized === "g" || normalized.includes("gram")) return "Gram (g)";
    return unit;
  };

  React.useEffect(() => {
    if (initialProduct) return;
    const brandName = brands.find((brand) => brand.id === selectedBrandId)?.name;
    if (!brandName || !productName.trim()) return;

    const existingSku = getValues("sku");
    const suffix = existingSku.match(/-(\d+)$/)?.[1] || "001";
    setValue("sku", `${generateProductSkuPrefix(brandName, productName)}${suffix}`, { shouldValidate: true });
    clearErrors("sku");
  }, [brands, clearErrors, getValues, initialProduct, productName, selectedBrandId, setValue]);

  React.useEffect(() => {
    const previousSku = previousParentSku.current;
    fields.forEach((field, index) => {
      const currentSku = getValues(`variants.${index}.sku`);
      const sequence = Number(currentSku.match(/-V(\d+)$/i)?.[1]) || index + 1;
      const previousGeneratedSku = generateVariantSku(previousSku, sequence);
      const emptyParentGeneratedSku = generateVariantSku("", sequence);
      if (currentSku !== previousGeneratedSku && currentSku !== emptyParentGeneratedSku) return;
      const nextSku = generateVariantSku(parentSku, sequence);
      if (currentSku !== nextSku) {
        setValue(`variants.${index}.sku`, nextSku, { shouldDirty: true, shouldValidate: true });
      }
    });
    previousParentSku.current = parentSku;
  }, [fields, getValues, parentSku, setValue]);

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
    const skuPattern = /^[A-Z0-9]{1,3}-[A-Z0-9]{1,3}-\d+$/;
    if ((!initialProduct || values.sku !== initialProduct.sku) && !skuPattern.test(values.sku)) {
      setError("sku", {
        type: "validate",
        message: "Use BRAND-PRODUCT-NUMBER, for example AAS-ATT-001",
      });
      return;
    }

    const firstVariant = values.hasVariants ? values.variants[0] : undefined;
    const payload = {
      ...values,
      expiryDate: values.expiryTracking ? values.expiryDate : undefined,
      individualWeight:
        values.hasVariants || values.individualWeight === ""
          ? undefined
          : Number(values.individualWeight),
      ...(firstVariant
        ? {
            purchasePrice: firstVariant.purchasePrice,
            sellingPrice: firstVariant.sellingPrice,
            mrp: firstVariant.mrp,
          }
        : {}),
      barcode: values.barcode || undefined,
      variants: values.hasVariants
        ? values.variants.map((v, idx) => ({
            id: v.id || undefined,
            sku: v.sku,
            barcode: v.barcode || undefined,
            barcodeType: v.barcodeType,
            size: v.size || undefined,
            individualWeight: v.individualWeight,
            unit: values.unit,
            weightUnit: v.weightUnit,
            gstRate: values.gstRate,
            packQuantity: v.packQuantity || undefined,
            color: v.color || undefined,
            packagingQty: v.packagingQty || undefined,
            purchasePrice: v.purchasePrice,
            sellingPrice: v.sellingPrice,
            mrp: v.mrp,
            currentStock: v.currentStock ?? initialProduct?.variants[idx]?.currentStock ?? 0,
            minStock: values.minStock,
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
        const message = err instanceof Error ? err.message : "Unable to save product";
        const variantSku = message.match(/Variant SKU "([^"]+)" is already in use/i)?.[1];
        if (variantSku) {
          const index = values.variants.findIndex((variant) => variant.sku.toLowerCase() === variantSku.toLowerCase());
          if (index >= 0) {
            setError(`variants.${index}.sku`, { type: "server", message: "This SKU is already in use. Enter a different number." });
          }
        } else if (message.toLowerCase().includes("sku")) {
          setError("sku", { type: "server", message: "This SKU is already in use. Enter a different number." });
        }
        toast.error(message);
      }
      return;
    }

    const res = saveProduct({
      id: initialProduct?.id,
      ...values,
      individualWeight:
        values.hasVariants || values.individualWeight === ""
          ? undefined
          : Number(values.individualWeight),
      barcode: values.barcode || "",
      currentStock: initialProduct?.currentStock,
      variants: values.variants.map((v, idx) => ({
        id: v.id || `VAR-NEW-${idx}-${Date.now()}`,
        productId: initialProduct?.id || "",
        sku: v.sku,
        barcode: v.barcode || "",
        barcodeType: v.barcodeType,
        size: v.size,
        weight: v.individualWeight == null
          ? v.weight
          : v.weightUnit?.trim().toLowerCase() === "bundle"
            ? `${v.individualWeight} per bundle`
            : `${v.individualWeight} ${v.weightUnit}`,
        individualWeight: v.individualWeight ?? null,
        unit: values.unit,
        weightUnit: v.weightUnit,
        gstRate: values.gstRate,
        packQuantity: v.packQuantity,
        color: v.color,
        packagingQty: v.packagingQty,
        purchasePrice: v.purchasePrice,
        sellingPrice: v.sellingPrice,
        mrp: v.mrp,
        currentStock: v.currentStock,
        damagedStock: initialProduct?.variants[idx]?.damagedStock ?? 0,
        expiredStock: initialProduct?.variants[idx]?.expiredStock ?? 0,
        minStock: values.minStock,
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
          <CardHeader className="flex flex-row items-center justify-between gap-4">
            <div>
              <CardTitle>Core Product Details</CardTitle>
              <CardDescription>
                {initialProduct
                  ? `Editing Product ID: ${initialProduct.id}`
                  : "Product ID will be auto-generated upon creation"}
              </CardDescription>
            </div>
            <div className="flex shrink-0 items-center gap-2.5">
              <Switch
                checked={hasVariants}
                onCheckedChange={(val) => {
                  setValue("hasVariants", val);
                  if (val && fields.length === 0) {
                    append({
                      sku: generateVariantSku(watch("sku"), 1),
                      barcode: "",
                      barcodeType: "CODE128",
                      size: "",
                      weight: "",
                      individualWeight: 0,
                      unit: parentUnit,
                      weightUnit: settings.productUnits[0] || parentUnit,
                      packQuantity: 1,
                      color: "",
                      packagingQty: "",
                      purchasePrice: watch("purchasePrice") || 0,
                      sellingPrice: watch("sellingPrice") || 1,
                      mrp: watch("mrp") || 1,
                      currentStock: Number.NaN,
                      status: "ACTIVE",
                    });
                  }
                }}
                label="Has variants"
              />
              <span className="text-sm font-medium whitespace-nowrap">Has Variants</span>
            </div>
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
                {initialProduct ? (
                  <Input
                    {...register("sku", {
                      onChange: () => clearErrors("sku"),
                    })}
                    placeholder="e.g., AAS-ATT-001"
                  />
                ) : (
                  <>
                    <input type="hidden" {...register("sku")} />
                    <div className="flex gap-2">
                      <Input
                        value={parentSku.includes("-") ? parentSku.slice(0, parentSku.lastIndexOf("-") + 1) : ""}
                        readOnly
                        aria-label="Generated SKU prefix"
                        className="font-mono"
                      />
                      <Input
                        value={parentSku.match(/-(\d+)$/)?.[1] ?? ""}
                        onChange={(event) => {
                          const suffix = event.target.value.replace(/\D/g, "");
                          const prefix = parentSku.includes("-")
                            ? parentSku.slice(0, parentSku.lastIndexOf("-") + 1)
                            : "";
                          setValue("sku", `${prefix}${suffix}`, { shouldDirty: true, shouldValidate: true });
                          clearErrors("sku");
                        }}
                        inputMode="numeric"
                        placeholder="001"
                        aria-label="SKU numeric suffix"
                        className="font-mono"
                      />
                    </div>
                  </>
                )}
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

            {!hasVariants && (
            <div className="grid min-w-0 grid-cols-1 gap-5 pt-3 border-t border-border sm:grid-cols-2 xl:grid-cols-4 [&>*]:min-w-0">
              <div className="space-y-2">
                <Label>Purchase Price ({settings.currencySymbol})</Label>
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
            </div>
            )}

            <div className="grid min-w-0 grid-cols-1 gap-5 pt-3 border-t border-border sm:grid-cols-2 xl:grid-cols-4 [&>*]:min-w-0">
              <div className="space-y-2">
                <Label requiredMark htmlFor="product-unit">Unit</Label>
                <Select id="product-unit" {...register("unit")}>
                  {productUnitOptions.map((u) => (
                    <option key={u} value={u}>
                      {unitLabel(u)}
                    </option>
                  ))}
                </Select>
                {errors.unit && (
                  <p className="text-sm font-medium text-destructive">{errors.unit.message}</p>
                )}
              </div>
              {!hasVariants && (
                <div className="space-y-2">
                  <Label htmlFor="product-weight">Weight (optional)</Label>
                  <Input
                    id="product-weight"
                    type="number"
                    min="0.001"
                    step="0.001"
                    placeholder={variantWeightText(parentWeightUnit)}
                    {...register("individualWeight")}
                  />
                  {errors.individualWeight && (
                    <p className="text-sm font-medium text-destructive">
                      {errors.individualWeight.message}
                    </p>
                  )}
                </div>
              )}
              {!hasVariants && (
                <div className="space-y-2">
                  <Label htmlFor="product-weight-unit">Weight Unit</Label>
                  <Select id="product-weight-unit" {...register("weightUnit")}>
                    {weightUnitOptions.map((unit) => (
                      <option key={unit} value={unit}>{unitLabel(unit)}</option>
                    ))}
                  </Select>
                  {errors.weightUnit && (
                    <p className="text-sm font-medium text-destructive">{errors.weightUnit.message}</p>
                  )}
                </div>
              )}
              {!hasVariants && (<div className="space-y-2">
                <Label requiredMark>Opening Stock</Label>
                <Input
                  type="number"
                  step="0.001"
                  {...register("openingStock")}
                />
                {errors.openingStock && (
                  <p className="text-sm font-medium text-destructive">{errors.openingStock.message}</p>
                )}
              </div>)}
              <div className="space-y-2">
                <Label requiredMark>GST Rate (%)</Label>
                <Select {...register("gstRate")}>
                  {!settings.taxRates.includes(parentGstRate) && (
                    <option value={parentGstRate}>{parentGstRate}% GST</option>
                  )}
                  {settings.taxRates.map((rate) => (
                    <option key={rate} value={rate}>{rate}% GST</option>
                  ))}
                </Select>
                {errors.gstRate && <p className="text-sm font-medium text-destructive">{errors.gstRate.message}</p>}
                {hasVariants && <p className="text-xs text-muted-foreground">Applies to all variants.</p>}
              </div>
              <div className="space-y-2">
                <Label requiredMark>Minimum Stock</Label>
                <Input type="number" min="0" step="1" {...register("minStock")} />
                {errors.minStock && <p className="text-sm font-medium text-destructive">{errors.minStock.message}</p>}
                {hasVariants && <p className="text-xs text-muted-foreground">Shared threshold for each variant.</p>}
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
              {(expiryTracking || Boolean(initialProduct)) && (
                <div className="flex items-center gap-3">
                  <Label>Expiry Date</Label>
                  <Input
                    type="date"
                    className="w-48"
                    disabled={!expiryTracking}
                    {...register("expiryDate")}
                  />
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
          {!hasVariants && (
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
          )}
        </div>
      </div>

      {/* Product Variants Section */}
      {hasVariants && (
      <Card className="min-w-0">
        <CardHeader>
          <div>
            <CardTitle>Product Variants (Size, Weight, Colour, Packaging)</CardTitle>
            <CardDescription>
              Enter each variant weight or quantity and select its unit beside the value.
            </CardDescription>
            {errors.variants?.message && (
              <p className="text-sm font-medium text-destructive">{errors.variants.message}</p>
            )}
          </div>
        </CardHeader>

        {hasVariants && (
          <CardContent className="space-y-4">
            {fields.map((field, index) => {
              const weightUnit = watch(`variants.${index}.weightUnit`) || "";
              return <div
                key={field.id}
                className="grid min-w-0 grid-cols-1 gap-4 rounded-md border border-border bg-muted/20 p-4 sm:grid-cols-2 xl:grid-cols-4 [&>*]:min-w-0"
              >
                <div className="space-y-1.5">
                  <Label requiredMark>Variant SKU</Label>
                  <Input {...register(`variants.${index}.sku`)} placeholder={`${parentSku}-V${index + 1}`} />
                  {errors.variants?.[index]?.sku && (
                    <p className="text-sm font-medium text-destructive">{errors.variants[index]?.sku?.message}</p>
                  )}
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
                  <Label requiredMark>Weight / Quantity</Label>
                  <div className="flex min-w-0 gap-2">
                    <Input
                      type="number"
                      min="0.001"
                      step="0.001"
                      {...register(`variants.${index}.individualWeight`)}
                      placeholder={variantWeightText(weightUnit)}
                      className="min-w-0"
                    />
                    <Select
                      {...register(`variants.${index}.weightUnit`)}
                      className="w-32 shrink-0"
                      aria-label="Variant weight unit"
                    >
                      <option value="">Unit</option>
                      {unitOptions.map((unit) => (
                        <option key={unit} value={unit}>{unitLabel(unit)}</option>
                      ))}
                    </Select>
                  </div>
                  {errors.variants?.[index]?.individualWeight && (
                    <p className="text-sm font-medium text-destructive">
                      {errors.variants[index]?.individualWeight?.message}
                    </p>
                  )}
                  {errors.variants?.[index]?.weightUnit && (
                    <p className="text-sm font-medium text-destructive">
                      {errors.variants[index]?.weightUnit?.message}
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label>Colour</Label>
                  <Input {...register(`variants.${index}.color`)} placeholder="Blue" />
                </div>
                <div className="space-y-1.5">
                  <Label>Pack Qty</Label>
                  <Input type="number" step="0.001" {...register(`variants.${index}.packQuantity`)} placeholder="1" />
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
                  {errors.variants?.[index]?.mrp && (
                    <p className="text-sm font-medium text-destructive">
                      {errors.variants[index]?.mrp?.message}
                    </p>
                  )}
                </div>
                <div className="flex min-w-0 items-end gap-2 sm:col-span-2 xl:col-span-4">
                  <div className="space-y-1.5 w-40">
                    <Label requiredMark>Opening Stock ({parentUnit})</Label>
                    <Input type="number" step="0.001" {...register(`variants.${index}.currentStock`)} />
                    {errors.variants?.[index]?.currentStock && (
                      <p className="text-sm font-medium text-destructive">
                        {errors.variants[index]?.currentStock?.message}
                      </p>
                    )}
                  </div>
                  <div className="space-y-1.5 w-40">
                    <Label>Variant Status</Label>
                    <Select {...register(`variants.${index}.status`)}>
                      <option value="ACTIVE">Active</option>
                      <option value="INACTIVE">Inactive</option>
                    </Select>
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
            })}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                append({
                  sku: generateVariantSku(
                    parentSku,
                    fields.reduce((max, _, index) => {
                      const sequence = Number(getValues(`variants.${index}.sku`).match(/-V(\d+)$/i)?.[1]) || index + 1;
                      return Math.max(max, sequence);
                    }, 0) + 1,
                  ),
                  barcode: "",
                  barcodeType: "CODE128",
                  size: "",
                  weight: "",
                  individualWeight: 0,
                  unit: parentUnit,
                  weightUnit: settings.productUnits[0] || parentUnit,
                  color: "",
                  packagingQty: "",
                  purchasePrice: watch("purchasePrice") || 0,
                  sellingPrice: watch("sellingPrice") || 1,
                  mrp: watch("mrp") || 1,
                  currentStock: Number.NaN,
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
      )}

      {hasVariants && (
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
      )}
    </form>
  );
}
