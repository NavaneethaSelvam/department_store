"use client";

import * as React from "react";
import { ColumnDef } from "@tanstack/react-table";
import { Download, FileText, Printer } from "lucide-react";
import { toast } from "sonner";
import { format, parseISO, startOfMonth } from "date-fns";
import { usePosStore } from "@/store/usePosStore";
import { formatCurrency, round2 } from "@/utils/format";
import { exportTableToPdf, exportToExcel } from "@/utils/export";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { DataTable } from "@/components/shared/DataTable";
import { TabsBar } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface PurchaseAggRow {
  label: string;
  secondary?: string;
  qtyOrCount: number;
  discount: number;
  gst: number;
  total: number;
  paid: number;
}

export default function PurchaseReportsPage() {
  const purchases = usePosStore((s) => s.purchases);
  const settings = usePosStore((s) => s.settings);
  const cur = settings.currencySymbol;

  const [tab, setTab] = React.useState("daily");
  const [fromDate, setFromDate] = React.useState("");
  const [toDate, setToDate] = React.useState("");

  const received = React.useMemo(() => {
    return purchases.filter((po) => {
      if (po.status !== "RECEIVED") return false;
      if (fromDate && po.purchaseDate < fromDate) return false;
      if (toDate && po.purchaseDate > toDate) return false;
      return true;
    });
  }, [purchases, fromDate, toDate]);

  const rows: PurchaseAggRow[] = React.useMemo(() => {
    const map: Record<string, PurchaseAggRow> = {};
    const add = (
      key: string,
      secondary: string | undefined,
      cnt: number,
      disc: number,
      gst: number,
      tot: number,
      paid: number
    ) => {
      if (!map[key]) {
        map[key] = {
          label: key,
          secondary,
          qtyOrCount: 0,
          discount: 0,
          gst: 0,
          total: 0,
          paid: 0,
        };
      }
      map[key].qtyOrCount += cnt;
      map[key].discount = round2(map[key].discount + disc);
      map[key].gst = round2(map[key].gst + gst);
      map[key].total = round2(map[key].total + tot);
      map[key].paid = round2(map[key].paid + paid);
    };

    for (const po of received) {
      if (tab === "daily") {
        add(po.purchaseDate, undefined, 1, po.discountTotal, po.gstTotal, po.grandTotal, po.paidAmount);
      } else if (tab === "monthly") {
        add(
          format(startOfMonth(parseISO(po.purchaseDate)), "MMM yyyy"),
          undefined,
          1,
          po.discountTotal,
          po.gstTotal,
          po.grandTotal,
          po.paidAmount
        );
      } else if (tab === "supplier") {
        add(po.supplierName, po.supplierId, 1, po.discountTotal, po.gstTotal, po.grandTotal, po.paidAmount);
      } else if (tab === "product") {
        for (const item of po.items) {
          add(item.name, item.sku, item.quantity, item.discountAmount, item.gstAmount, item.lineTotal, item.lineTotal);
        }
      }
    }
    return Object.values(map);
  }, [received, tab]);

  const columns: ColumnDef<PurchaseAggRow>[] = [
    {
      accessorKey: "label",
      header: tab === "product" ? "Product" : tab === "supplier" ? "Supplier" : "Period",
      cell: ({ row }) => (
        <div>
          <p className="font-medium">{row.original.label}</p>
          {row.original.secondary && (
            <p className="font-mono text-[11px] text-muted-foreground">{row.original.secondary}</p>
          )}
        </div>
      ),
    },
    {
      accessorKey: "qtyOrCount",
      header: tab === "product" ? "Units Purchased" : "Orders",
      cell: ({ row }) => <span className="tabular-nums font-semibold">{row.original.qtyOrCount}</span>,
    },
    {
      accessorKey: "discount",
      header: "Discounts",
      cell: ({ row }) => (
        <span className="tabular-nums text-xs">{formatCurrency(row.original.discount, cur)}</span>
      ),
    },
    {
      accessorKey: "gst",
      header: "Input GST",
      cell: ({ row }) => (
        <span className="tabular-nums text-xs">{formatCurrency(row.original.gst, cur)}</span>
      ),
    },
    {
      accessorKey: "total",
      header: "Total Purchase",
      cell: ({ row }) => (
        <span className="tabular-nums font-bold">{formatCurrency(row.original.total, cur)}</span>
      ),
    },
  ];

  return (
    <PermissionGuard permission="reports.purchases">
      <div className="space-y-5">
        <PageHeader
          title="Purchase Reports"
          description="Daily, monthly, supplier-wise, and product-wise purchase history reports."
          breadcrumbs={[{ label: "Reports" }, { label: "Purchase Reports" }]}
          actions={
            <div className="flex flex-wrap gap-2 no-print">
              <Input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="h-9 w-36 text-xs"
              />
              <Input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="h-9 w-36 text-xs"
              />
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  exportToExcel(
                    rows.map((r) => ({
                      Group: r.label,
                      Count: r.qtyOrCount,
                      Discount: r.discount,
                      "Input GST": r.gst,
                      "Total Purchase": r.total,
                    })),
                    `purchase-report-${tab}`,
                    "Purchases"
                  );
                  toast.success("Exported Purchase Report to Excel");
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
                    `Purchase Report (${tab.toUpperCase()})`,
                    `Generated on ${new Date().toLocaleDateString()}`,
                    ["Group", "Count", "Discount", "Input GST", "Total Purchase"],
                    rows.map((r) => [
                      r.label,
                      r.qtyOrCount,
                      formatCurrency(r.discount, "Rs."),
                      formatCurrency(r.gst, "Rs."),
                      formatCurrency(r.total, "Rs."),
                    ]),
                    `purchase-report-${tab}`,
                    settings
                  );
                  toast.success("Exported Purchase Report PDF");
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

        <TabsBar
          activeTab={tab}
          onChange={setTab}
          className="no-print"
          tabs={[
            { id: "daily", label: "Daily Purchases" },
            { id: "monthly", label: "Monthly Purchases" },
            { id: "supplier", label: "Supplier-Wise" },
            { id: "product", label: "Product-Wise History" },
          ]}
        />

        <DataTable columns={columns} data={rows} searchPlaceholder="Filter purchase report..." />
      </div>
    </PermissionGuard>
  );
}
