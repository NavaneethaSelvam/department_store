"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Play, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { usePosStore } from "@/store/usePosStore";
import { HeldBill } from "@/types";
import { formatCurrency, formatDateTime } from "@/utils/format";
import { calculateCartTotals } from "@/utils/gst";
import { DATA_MODE } from "@/services/api/client";
import { apiRegistry } from "@/services/api/endpoints";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { EmptyState } from "@/components/shared/EmptyState";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import Link from "next/link";

export default function HeldBillsPage() {
  const router = useRouter();
  const mockHeldBills = usePosStore((s) => s.heldBills);
  const settings = usePosStore((s) => s.settings);
  const resumeHeldBill = usePosStore((s) => s.resumeHeldBill);
  const deleteHeldBill = usePosStore((s) => s.deleteHeldBill);
  const cur = settings.currencySymbol;

  const [apiHeldBills, setApiHeldBills] = React.useState<HeldBill[]>([]);
  const [loading, setLoading] = React.useState(DATA_MODE === "api");

  const loadHeldBills = React.useCallback(async () => {
    if (DATA_MODE !== "api") return;
    setLoading(true);
    try {
      const list = await apiRegistry.pos.heldBills.list();
      setApiHeldBills(list);
      usePosStore.setState({ heldBills: list });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to load held bills");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadHeldBills();
  }, [loadHeldBills]);

  const heldBills = DATA_MODE === "api" ? apiHeldBills : mockHeldBills;

  const handleResume = async (id: string) => {
    if (DATA_MODE === "api") {
      try {
        const bill = await apiRegistry.pos.heldBills.resume(id);
        usePosStore.setState({
          posCart: bill.items,
          posCustomerId: bill.customerId ?? null,
          posBillDiscountType: bill.billDiscountType,
          posBillDiscountValue: bill.billDiscountValue,
          posIsInterState: bill.isInterState,
        });
        toast.success("Held bill restored to POS billing cart");
        router.push("/pos");
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Unable to resume held bill");
      }
      return;
    }

    const res = resumeHeldBill(id);
    if (res.ok) {
      toast.success("Held bill restored to POS billing cart");
      router.push("/pos");
    } else {
      toast.error(res.error);
    }
  };

  const handleDiscard = async (id: string) => {
    if (DATA_MODE === "api") {
      try {
        await apiRegistry.pos.heldBills.discard(id);
        toast.info("Held bill discarded");
        await loadHeldBills();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Unable to discard held bill");
      }
      return;
    }
    deleteHeldBill(id);
    toast.info("Held bill discarded");
  };

  return (
    <PermissionGuard permission="pos.access">
      <div className="space-y-5">
        <PageHeader
          title="Held Bills"
          description="Resume suspended customer carts into the POS terminal. Stock is never deducted while a bill is held."
          breadcrumbs={[{ label: "POS Billing", href: "/pos" }, { label: "Held Bills" }]}
          actions={
            <Link href="/pos">
              <Button size="sm">
                <Plus className="h-3.5 w-3.5" />
                New Sale
              </Button>
            </Link>
          }
        />

        {loading && heldBills.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center text-sm text-muted-foreground">
              Loading held bills...
            </CardContent>
          </Card>
        ) : heldBills.length === 0 ? (
          <EmptyState
            title="No Held Bills"
            description="Bills suspended during checkout using 'Hold Bill' appear here for resumption."
            action={
              <Link href="/pos">
                <Button size="sm">Go to POS Billing</Button>
              </Link>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {heldBills.map((bill) => {
              const totals = calculateCartTotals(
                bill.items,
                bill.billDiscountType,
                bill.billDiscountValue,
                bill.isInterState,
                settings.discountSettings
              );
              return (
                <Card key={bill.id}>
                  <CardHeader>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <CardTitle>{bill.label}</CardTitle>
                        <CardDescription>
                          {bill.customerName} · Held by {bill.heldBy}
                        </CardDescription>
                      </div>
                      <Badge variant="warning">Held</Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3 text-[15px]">
                    <p className="text-sm text-muted-foreground">{formatDateTime(bill.heldAt)}</p>
                    <div className="space-y-1.5 rounded-md border border-border p-3">
                      {bill.items.map((item) => (
                        <div key={item.sellableKey} className="flex justify-between">
                          <span className="truncate pr-2">
                            {item.quantity} × {item.name}
                          </span>
                          <span className="font-semibold tabular-nums">
                            {formatCurrency(item.unitPrice * item.quantity, cur)}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="flex items-center justify-between font-bold text-base">
                      <span>Estimated Total</span>
                      <span className="tabular-nums">{formatCurrency(totals.grandTotal, cur)}</span>
                    </div>
                    <div className="flex gap-2 pt-1">
                      <Button
                        size="sm"
                        className="flex-1"
                        onClick={() => void handleResume(bill.id)}
                      >
                        <Play className="h-3.5 w-3.5" />
                        Resume in POS
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void handleDiscard(bill.id)}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </PermissionGuard>
  );
}
