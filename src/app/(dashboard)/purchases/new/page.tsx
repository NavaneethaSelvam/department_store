"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  CheckCircle2,
  PackagePlus,
  Plus,
  Printer,
  Save,
  Trash2,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import { usePosStore } from "@/store/usePosStore";
import { PurchaseOrder } from "@/types";
import { getSellableItems } from "@/utils/barcode";
import { formatCurrency, round2 } from "@/utils/format";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { ProductForm } from "@/components/products/ProductForm";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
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

interface DraftLine {
  sellableKey: string;
  quantity: number;
  purchasePrice: number;
  gstRate: number;
  discountAmount: number;
}

export default function PurchaseEntryPage() {
  const router = useRouter();
  const suppliers = usePosStore((s) => s.suppliers);
  const products = usePosStore((s) => s.products);
  const settings = usePosStore((s) => s.settings);
  const saveSupplier = usePosStore((s) => s.saveSupplier);
  const savePurchase = usePosStore((s) => s.savePurchase);

  const cur = settings.currencySymbol;
  const activeSuppliers = React.useMemo(
    () => suppliers.filter((s) => s.status === "ACTIVE"),
    [suppliers]
  );
  const sellables = React.useMemo(() => getSellableItems(products), [products]);

  const [supplierId, setSupplierId] = React.useState(activeSuppliers[0]?.id || "");
  const [supplierInvoiceNumber, setSupplierInvoiceNumber] = React.useState("");
  const [purchaseDate, setPurchaseDate] = React.useState(
    new Date().toISOString().split("T")[0]
  );
  const [paidAmount, setPaidAmount] = React.useState<number>(0);
  const [notes, setNotes] = React.useState("");
  const [lines, setLines] = React.useState<DraftLine[]>([]);
  const [selectedAddKey, setSelectedAddKey] = React.useState(sellables[0]?.key || "");
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  // Modals
  const [newProductOpen, setNewProductOpen] = React.useState(false);
  const [newSupplierOpen, setNewSupplierOpen] = React.useState(false);
  const [completedPo, setCompletedPo] = React.useState<PurchaseOrder | null>(null);

  // Quick Supplier Form
  const [supName, setSupName] = React.useState("");
  const [supContact, setSupContact] = React.useState("");
  const [supMobile, setSupMobile] = React.useState("");
  const [supAddress, setSupAddress] = React.useState("");
  const [supGstin, setSupGstin] = React.useState("");

  const addLineItem = (keyToAdd: string) => {
    const item = sellables.find((s) => s.key === keyToAdd);
    if (!item) return;
    setLines((prev) => {
      const existing = prev.find((l) => l.sellableKey === keyToAdd);
      if (existing) {
        return prev.map((l) =>
          l.sellableKey === keyToAdd ? { ...l, quantity: l.quantity + 1 } : l
        );
      }
      return [
        ...prev,
        {
          sellableKey: item.key,
          quantity: 10,
          purchasePrice: item.purchasePrice,
          gstRate: item.gstRate,
          discountAmount: 0,
        },
      ];
    });
  };

  const totals = React.useMemo(() => {
    let subtotal = 0;
    let discountTotal = 0;
    let gstTotal = 0;
    for (const l of lines) {
      const gross = round2(l.quantity * l.purchasePrice);
      const disc = round2(Math.min(gross, Math.max(0, l.discountAmount)));
      const taxable = round2(gross - disc);
      const gst = round2((taxable * l.gstRate) / 100);
      subtotal += gross;
      discountTotal += disc;
      gstTotal += gst;
    }
    const grandTotal = round2(subtotal - discountTotal + gstTotal);
    return { subtotal, discountTotal, gstTotal, grandTotal };
  }, [lines]);

  const handleSavePurchase = async (status: "DRAFT" | "RECEIVED") => {
    if (isSubmitting) return;
    if (!supplierId) {
      toast.error("Select a supplier");
      return;
    }
    if (!supplierInvoiceNumber.trim()) {
      toast.error("Enter supplier invoice number");
      return;
    }
    if (lines.length === 0) {
      toast.error("Add at least one product line");
      return;
    }

    setIsSubmitting(true);
    const idempotencyKey = `PO-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    if (DATA_MODE === "api") {
      try {
        const created = await apiRegistry.purchases.create({
          supplierId,
          supplierInvoiceNumber: supplierInvoiceNumber.trim(),
          purchaseDate,
          status,
          paidAmount,
          notes: notes || undefined,
          idempotencyKey,
          items: lines.map((l) => {
            const found = sellables.find((s) => s.key === l.sellableKey);
            return {
              sellableKey: l.sellableKey,
              productId: found?.productId,
              variantId: found?.variantId,
              quantity: l.quantity,
              purchasePrice: l.purchasePrice,
              gstRate: l.gstRate,
              discountAmount: l.discountAmount,
            };
          }),
        });
        usePosStore.setState((state) => ({
          purchases: [created, ...state.purchases],
        }));
        window.dispatchEvent(new Event("pos:refresh-app-data"));
        if (status === "RECEIVED") {
          toast.success(`Purchase ${created.purchaseNumber} received & stock updated!`);
          setCompletedPo(created);
        } else {
          toast.success(`Saved draft purchase ${created.purchaseNumber}`);
          router.push("/purchases");
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to save purchase");
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    const res = savePurchase({
      supplierId,
      supplierInvoiceNumber,
      purchaseDate,
      status,
      paidAmount,
      notes,
      idempotencyKey,
      items: lines,
    });
    setIsSubmitting(false);

    if (!res.ok || !res.data) {
      toast.error(res.error || "Failed to save purchase");
      return;
    }

    if (status === "RECEIVED") {
      toast.success(`Purchase ${res.data.purchaseNumber} received & stock updated!`);
      setCompletedPo(res.data);
    } else {
      toast.success(`Saved draft purchase ${res.data.purchaseNumber}`);
      router.push("/purchases");
    }
  };

  const handleQuickSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (supName.trim().length < 2 || !/^[0-9]{10}$/.test(supMobile.trim())) {
      toast.error("Enter valid supplier name and 10-digit mobile");
      return;
    }
    if (DATA_MODE === "api") {
      try {
        const saved = await apiRegistry.suppliers.create({
          name: supName.trim(),
          contactPerson: supContact.trim() || supName.trim(),
          mobile: supMobile.trim(),
          address: supAddress.trim() || "Local Market",
          gstin: supGstin.trim() || undefined,
          openingBalance: 0,
          status: "ACTIVE",
        });
        usePosStore.setState((state) => ({
          suppliers: [...state.suppliers, saved],
        }));
        setSupplierId(saved.id);
        toast.success(`Added supplier ${saved.name}`);
        setNewSupplierOpen(false);
        setSupName("");
        setSupContact("");
        setSupMobile("");
        setSupAddress("");
        setSupGstin("");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Unable to add supplier");
      }
      return;
    }
    const res = saveSupplier({
      name: supName.trim(),
      contactPerson: supContact.trim() || supName.trim(),
      mobile: supMobile.trim(),
      address: supAddress.trim() || "Local Market",
      gstin: supGstin.trim() || undefined,
      openingBalance: 0,
      status: "ACTIVE",
    });
    if (res.ok && res.data) {
      setSupplierId(res.data.id);
      toast.success(`Added supplier ${res.data.name}`);
      setNewSupplierOpen(false);
      setSupName("");
      setSupContact("");
      setSupMobile("");
      setSupAddress("");
      setSupGstin("");
    } else {
      toast.error(res.error);
    }
  };

  return (
    <PermissionGuard permission="purchases.create">
      <div className="space-y-5">
        <PageHeader
          title="New Purchase Entry"
          description="Record supplier stock purchases, add new products inline with auto-generated barcodes, and update inventory."
          breadcrumbs={[
            { label: "Purchases", href: "/purchases" },
            { label: "Purchase Entry" },
          ]}
        />

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Supplier &amp; Invoice Information</CardTitle>
                <CardDescription>Select supplier and enter purchase bill details</CardDescription>
              </div>
              <Button variant="outline" size="sm" onClick={() => setNewSupplierOpen(true)}>
                <UserPlus className="h-4 w-4" />
                Add New Supplier
              </Button>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label requiredMark>Supplier</Label>
                <Select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                  <option value="">Select supplier...</option>
                  {activeSuppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-2">
                <Label requiredMark>Supplier Invoice Number</Label>
                <Input
                  value={supplierInvoiceNumber}
                  onChange={(e) => setSupplierInvoiceNumber(e.target.value)}
                  placeholder="e.g., SMF/26-27/9012"
                />
              </div>

              <div className="space-y-2">
                <Label requiredMark>Purchase Date</Label>
                <Input
                  type="date"
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Purchase Totals &amp; Payment</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-[15px] tabular-nums">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Subtotal</span>
                <span>{formatCurrency(totals.subtotal, cur)}</span>
              </div>
              <div className="flex justify-between text-emerald-600">
                <span>Discount</span>
                <span>-{formatCurrency(totals.discountTotal, cur)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Input GST</span>
                <span>{formatCurrency(totals.gstTotal, cur)}</span>
              </div>
              <div className="flex justify-between border-t border-border pt-2.5 text-lg font-bold">
                <span>Grand Total</span>
                <span>{formatCurrency(totals.grandTotal, cur)}</span>
              </div>

              <div className="space-y-1.5 pt-2">
                <Label>Paid Amount ({cur})</Label>
                <div className="flex gap-2">
                  <Input
                    type="number"
                    step="0.01"
                    min={0}
                    value={paidAmount}
                    onChange={(e) => setPaidAmount(Number(e.target.value))}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setPaidAmount(totals.grandTotal)}
                  >
                    Full
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Add Products to Purchase */}
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Purchased Products</CardTitle>
              <CardDescription>
                Add existing products or create a new product inline with automatic barcode generation.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={selectedAddKey}
                onChange={(e) => setSelectedAddKey(e.target.value)}
                className="w-72"
              >
                {sellables.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.name} {s.variantLabel ? `(${s.variantLabel})` : ""} [{s.sku}]
                  </option>
                ))}
              </Select>
              <Button type="button" variant="outline" onClick={() => addLineItem(selectedAddKey)}>
                <Plus className="h-4 w-4" />
                Add Row
              </Button>
              <Button type="button" onClick={() => setNewProductOpen(true)}>
                <PackagePlus className="h-4 w-4" />
                New Product + Barcode
              </Button>
            </div>
          </CardHeader>

          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product / Barcode</TableHead>
                  <TableHead>Qty</TableHead>
                  <TableHead>Unit Cost ({cur})</TableHead>
                  <TableHead>GST %</TableHead>
                  <TableHead>Discount ({cur})</TableHead>
                  <TableHead className="text-right">Line Total</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="py-12 text-center text-[15px] text-muted-foreground">
                      No products added yet. Select a product above or create a new product.
                    </TableCell>
                  </TableRow>
                ) : (
                  lines.map((line, idx) => {
                    const meta = sellables.find((s) => s.key === line.sellableKey);
                    const gross = round2(line.quantity * line.purchasePrice);
                    const taxable = round2(gross - Math.min(gross, line.discountAmount));
                    const total = round2(taxable + (taxable * line.gstRate) / 100);
                    return (
                      <TableRow key={line.sellableKey}>
                        <TableCell>
                          <p className="text-[15px] font-semibold">{meta?.name}</p>
                          <p className="font-mono text-xs text-muted-foreground">
                            SKU: {meta?.sku} · Barcode: {meta?.barcode}
                          </p>
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            min={1}
                            className="h-9 w-24 text-[15px]"
                            value={line.quantity}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) =>
                                  i === idx ? { ...l, quantity: Math.max(1, Number(e.target.value)) } : l
                                )
                              )
                            }
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            step="0.01"
                            min={0}
                            className="h-9 w-28 text-[15px]"
                            value={line.purchasePrice}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) =>
                                  i === idx ? { ...l, purchasePrice: Number(e.target.value) } : l
                                )
                              )
                            }
                          />
                        </TableCell>
                        <TableCell>
                          <Select
                            className="h-9 w-24 text-sm"
                            value={line.gstRate}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) =>
                                  i === idx ? { ...l, gstRate: Number(e.target.value) } : l
                                )
                              )
                            }
                          >
                            {settings.taxRates.map((r) => (
                              <option key={r} value={r}>
                                {r}%
                              </option>
                            ))}
                          </Select>
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            step="0.01"
                            min={0}
                            className="h-9 w-28 text-[15px]"
                            value={line.discountAmount}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) =>
                                  i === idx ? { ...l, discountAmount: Number(e.target.value) } : l
                                )
                              )
                            }
                          />
                        </TableCell>
                        <TableCell className="text-right text-[15px] font-semibold tabular-nums">
                          {formatCurrency(total, cur)}
                        </TableCell>
                        <TableCell>
                          <button
                            type="button"
                            onClick={() =>
                              setLines((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="rounded-md p-1.5 text-destructive hover:bg-destructive/10"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional purchase remarks / freight notes..."
            className="sm:max-w-md min-h-[48px]"
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleSavePurchase("DRAFT")}
              isLoading={isSubmitting}
            >
              <Save className="h-4 w-4" />
              Save as Draft
            </Button>
            <Button
              type="button"
              variant="success"
              onClick={() => handleSavePurchase("RECEIVED")}
              isLoading={isSubmitting}
            >
              <CheckCircle2 className="h-4 w-4" />
              Receive Stock &amp; Complete Purchase
            </Button>
          </div>
        </div>

        {/* Inline Add New Product Modal */}
        <Modal
          open={newProductOpen}
          onClose={() => setNewProductOpen(false)}
          title="Add New Product During Purchase Entry"
          description="Automatically generates a unique Code 128 barcode and adds the product to this purchase."
          size="full"
        >
          <ProductForm
            onSuccess={(created) => {
              setNewProductOpen(false);
              const firstKey =
                created.hasVariants && created.variants[0]
                  ? `${created.id}__${created.variants[0].id}`
                  : created.id;
              setLines((prev) => [
                ...prev,
                {
                  sellableKey: firstKey,
                  quantity: 10,
                  purchasePrice: created.purchasePrice,
                  gstRate: created.gstRate,
                  discountAmount: 0,
                },
              ]);
            }}
            onCancel={() => setNewProductOpen(false)}
          />
        </Modal>

        {/* Inline Add Supplier Modal */}
        <Modal
          open={newSupplierOpen}
          onClose={() => setNewSupplierOpen(false)}
          title="Quick Register Supplier"
          size="sm"
        >
          <form onSubmit={handleQuickSupplier} className="space-y-3">
            <div className="space-y-1">
              <Label requiredMark>Supplier Name</Label>
              <Input value={supName} onChange={(e) => setSupName(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Contact Person</Label>
              <Input value={supContact} onChange={(e) => setSupContact(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label requiredMark>Mobile (10 digits)</Label>
              <Input value={supMobile} onChange={(e) => setSupMobile(e.target.value)} maxLength={10} />
            </div>
            <div className="space-y-1">
              <Label>Address</Label>
              <Input value={supAddress} onChange={(e) => setSupAddress(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>GSTIN (Optional)</Label>
              <Input value={supGstin} onChange={(e) => setSupGstin(e.target.value)} maxLength={15} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setNewSupplierOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Save Supplier</Button>
            </div>
          </form>
        </Modal>

        {/* Purchase Completed Modal with Barcode Label Printing Prompt */}
        <Modal
          open={Boolean(completedPo)}
          onClose={() => {
            setCompletedPo(null);
            router.push("/purchases");
          }}
          title={`Purchase Received — ${completedPo?.purchaseNumber || ""}`}
          size="md"
        >
          {completedPo && (
            <div className="space-y-4 text-[15px]">
              <div className="rounded-md bg-emerald-50 p-4 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                <p className="text-base font-semibold">Inventory Updated Successfully</p>
                <p className="mt-1">
                  Added {completedPo.items.reduce((s, i) => s + i.quantity, 0)} units across{" "}
                  {completedPo.items.length} product(s) from {completedPo.supplierName}.
                </p>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <Link href="/barcode/bulk">
                  <Button variant="outline">
                    <Printer className="h-4 w-4" />
                    Print Barcode Stickers
                  </Button>
                </Link>
                <Button
                  onClick={() => {
                    setCompletedPo(null);
                    router.push("/purchases");
                  }}
                >
                  Go to Purchase History
                </Button>
              </div>
            </div>
          )}
        </Modal>
      </div>
    </PermissionGuard>
  );
}
