"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { Ban } from "lucide-react";
import { toast } from "sonner";
import { usePosStore } from "@/store/usePosStore";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { InvoiceViewer } from "@/components/invoices/InvoiceViewer";
import { ManagerAuthModal } from "@/components/shared/ConfirmDialog";
import { EmptyState } from "@/components/shared/EmptyState";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

function InvoiceDetailsContent() {
  const searchParams = useSearchParams();
  const invParam = searchParams.get("invoice");

  const invoices = usePosStore((s) => s.invoices);
  const hasPermission = usePosStore((s) => s.hasPermission);
  const cancelInvoice = usePosStore((s) => s.cancelInvoice);

  const [selectedInvNum, setSelectedInvNum] = React.useState(
    invParam || invoices[0]?.invoiceNumber || ""
  );
  const [cancelOpen, setCancelOpen] = React.useState(false);

  React.useEffect(() => {
    if (invParam) setSelectedInvNum(invParam);
  }, [invParam]);

  const invoice = invoices.find((i) => i.invoiceNumber === selectedInvNum) || invoices[0];

  return (
    <div className="space-y-5">
      <PageHeader
        title="GST Invoice Details"
        description="Inspect line-by-line HSN/SAC tax breakup, print A4 or thermal receipts, or cancel with authorization."
        breadcrumbs={[
          { label: "GST Invoices", href: "/gst" },
          { label: "Invoice Details" },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2 no-print">
            <Select
              value={invoice?.invoiceNumber || ""}
              onChange={(e) => setSelectedInvNum(e.target.value)}
              className="w-72 font-mono text-sm"
            >
              {invoices.map((inv) => (
                <option key={inv.id} value={inv.invoiceNumber}>
                  {inv.invoiceNumber} — {inv.customerName}
                </option>
              ))}
            </Select>
            {invoice?.status === "COMPLETED" && hasPermission("invoices.cancel") && (
              <Button variant="danger" size="sm" onClick={() => setCancelOpen(true)}>
                <Ban className="h-3.5 w-3.5" />
                Cancel Invoice
              </Button>
            )}
          </div>
        }
      />

      {!invoice ? (
        <EmptyState title="No Invoices Available" description="Complete a POS sale to inspect GST invoice details." />
      ) : (
        <Card>
          <CardContent className="p-5">
            <InvoiceViewer invoice={invoice} isDuplicate={invoice.reprintCount > 0} />
          </CardContent>
        </Card>
      )}

      {invoice && (
        <ManagerAuthModal
          open={cancelOpen}
          onClose={() => setCancelOpen(false)}
          onAuthorized={(authorizer, reason) => {
            const res = cancelInvoice(invoice.id, reason, authorizer);
            if (res.ok) toast.success(`Cancelled ${invoice.invoiceNumber} and restored stock`);
            else toast.error(res.error);
          }}
          title={`Cancel Invoice ${invoice.invoiceNumber}`}
          description="Cancelling a completed invoice reverses stock deductions and records an immutable audit trail."
        />
      )}
    </div>
  );
}

export default function InvoiceDetailsPage() {
  return (
    <PermissionGuard permission="invoices.view">
      <React.Suspense fallback={<div className="p-6 text-base text-muted-foreground">Loading invoice details...</div>}>
        <InvoiceDetailsContent />
      </React.Suspense>
    </PermissionGuard>
  );
}
