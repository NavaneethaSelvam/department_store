"use client";

import * as React from "react";
import Link from "next/link";
import { ColumnDef } from "@tanstack/react-table";
import { CheckCircle2, Eye, Plus, Printer } from "lucide-react";
import { toast } from "sonner";
import { usePosStore } from "@/store/usePosStore";
import { PurchaseOrder } from "@/types";
import { formatCurrency, formatDate } from "@/utils/format";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { DataTable } from "@/components/shared/DataTable";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { Modal } from "@/components/ui/dialog";
import { apiRegistry } from "@/services/api/endpoints";
import { DATA_MODE } from "@/services/api/client";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default function PurchaseHistoryPage() {
  const purchases = usePosStore((s) => s.purchases);
  const suppliers = usePosStore((s) => s.suppliers);
  const products = usePosStore((s) => s.products);
  const settings = usePosStore((s) => s.settings);
  const savePurchase = usePosStore((s) => s.savePurchase);
  const hasPermission = usePosStore((s) => s.hasPermission);

  const [supFilter, setSupFilter] = React.useState("ALL");
  const [prodFilter, setProdFilter] = React.useState("ALL");
  const [viewingPo, setViewingPo] = React.useState<PurchaseOrder | null>(null);
  const cur = settings.currencySymbol;

  const filtered = React.useMemo(() => {
    return purchases.filter((p) => {
      if (supFilter !== "ALL" && p.supplierId !== supFilter) return false;
      if (prodFilter !== "ALL" && !p.items.some((i) => i.productId === prodFilter)) return false;
      return true;
    });
  }, [purchases, supFilter, prodFilter]);

  const handleReceiveDraft = async (po: PurchaseOrder) => {
    if (DATA_MODE === "api") {
      try {
        const updated = await apiRegistry.purchases.receive(po.id);
        usePosStore.setState((state) => ({
          purchases: state.purchases.map((item) => (item.id === po.id ? updated : item)),
        }));
        window.dispatchEvent(new Event("pos:refresh-app-data"));
        toast.success(`Received ${po.purchaseNumber} & updated stock!`);
        setViewingPo(null);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Unable to receive purchase");
      }
      return;
    }
    const res = savePurchase({
      id: po.id,
      supplierId: po.supplierId,
      supplierInvoiceNumber: po.supplierInvoiceNumber,
      purchaseDate: po.purchaseDate,
      status: "RECEIVED",
      paidAmount: po.paidAmount,
      notes: po.notes,
      idempotencyKey: `RCV-${po.id}-${Date.now()}`,
      items: po.items.map((i) => ({
        sellableKey: i.sellableKey,
        quantity: i.quantity,
        purchasePrice: i.purchasePrice,
        gstRate: i.gstRate,
        discountAmount: i.discountAmount,
      })),
    });
    if (res.ok) {
      toast.success(`Received ${po.purchaseNumber} & updated stock!`);
      setViewingPo(null);
    } else {
      toast.error(res.error);
    }
  };

  const columns: ColumnDef<PurchaseOrder>[] = [
    {
      accessorKey: "purchaseNumber",
      header: "Purchase No",
      cell: ({ row }) => (
        <div>
          <p className="font-mono text-[15px] font-semibold">{row.original.purchaseNumber}</p>
          <p
            className="max-w-[220px] truncate text-xs text-muted-foreground"
            title={row.original.items.map((item) => item.name).join(", ")}
          >
            Product: {row.original.items.map((item) => item.name).join(", ")}
          </p>
          <p className="text-sm text-muted-foreground">
            Inv: {row.original.supplierInvoiceNumber}
          </p>
        </div>
      ),
    },
    {
      accessorKey: "purchaseDate",
      header: "Date",
      cell: ({ row }) => <span className="text-sm">{formatDate(row.original.purchaseDate)}</span>,
    },
    {
      accessorKey: "supplierName",
      header: "Supplier",
    },
    {
      accessorKey: "grandTotal",
      header: "Total Amount",
      cell: ({ row }) => (
        <span className="font-semibold tabular-nums">
          {formatCurrency(row.original.grandTotal, cur)}
        </span>
      ),
    },
    {
      accessorKey: "paymentStatus",
      header: "Payment",
      cell: ({ row }) => (
        <Badge
          variant={
            row.original.paymentStatus === "PAID"
              ? "success"
              : row.original.paymentStatus === "PARTIAL"
              ? "warning"
              : "danger"
          }
        >
          {row.original.paymentStatus}
        </Badge>
      ),
    },
    {
      accessorKey: "status",
      header: "Receipt Status",
      cell: ({ row }) => (
        <Badge variant={row.original.status === "RECEIVED" ? "success" : "secondary"}>
          {row.original.status}
        </Badge>
      ),
    },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="xs" onClick={() => setViewingPo(row.original)}>
            <Eye className="h-3.5 w-3.5" />
            Details
          </Button>
          {row.original.status === "DRAFT" && hasPermission("purchases.create") && (
            <Button size="xs" variant="success" onClick={() => handleReceiveDraft(row.original)}>
              <CheckCircle2 className="h-3.5 w-3.5" />
              Receive
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <PermissionGuard permission="purchases.view">
      <div className="space-y-5">
        <PageHeader
          title="Purchase History"
          description="Track supplier purchase receipts, draft purchase entries, and input GST."
          breadcrumbs={[{ label: "Purchases" }, { label: "Purchase History" }]}
          actions={
            <div className="flex gap-2">
              <Link href="/purchases/payments">
                <Button variant="outline" size="sm">
                  Supplier Payments
                </Button>
              </Link>
              {hasPermission("purchases.create") && (
                <Link href="/purchases/new">
                  <Button size="sm">
                    <Plus className="h-3.5 w-3.5" />
                    New Purchase Entry
                  </Button>
                </Link>
              )}
            </div>
          }
        />

        <DataTable
          columns={columns}
          data={filtered}
          searchPlaceholder="Search purchase no, invoice no, or supplier..."
          toolbarExtras={
            <div className="flex flex-wrap gap-2">
              <Select
                value={supFilter}
                onChange={(e) => setSupFilter(e.target.value)}
                className="w-48"
              >
                <option value="ALL">All Suppliers</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
              <Select
                value={prodFilter}
                onChange={(e) => setProdFilter(e.target.value)}
                className="w-48"
              >
                <option value="ALL">All Products</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
          }
        />

        <Modal
          open={Boolean(viewingPo)}
          onClose={() => setViewingPo(null)}
          title={`Purchase Order — ${viewingPo?.purchaseNumber || ""}`}
          description={`Supplier: ${viewingPo?.supplierName || ""} · Invoice: ${viewingPo?.supplierInvoiceNumber || ""}`}
          size="lg"
          footer={
            <div className="flex gap-2">
              <Link href="/barcode/bulk">
                <Button variant="outline" size="sm">
                  <Printer className="h-3.5 w-3.5" />
                  Print Labels
                </Button>
              </Link>
              <Button size="sm" onClick={() => setViewingPo(null)}>
                Close
              </Button>
            </div>
          }
        >
          {viewingPo && (
            <div className="space-y-4">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead>Qty</TableHead>
                    <TableHead className="text-right">Cost</TableHead>
                    <TableHead className="text-right">GST</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
              <TableBody>
                {viewingPo.items.map((item) => (
                  <TableRow key={item.sellableKey}>
                    <TableCell>
                      <p className="text-[15px] font-medium">{item.name}</p>
                      <p className="font-mono text-xs text-muted-foreground">{item.sku}</p>
                    </TableCell>
                    <TableCell className="tabular-nums text-[15px]">{item.quantity}</TableCell>
                    <TableCell className="text-right tabular-nums text-[15px]">
                      {formatCurrency(item.purchasePrice, cur)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-sm">
                      {item.gstRate}% ({formatCurrency(item.gstAmount, cur)})
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums text-[15px]">
                      {formatCurrency(item.lineTotal, cur)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            <div className="flex justify-between rounded-md bg-muted/40 p-4 text-[15px] tabular-nums">
                <span>
                  Paid: <strong>{formatCurrency(viewingPo.paidAmount, cur)}</strong> · Pending:{" "}
                  <strong>{formatCurrency(viewingPo.grandTotal - viewingPo.paidAmount, cur)}</strong>
                </span>
                <span>
                  Grand Total: <strong>{formatCurrency(viewingPo.grandTotal, cur)}</strong>
                </span>
              </div>
            </div>
          )}
        </Modal>
      </div>
    </PermissionGuard>
  );
}
