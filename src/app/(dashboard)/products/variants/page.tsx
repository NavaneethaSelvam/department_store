"use client";

import * as React from "react";
import Link from "next/link";
import { ColumnDef } from "@tanstack/react-table";
import { Barcode, Plus } from "lucide-react";
import { usePosStore } from "@/store/usePosStore";
import { SellableItem } from "@/types";
import { getSellableItems } from "@/utils/barcode";
import { formatCurrency } from "@/utils/format";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { DataTable } from "@/components/shared/DataTable";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export default function ProductVariantsPage() {
  const products = usePosStore((s) => s.products);
  const settings = usePosStore((s) => s.settings);
  const cur = settings.currencySymbol;

  const variantItems = React.useMemo(
    () => getSellableItems(products).filter((s) => Boolean(s.variantId)),
    [products]
  );

  const columns: ColumnDef<SellableItem>[] = [
    {
      accessorKey: "name",
      header: "Parent Product",
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-foreground">{row.original.name}</p>
          <p className="text-sm text-primary">{row.original.variantLabel}</p>
        </div>
      ),
    },
    {
      accessorKey: "sku",
      header: "Unique Variant SKU",
      cell: ({ row }) => <span className="font-mono text-sm font-semibold">{row.original.sku}</span>,
    },
    {
      accessorKey: "barcode",
      header: "Unique Barcode",
      cell: ({ row }) => (
        <div className="flex items-center gap-2 font-mono text-sm">
          <Barcode className="h-4 w-4 text-muted-foreground" />
          <span>{row.original.barcode}</span>
          <Badge variant="outline">
            {row.original.barcodeType}
          </Badge>
        </div>
      ),
    },
    {
      accessorKey: "sellingPrice",
      header: "Selling / MRP",
      cell: ({ row }) => (
        <span className="tabular-nums text-[15px]">
          <strong>{formatCurrency(row.original.sellingPrice, cur)}</strong> /{" "}
          {formatCurrency(row.original.mrp, cur)}
        </span>
      ),
    },
    {
      accessorKey: "gstRate",
      header: "GST",
      cell: ({ row }) => <span className="tabular-nums">{row.original.gstRate}%</span>,
    },
    {
      accessorKey: "currentStock",
      header: "Stock",
      cell: ({ row }) => (
        <Badge variant={row.original.currentStock <= row.original.minStock ? "warning" : "success"}>
          {row.original.currentStock} {row.original.unit}
        </Badge>
      ),
    },
    {
      accessorKey: "minStock",
      header: "Minimum Stock",
      cell: ({ row }) => (
        <span className="tabular-nums">{row.original.minStock} {row.original.unit}</span>
      ),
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
  ];

  return (
    <PermissionGuard permission="products.view">
      <div className="space-y-5">
        <PageHeader
          title="Product Variants Registry"
          description="Every sellable product variant (size, weight, color, packaging) with its own unique SKU and barcode."
          breadcrumbs={[
            { label: "Products", href: "/products" },
            { label: "Product Variants" },
          ]}
          actions={
            <Link href="/products/new">
              <Button size="sm">
                <Plus className="h-3.5 w-3.5" />
                Create Product with Variants
              </Button>
            </Link>
          }
        />

        <DataTable
          columns={columns}
          data={variantItems}
          searchPlaceholder="Search variant by product name, SKU, or barcode..."
        />
      </div>
    </PermissionGuard>
  );
}
