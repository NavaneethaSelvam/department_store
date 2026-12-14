"use client";

import * as React from "react";
import { ColumnDef } from "@tanstack/react-table";
import { Boxes, Download, FileText, Printer } from "lucide-react";
import { toast } from "sonner";
import { usePosStore } from "@/store/usePosStore";
import { SellableItem, StockMovement } from "@/types";
import { getSellableItems } from "@/utils/barcode";
import { formatCurrency, formatDateTime, round2 } from "@/utils/format";
import { exportTableToPdf, exportToExcel } from "@/utils/export";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { DataTable } from "@/components/shared/DataTable";
import { StatCard } from "@/components/shared/StatCard";
import { TabsBar } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { apiRegistry } from "@/services/api/endpoints";
import { DATA_MODE } from "@/services/api/client";

export default function InventoryReportsPage() {
  const products = usePosStore((s) => s.products);
  const stockMovements = usePosStore((s) => s.stockMovements);
  const settings = usePosStore((s) => s.settings);
  const cur = settings.currencySymbol;

  const [tab, setTab] = React.useState("current");
  const [apiStock, setApiStock] = React.useState<SellableItem[] | null>(null);
  const [apiMovements, setApiMovements] = React.useState<StockMovement[] | null>(null);
  const [apiSummary, setApiSummary] = React.useState<Record<string, number> | null>(null);

  React.useEffect(() => {
    if (DATA_MODE !== "api") return;
    let cancelled = false;
    const effectiveTab = tab === "valuation" ? "current" : tab;
    apiRegistry.reports
      .inventory({ tab: effectiveTab, limit: 500 })
      .then((res) => {
        if (cancelled) return;
        setApiSummary((res.summary as Record<string, number>) ?? null);
        if (effectiveTab === "movements") {
          setApiMovements(
            (res.items || []).map((r: Record<string, any>) => ({
              id: String(r.id),
              productId: String(r.productId ?? ""),
              variantId: undefined,
              sellableKey: String(r.sellableKey ?? ""),
              productName: String(r.productName ?? ""),
              sku: String(r.sku ?? ""),
              movementType: String(r.movementType ?? "MANUAL_ADJUSTMENT") as StockMovement["movementType"],
              previousStock: Number(r.previousStock ?? 0),
              addedQty: Number(r.addedQty ?? 0),
              reducedQty: Number(r.reducedQty ?? 0),
              currentStock: Number(r.currentStock ?? 0),
              reference: String(r.reference ?? ""),
              reason: r.reason ? String(r.reason) : undefined,
              userId: "",
              userName: String(r.userName ?? ""),
              createdAt: String(r.createdAt ?? ""),
            }))
          );
        } else {
          setApiStock(
            (res.items || []).map((r: Record<string, any>) => ({
              key: String(r.sellableKey ?? ""),
              productId: String(r.productId ?? ""),
              variantId: r.variantId ? String(r.variantId) : undefined,
              name: String(r.productName ?? ""),
              categoryId: "",
              brandId: "",
              hsnCode: "",
              sku: String(r.sku ?? ""),
              barcode: String(r.barcode ?? ""),
              barcodeType: "CODE128",
              purchasePrice: Number(r.purchasePrice ?? 0),
              sellingPrice: Number(r.sellingPrice ?? 0),
              mrp: Number(r.sellingPrice ?? 0),
              gstRate: 0,
              unit: String(r.unit ?? "PCS"),
              currentStock: Number(r.currentStock ?? 0),
              damagedStock: Number(r.damagedStock ?? 0),
              expiredStock: Number(r.expiredStock ?? 0),
              minStock: Number(r.minStock ?? 0),
              status: "ACTIVE",
              expiryTracking: false,
            }))
          );
        }
      })
      .catch((err) => {
        if (!cancelled) toast.error(err instanceof Error ? err.message : "Unable to load inventory report");
      });
    return () => {
      cancelled = true;
    };
  }, [tab]);

  const sellables = React.useMemo(() => getSellableItems(products), [products]);

  const filteredItems = React.useMemo(() => {
    if (DATA_MODE === "api" && apiStock) return apiStock;
    if (tab === "low") {
      return sellables.filter((s) => s.currentStock > 0 && s.currentStock <= s.minStock);
    }
    if (tab === "out") {
      return sellables.filter((s) => s.currentStock === 0);
    }
    if (tab === "damaged") {
      return sellables.filter((s) => s.damagedStock > 0);
    }
    return sellables;
  }, [apiStock, sellables, tab]);

  const totalCostValuation =
    DATA_MODE === "api" && apiSummary
      ? Number(apiSummary.stockValueCost ?? 0)
      : round2(sellables.reduce((s, i) => s + i.currentStock * i.purchasePrice, 0));
  const totalRetailValuation =
    DATA_MODE === "api" && apiSummary
      ? Number(apiSummary.stockValueSelling ?? 0)
      : round2(sellables.reduce((s, i) => s + i.currentStock * i.sellingPrice, 0));

  const columns: ColumnDef<SellableItem>[] = [
    {
      accessorKey: "name",
      header: "Product",
      cell: ({ row }) => (
        <div>
          <p className="font-medium">
            {row.original.name} {row.original.variantLabel ? `(${row.original.variantLabel})` : ""}
          </p>
          <p className="font-mono text-[11px] text-muted-foreground">{row.original.sku}</p>
        </div>
      ),
    },
    {
      accessorKey: "currentStock",
      header: "Sellable Qty",
      cell: ({ row }) => (
        <Badge
          variant={
            row.original.currentStock === 0
              ? "danger"
              : row.original.currentStock <= row.original.minStock
              ? "warning"
              : "success"
          }
        >
          {row.original.currentStock} {row.original.unit}
        </Badge>
      ),
    },
    {
      accessorKey: "damagedStock",
      header: "Damaged Qty",
      cell: ({ row }) => <span className="tabular-nums text-xs">{row.original.damagedStock}</span>,
    },
    {
      accessorKey: "purchasePrice",
      header: "Unit Cost",
      cell: ({ row }) => (
        <span className="tabular-nums text-xs">
          {formatCurrency(row.original.purchasePrice, cur)}
        </span>
      ),
    },
    {
      id: "costVal",
      header: "Cost Valuation",
      cell: ({ row }) => (
        <span className="tabular-nums font-semibold text-xs">
          {formatCurrency(row.original.currentStock * row.original.purchasePrice, cur)}
        </span>
      ),
    },
    {
      id: "retailVal",
      header: "Retail Valuation",
      cell: ({ row }) => (
        <span className="tabular-nums font-semibold text-xs text-primary">
          {formatCurrency(row.original.currentStock * row.original.sellingPrice, cur)}
        </span>
      ),
    },
  ];

  return (
    <PermissionGuard permission="reports.inventory">
      <div className="space-y-5">
        <PageHeader
          title="Inventory & Stock Valuation Reports"
          description={`Valuation method: ${settings.costValuationMethod} · Current, low stock, out of stock, damaged stock, and movement logs.`}
          breadcrumbs={[{ label: "Reports" }, { label: "Inventory Reports" }]}
          actions={
            <div className="flex flex-wrap gap-2 no-print">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  exportToExcel(
                    filteredItems.map((i) => ({
                      Product: i.name,
                      Variant: i.variantLabel || "",
                      SKU: i.sku,
                      "Sellable Qty": i.currentStock,
                      "Damaged Qty": i.damagedStock,
                      "Unit Cost": i.purchasePrice,
                      "Cost Valuation": i.currentStock * i.purchasePrice,
                      "Retail Valuation": i.currentStock * i.sellingPrice,
                    })),
                    `inventory-report-${tab}`,
                    "Inventory Report"
                  );
                  toast.success("Exported Inventory Report to Excel");
                }}
              >
                <Download className="h-3.5 w-3.5" />
                Excel
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  exportTableToPdf(
                    `Inventory Report (${tab.toUpperCase()})`,
                    `Cost Valuation: ${formatCurrency(totalCostValuation, "Rs.")}`,
                    ["Product", "SKU", "Qty", "Damaged", "Cost Value", "Retail Value"],
                    filteredItems.map((i) => [
                      i.name,
                      i.sku,
                      i.currentStock,
                      i.damagedStock,
                      formatCurrency(i.currentStock * i.purchasePrice, "Rs."),
                      formatCurrency(i.currentStock * i.sellingPrice, "Rs."),
                    ]),
                    `inventory-report-${tab}`,
                    settings
                  );
                  toast.success("Exported Inventory Report PDF");
                }}
              >
                <FileText className="h-3.5 w-3.5" />
                PDF
              </Button>
              <Button variant="outline" size="sm" onClick={() => window.print()}>
                <Printer className="h-3.5 w-3.5" />
                Print
              </Button>
            </div>
          }
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard
            title="Total Stock Valuation (Cost)"
            value={formatCurrency(totalCostValuation, cur)}
            subtitle={`Method: ${settings.costValuationMethod}`}
            icon={<Boxes className="h-5 w-5" />}
          />
          <StatCard
            title="Total Retail Stock Value"
            value={formatCurrency(totalRetailValuation, cur)}
            subtitle="Expected revenue at selling price"
            icon={<Boxes className="h-5 w-5" />}
            tone="emerald"
          />
          <StatCard
            title="Potential Margin in Stock"
            value={formatCurrency(round2(totalRetailValuation - totalCostValuation), cur)}
            icon={<Boxes className="h-5 w-5" />}
            tone="blue"
          />
        </div>

        <TabsBar
          activeTab={tab}
          onChange={setTab}
          className="no-print"
          tabs={[
            { id: "current", label: "Current Stock" },
            { id: "valuation", label: "Stock Valuation" },
            { id: "low", label: "Low Stock" },
            { id: "out", label: "Out of Stock" },
            { id: "damaged", label: "Damaged Stock" },
            { id: "movements", label: "Movement History" },
          ]}
        />

        {tab === "movements" ? (
          <DataTable
            columns={[
              {
                accessorKey: "createdAt",
                header: "Date",
                cell: ({ row }) => formatDateTime(row.original.createdAt),
              },
              { accessorKey: "productName", header: "Product" },
              { accessorKey: "movementType", header: "Type" },
              { accessorKey: "addedQty", header: "In (+)" },
              { accessorKey: "reducedQty", header: "Out (-)" },
              { accessorKey: "currentStock", header: "Balance" },
              { accessorKey: "reference", header: "Reference" },
              { accessorKey: "userName", header: "User" },
            ]}
            data={DATA_MODE === "api" && apiMovements ? apiMovements : stockMovements}
            searchPlaceholder="Search movements..."
          />
        ) : (
          <DataTable
            columns={columns}
            data={filteredItems}
            searchPlaceholder="Search inventory report..."
          />
        )}
      </div>
    </PermissionGuard>
  );
}
