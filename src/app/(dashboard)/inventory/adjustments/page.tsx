"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { usePosStore } from "@/store/usePosStore";
import { stockAdjustmentSchema } from "@/schemas";
import { getSellableItems } from "@/utils/barcode";
import { formatDateTime } from "@/utils/format";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { apiRegistry } from "@/services/api/endpoints";
import { DATA_MODE } from "@/services/api/client";

type AdjForm = z.infer<typeof stockAdjustmentSchema>;

export default function StockAdjustmentsPage() {
  const products = usePosStore((s) => s.products);
  const stockMovements = usePosStore((s) => s.stockMovements);
  const adjustStock = usePosStore((s) => s.adjustStock);

  const sellables = React.useMemo(() => getSellableItems(products), [products]);

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors },
  } = useForm<AdjForm>({
    resolver: zodResolver(stockAdjustmentSchema),
    defaultValues: {
      sellableKey: sellables[0]?.key || "",
      adjustmentType: "ADD",
      quantity: 1,
      reason: "",
    },
  });

  const selectedKey = watch("sellableKey");
  const selectedItem = sellables.find((s) => s.key === selectedKey);

  const recentAdjustments = React.useMemo(
    () =>
      stockMovements
        .filter((m) =>
          ["MANUAL_ADJUSTMENT", "DAMAGED_ENTRY", "EXPIRED_ENTRY"].includes(m.movementType)
        )
        .slice(0, 10),
    [stockMovements]
  );

  const onSubmit = async (values: AdjForm) => {
    if (DATA_MODE === "api") {
      const typeMap = {
        ADD: "INCREASE",
        REDUCE: "DECREASE",
        DAMAGED: "DAMAGED",
        EXPIRED: "EXPIRED",
      } as const;
      try {
        const res = await apiRegistry.inventory.adjust({
          sellableKey: values.sellableKey,
          type: typeMap[values.adjustmentType],
          quantity: Number(values.quantity),
          reason: values.reason.trim(),
          idempotencyKey: `ADJ-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        });
        usePosStore.setState((state) => ({
          stockMovements: [res.movement, ...state.stockMovements],
        }));
        window.dispatchEvent(new Event("pos:refresh-app-data"));
        toast.success("Stock adjustment recorded and audit logged");
        reset({ ...values, quantity: 1, reason: "" });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Unable to adjust stock");
      }
      return;
    }
    const res = adjustStock(values);
    if (res.ok) {
      toast.success("Stock adjustment recorded and audit logged");
      reset({ ...values, quantity: 1, reason: "" });
    } else {
      toast.error(res.error);
    }
  };

  return (
    <PermissionGuard permission="inventory.adjust">
      <div className="space-y-5">
        <PageHeader
          title="Stock Adjustments, Damaged & Expired Entries"
          description="Every manual adjustment requires a documented reason and logs the responsible staff member."
          breadcrumbs={[
            { label: "Inventory", href: "/inventory" },
            { label: "Stock Adjustments" },
          ]}
        />

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Record Stock Adjustment</CardTitle>
              <CardDescription>
                Damaged &amp; Expired deductions move quantities out of sellable stock into isolated tracking buckets.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                <div className="space-y-2">
                  <Label requiredMark>Product / Variant</Label>
                  <Select {...register("sellableKey")}>
                    {sellables.map((s) => (
                      <option key={s.key} value={s.key}>
                        {s.name} {s.variantLabel ? `(${s.variantLabel})` : ""} — Stock:{" "}
                        {s.currentStock} {s.unit}
                      </option>
                    ))}
                  </Select>
                  {errors.sellableKey && (
                    <p className="text-sm font-medium text-destructive">{errors.sellableKey.message}</p>
                  )}
                </div>

                {selectedItem && (
                  <div className="grid grid-cols-3 gap-3 rounded-md border border-border bg-muted/30 p-3.5 text-[15px]">
                    <div>
                      <span className="text-muted-foreground">Sellable:</span>{" "}
                      <strong>{selectedItem.currentStock}</strong>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Damaged:</span>{" "}
                      <strong className="text-rose-600">{selectedItem.damagedStock}</strong>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Expired:</span>{" "}
                      <strong className="text-amber-600">{selectedItem.expiredStock}</strong>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label requiredMark>Adjustment Type</Label>
                    <Select {...register("adjustmentType")}>
                      <option value="ADD">Add Stock (Audit Surplus)</option>
                      <option value="REDUCE">Reduce Stock (Shrinkage / Loss)</option>
                      <option value="DAMAGED">Mark as Damaged Stock</option>
                      <option value="EXPIRED">Mark as Expired Stock</option>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label requiredMark>Quantity</Label>
                    <Input type="number" min={1} {...register("quantity")} />
                    {errors.quantity && (
                      <p className="text-sm font-medium text-destructive">{errors.quantity.message}</p>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label requiredMark>Adjustment Reason</Label>
                  <Textarea
                    {...register("reason")}
                    placeholder="Mandatory reason for stock audit trail..."
                  />
                  {errors.reason && (
                    <p className="text-sm font-medium text-destructive">{errors.reason.message}</p>
                  )}
                </div>

                <Button type="submit" size="lg" className="w-full">
                  <CheckCircle2 className="h-4 w-4" />
                  Apply Stock Adjustment
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Recent Stock Adjustments</CardTitle>
            </CardHeader>
            <CardContent className="max-h-[480px] space-y-3 overflow-y-auto">
              {recentAdjustments.map((m) => (
                <div key={m.id} className="space-y-1.5 rounded-md border border-border p-3.5 text-sm">
                  <div className="flex items-center justify-between">
                    <Badge variant="secondary">{m.movementType}</Badge>
                    <span className="text-xs text-muted-foreground">
                      {formatDateTime(m.createdAt)}
                    </span>
                  </div>
                  <p className="text-[15px] font-semibold">
                    {m.productName} ({m.sku})
                  </p>
                  <p>
                    Prev: {m.previousStock} ·{" "}
                    <span className={m.addedQty > 0 ? "text-emerald-600 font-bold" : "text-rose-600 font-bold"}>
                      {m.addedQty > 0 ? `+${m.addedQty}` : `-${m.reducedQty}`}
                    </span>{" "}
                    → New Sellable: {m.currentStock}
                  </p>
                  <p className="text-muted-foreground">
                    By {m.userName} {m.reason ? `— ${m.reason}` : ""}
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </PermissionGuard>
  );
}
