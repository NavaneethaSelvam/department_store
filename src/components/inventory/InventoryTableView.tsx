"use client";

import * as React from "react";
import Link from "next/link";
import { ColumnDef } from "@tanstack/react-table";
import { AlertTriangle, Download, Plus, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { usePosStore } from "@/store/usePosStore";
import { SellableItem } from "@/types";
import { getSellableItems } from "@/utils/barcode";
import { formatCurrency } from "@/utils/format";
import { exportToExcel } from "@/utils/export";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { DataTable } from "@/components/shared/DataTable";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export function InventoryTableView({
  mode,
}: {
  mode: "ALL" | "LOW" | "OUT" | "DAMAGED" | "EXPIRED";
}) {
  const products = usePosStore((s) => s.products);
  const categories = usePosStore((s) => s.categories);
  const settings = usePosStore((s) => s.settings);
  const cur = settings.currencySymbol;

  const sellables = React.useMemo(() => getSellableItems(products), [products]);

  const filtered = React.useMemo(() => {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() + settings.expiryAlertDays);

    return sellables.filter((item) => {
      if (mode === "LOW") {
        return item.status === "ACTIVE" && item.currentStock > 0 && item.currentStock <= item.minStock;
      }
      if (mode === "OUT") {
        return item.status === "ACTIVE" && item.currentStock === 0;
      }
      if (mode === "DAMAGED") {
        return item.damagedStock > 0;
      }
      if (mode === "EXPIRED") {
        const expiringSoon =
          item.expiryTracking && item.expiryDate && new Date(item.expiryDate) <= cutoff;
        return item.expiredStock > 0 || expiringSoon;
      }
      return true;
    });
  }, [sellables, mode, settings.expiryAlertDays]);

  const titleMap = {
    ALL: "Current Inventory & Stock Levels",
    LOW: "Low Stock Alert Report",
    OUT: "Out of Stock Report",
    DAMAGED: "Damaged / Unsellable Stock",
    EXPIRED: "Expired & Expiring Soon Stock",
  };

  const descMap = {
    ALL: "Real-time sellable stock vs damaged and expired stock across all products and variants.",
    LOW: "Products at or below minimum threshold requiring purchase replenishment.",
    OUT: "Active products with zero sellable stock remaining.",
    DAMAGED: "Unsellable damaged inventory isolated from POS sellable stock.",
    EXPIRED: `Products with expired stock or expiry date within ${settings.expiryAlertDays} days.`,
  };

  const columns: ColumnDef<SellableItem>[] = [
    {
      accessorKey: "name",
      header: "Product / Variant",
      cell: ({ row }) => {
        const cat = categories.find((c) => c.id === row.original.categoryId);
        return (
          <div>
            <p className="font-semibold text-foreground">
              {row.original.name}{" "}
              {row.original.variantLabel && (
                <span className="text-primary">({row.original.variantLabel})</span>
              )}
            </p>
            <p className="text-sm text-muted-foreground">
              {cat?.name} · SKU: <span className="font-mono">{row.original.sku}</span>
            </p>
          </div>
        );
      },
    },
    {
      accessorKey: "currentStock",
      header: "Sellable Stock",
      cell: ({ row }) => {
        const item = row.original;
        const variant =
          item.currentStock === 0
            ? "danger"
            : item.currentStock <= item.minStock
            ? "warning"
            : "success";
        return (
          <Badge variant={variant} className="tabular-nums">
            {item.currentStock} {item.unit}
          </Badge>
        );
      },
    },
    {
      accessorKey: "minStock",
      header: "Min Threshold",
      cell: ({ row }) => <span className="tabular-nums text-[15px]">{row.original.minStock}</span>,
    },
    {
      accessorKey: "damagedStock",
      header: "Damaged",
      cell: ({ row }) => (
        <span className="tabular-nums text-[15px] text-rose-600 font-semibold">
          {row.original.damagedStock}
        </span>
      ),
    },
    {
      accessorKey: "expiredStock",
      header: "Expired / Expiry Date",
      cell: ({ row }) => (
        <div className="text-[15px]">
          <span className="tabular-nums font-medium">{row.original.expiredStock} expired</span>
          {row.original.expiryTracking && row.original.expiryDate && (
            <p className="text-sm text-amber-600 flex items-center gap-1">
              <AlertTriangle className="h-3.5 w-3.5" />
              Exp: {row.original.expiryDate}
            </p>
          )}
        </div>
      ),
    },
    {
      id: "valuation",
      header: "Stock Value (Cost)",
      cell: ({ row }) => (
        <span className="tabular-nums text-[15px] font-semibold">
          {formatCurrency(row.original.currentStock * row.original.purchasePrice, cur)}
        </span>
      ),
    },
  ];

  const handleExport = () => {
    exportToExcel(
      filtered.map((s) => ({
        Product: s.name,
        Variant: s.variantLabel || "",
        SKU: s.sku,
        Barcode: s.barcode,
        "Sellable Stock": s.currentStock,
        "Min Stock": s.minStock,
        "Damaged Stock": s.damagedStock,
        "Expired Stock": s.expiredStock,
        "Expiry Date": s.expiryDate || "",
        "Cost Valuation": s.currentStock * s.purchasePrice,
      })),
      `inventory-${mode.toLowerCase()}`,
      "Inventory"
    );
    toast.success("Exported inventory report to Excel");
  };

  return (
    <PermissionGuard permission="inventory.view">
      <div className="space-y-5">
        <PageHeader
          title={titleMap[mode]}
          description={descMap[mode]}
          breadcrumbs={[{ label: "Inventory", href: "/inventory" }, { label: titleMap[mode] }]}
          actions={
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={handleExport}>
                <Download className="h-3.5 w-3.5" />
                Export Excel
              </Button>
              <Link href="/inventory/adjustments">
                <Button variant="outline" size="sm">
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Adjust Stock
                </Button>
              </Link>
              <Link href="/purchases/new">
                <Button size="sm">
                  <Plus className="h-3.5 w-3.5" />
                  Purchase Stock
                </Button>
              </Link>
            </div>
          }
        />

        <DataTable
          columns={columns}
          data={filtered}
          searchPlaceholder="Search inventory by name, SKU, or barcode..."
        />
      </div>
    </PermissionGuard>
  );
}
