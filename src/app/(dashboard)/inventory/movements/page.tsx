"use client";

import * as React from "react";
import { ColumnDef } from "@tanstack/react-table";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { usePosStore } from "@/store/usePosStore";
import { StockMovement, StockMovementType } from "@/types";
import { formatDateTime } from "@/utils/format";
import { exportToExcel } from "@/utils/export";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { DataTable } from "@/components/shared/DataTable";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";

export default function StockMovementHistoryPage() {
  const stockMovements = usePosStore((s) => s.stockMovements);
  const [typeFilter, setTypeFilter] = React.useState<"ALL" | StockMovementType>("ALL");

  const filtered = React.useMemo(
    () =>
      stockMovements.filter((m) =>
        typeFilter === "ALL" ? true : m.movementType === typeFilter
      ),
    [stockMovements, typeFilter]
  );

  const columns: ColumnDef<StockMovement>[] = [
    {
      accessorKey: "createdAt",
      header: "Date & Time",
      cell: ({ row }) => (
        <span className="text-sm text-muted-foreground">
          {formatDateTime(row.original.createdAt)}
        </span>
      ),
    },
    {
      accessorKey: "productName",
      header: "Product",
      cell: ({ row }) => (
        <div>
          <p className="text-[15px] font-medium">{row.original.productName}</p>
          <p className="font-mono text-xs text-muted-foreground">{row.original.sku}</p>
        </div>
      ),
    },
    {
      accessorKey: "movementType",
      header: "Movement Type",
      cell: ({ row }) => <Badge variant="secondary">{row.original.movementType}</Badge>,
    },
    {
      accessorKey: "previousStock",
      header: "Prev",
      cell: ({ row }) => <span className="tabular-nums text-[15px]">{row.original.previousStock}</span>,
    },
    {
      accessorKey: "addedQty",
      header: "Added (+)",
      cell: ({ row }) => (
        <span className="tabular-nums text-[15px] font-semibold text-emerald-600">
          {row.original.addedQty > 0 ? `+${row.original.addedQty}` : "-"}
        </span>
      ),
    },
    {
      accessorKey: "reducedQty",
      header: "Reduced (-)",
      cell: ({ row }) => (
        <span className="tabular-nums text-[15px] font-semibold text-rose-600">
          {row.original.reducedQty > 0 ? `-${row.original.reducedQty}` : "-"}
        </span>
      ),
    },
    {
      accessorKey: "currentStock",
      header: "Current",
      cell: ({ row }) => (
        <span className="tabular-nums text-[15px] font-bold">{row.original.currentStock}</span>
      ),
    },
    {
      accessorKey: "reference",
      header: "Reference",
      cell: ({ row }) => (
        <div>
          <p className="font-mono text-sm">{row.original.reference}</p>
          {row.original.reason && (
            <p className="max-w-xs truncate text-xs text-muted-foreground">
              {row.original.reason}
            </p>
          )}
        </div>
      ),
    },
    {
      accessorKey: "userName",
      header: "Responsible User",
      cell: ({ row }) => <span className="text-sm">{row.original.userName}</span>,
    },
  ];

  const handleExport = () => {
    exportToExcel(
      filtered.map((m) => ({
        Date: formatDateTime(m.createdAt),
        Product: m.productName,
        SKU: m.sku,
        Type: m.movementType,
        "Previous Stock": m.previousStock,
        "Added Qty": m.addedQty,
        "Reduced Qty": m.reducedQty,
        "Current Stock": m.currentStock,
        Reference: m.reference,
        Reason: m.reason || "",
        User: m.userName,
      })),
      "stock-movement-history",
      "Stock Movements"
    );
    toast.success("Exported stock movements to Excel");
  };

  return (
    <PermissionGuard permission="inventory.view">
      <div className="space-y-5">
        <PageHeader
          title="Stock Movement History"
          description="Complete immutable ledger of opening stock, purchase receipts, POS deductions, returns, and manual adjustments."
          breadcrumbs={[
            { label: "Inventory", href: "/inventory" },
            { label: "Stock Movement History" },
          ]}
          actions={
            <Button variant="outline" size="sm" onClick={handleExport}>
              <Download className="h-3.5 w-3.5" />
              Export Excel
            </Button>
          }
        />

        <DataTable
          columns={columns}
          data={filtered}
          searchPlaceholder="Search by product, SKU, reference, or user..."
          toolbarExtras={
            <Select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as "ALL" | StockMovementType)}
              className="w-48"
            >
              <option value="ALL">All Movement Types</option>
              <option value="OPENING">Opening Stock</option>
              <option value="PURCHASE_IN">Purchase In (+)</option>
              <option value="SALE_OUT">Sale Deduction (-)</option>
              <option value="SALE_CANCEL_IN">Sale Cancel Restore (+)</option>
              <option value="SALES_RETURN_IN">Sales Return (+)</option>
              <option value="MANUAL_ADJUSTMENT">Manual Adjustment</option>
              <option value="DAMAGED_ENTRY">Damaged Entry</option>
              <option value="EXPIRED_ENTRY">Expired Entry</option>
            </Select>
          }
        />
      </div>
    </PermissionGuard>
  );
}
