"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  Barcode,
  CheckCircle2,
  Minus,
  PauseCircle,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  UserPlus,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { usePosStore } from "@/store/usePosStore";
import { PaymentMethod, SaleInvoice, SplitPaymentDetail } from "@/types";
import { PAYMENT_METHOD_LABELS } from "@/constants";
import { getSellableItems } from "@/utils/barcode";
import { calculateCartTotals } from "@/utils/gst";
import { formatCurrency } from "@/utils/format";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { ManagerAuthModal } from "@/components/shared/ConfirmDialog";
import { InvoiceViewer } from "@/components/invoices/InvoiceViewer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Modal } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default function PosBillingPage() {
  const products = usePosStore((s) => s.products);
  const categories = usePosStore((s) => s.categories);
  const customers = usePosStore((s) => s.customers);
  const settings = usePosStore((s) => s.settings);
  const heldBills = usePosStore((s) => s.heldBills);
  const hasPermission = usePosStore((s) => s.hasPermission);

  const posCart = usePosStore((s) => s.posCart);
  const posCustomerId = usePosStore((s) => s.posCustomerId);
  const posBillDiscountType = usePosStore((s) => s.posBillDiscountType);
  const posBillDiscountValue = usePosStore((s) => s.posBillDiscountValue);
  const posIsInterState = usePosStore((s) => s.posIsInterState);

  const addToCartByBarcode = usePosStore((s) => s.addToCartByBarcode);
  const addToCartByKey = usePosStore((s) => s.addToCartByKey);
  const updateCartItemQty = usePosStore((s) => s.updateCartItemQty);
  const updateCartItemDiscount = usePosStore((s) => s.updateCartItemDiscount);
  const removeFromCart = usePosStore((s) => s.removeFromCart);
  const clearCart = usePosStore((s) => s.clearCart);
  const setPosCustomer = usePosStore((s) => s.setPosCustomer);
  const setPosBillDiscount = usePosStore((s) => s.setPosBillDiscount);
  const setPosInterState = usePosStore((s) => s.setPosInterState);
  const holdCurrentBill = usePosStore((s) => s.holdCurrentBill);
  const completeSale = usePosStore((s) => s.completeSale);
  const saveCustomer = usePosStore((s) => s.saveCustomer);
  const logAudit = usePosStore((s) => s.logAudit);

  const barcodeInputRef = React.useRef<HTMLInputElement>(null);
  const searchInputRef = React.useRef<HTMLInputElement>(null);

  const [barcodeInput, setBarcodeInput] = React.useState("");
  const [scanError, setScanError] = React.useState<string | null>(null);
  const [productQuery, setProductQuery] = React.useState("");
  const [catFilter, setCatFilter] = React.useState("ALL");

  const [paymentMethod, setPaymentMethod] = React.useState<PaymentMethod>("CASH");
  const [paymentReference, setPaymentReference] = React.useState("");
  const [amountTendered, setAmountTendered] = React.useState<string>("");
  const [splitPayments, setSplitPayments] = React.useState<SplitPaymentDetail[]>([
    { method: "CASH", amount: 0 },
    { method: "UPI", amount: 0 },
  ]);
  const [isSubmittingSale, setIsSubmittingSale] = React.useState(false);

  // Modals
  const [completedInvoice, setCompletedInvoice] = React.useState<SaleInvoice | null>(null);
  const [holdModalOpen, setHoldModalOpen] = React.useState(false);
  const [holdLabel, setHoldLabel] = React.useState("");
  const [cancelAuthOpen, setCancelAuthOpen] = React.useState(false);
  const [discountAuthOpen, setDiscountAuthOpen] = React.useState(false);
  const [pendingDiscount, setPendingDiscount] = React.useState<{
    type: "PERCENT" | "FLAT";
    value: number;
  } | null>(null);
  const [quickCustOpen, setQuickCustOpen] = React.useState(false);
  const [quickCustName, setQuickCustName] = React.useState("");
  const [quickCustMobile, setQuickCustMobile] = React.useState("");

  const cur = settings.currencySymbol;
  const sellables = React.useMemo(
    () => getSellableItems(products).filter((s) => s.status === "ACTIVE"),
    [products]
  );

  const filteredProducts = React.useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    return sellables.filter((s) => {
      if (catFilter !== "ALL" && s.categoryId !== catFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.sku.toLowerCase().includes(q) ||
        s.barcode.toLowerCase().includes(q)
      );
    });
  }, [sellables, productQuery, catFilter]);

  const totals = React.useMemo(
    () =>
      calculateCartTotals(
        posCart,
        posBillDiscountType,
        posBillDiscountValue,
        posIsInterState
      ),
    [posCart, posBillDiscountType, posBillDiscountValue, posIsInterState]
  );

  React.useEffect(() => {
    setAmountTendered(totals.grandTotal > 0 ? String(totals.grandTotal) : "");
    setSplitPayments([
      { method: "CASH", amount: totals.grandTotal },
      { method: "UPI", amount: 0 },
    ]);
  }, [totals.grandTotal]);

  // Keyboard shortcuts for high-speed cashier operation
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F2") {
        e.preventDefault();
        barcodeInputRef.current?.focus();
      } else if (e.key === "F4") {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === "F8" && posCart.length > 0) {
        e.preventDefault();
        setHoldModalOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [posCart.length]);

  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setScanError(null);
    const res = addToCartByBarcode(barcodeInput);
    if (res.ok && res.data) {
      toast.success(`Added ${res.data.name}`, { duration: 1400 });
      setBarcodeInput("");
    } else {
      setScanError(res.error || "Barcode not recognized");
      toast.error(res.error);
    }
    barcodeInputRef.current?.focus();
  };

  const handleBillDiscountChange = (type: "PERCENT" | "FLAT", val: number) => {
    const effectivePct =
      type === "PERCENT"
        ? val
        : totals.grossSubtotal > 0
        ? (val / totals.grossSubtotal) * 100
        : 0;

    if (
      !hasPermission("pos.discount_restricted") &&
      effectivePct > settings.cashierMaxDiscountPercent
    ) {
      setPendingDiscount({ type, value: val });
      setDiscountAuthOpen(true);
      return;
    }
    setPosBillDiscount(type, val);
  };

  const handleCompleteSale = () => {
    if (isSubmittingSale) return;
    if (posCart.length === 0) {
      toast.error("Scan or add at least one product to bill");
      return;
    }
    if (paymentMethod === "CREDIT" && !hasPermission("pos.credit_sale")) {
      toast.error("Credit sales require Manager/Owner authorization");
      return;
    }

    setIsSubmittingSale(true);
    const idempotencyKey = `SALE-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const res = completeSale({
      paymentMethod,
      paymentReference: paymentReference.trim() || undefined,
      splitPayments: paymentMethod === "SPLIT" ? splitPayments.filter((s) => s.amount > 0) : undefined,
      amountTendered: paymentMethod === "CASH" ? Number(amountTendered || 0) : undefined,
      idempotencyKey,
    });

    setIsSubmittingSale(false);
    if (!res.ok || !res.data) {
      toast.error(res.error || "Could not complete sale");
      return;
    }

    toast.success(`Invoice ${res.data.invoiceNumber} generated!`);
    setPaymentReference("");
    setCompletedInvoice(res.data);
  };

  const handleHoldBill = (e: React.FormEvent) => {
    e.preventDefault();
    const res = holdCurrentBill(holdLabel);
    if (res.ok) {
      toast.success(`Bill held (${res.data?.label}). Stock unchanged.`);
      setHoldLabel("");
      setHoldModalOpen(false);
    } else {
      toast.error(res.error);
    }
  };

  const handleCancelAuthorized = (authorizerName: string, reason: string) => {
    logAudit("POS", "CART_CANCELLED", "ACTIVE_CART", `Cancelled POS cart by ${authorizerName}: ${reason}`);
    clearCart();
    toast.info("Active POS bill cancelled");
  };

  const handleQuickCreateCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (quickCustName.trim().length < 2 || !/^[0-9]{10}$/.test(quickCustMobile.trim())) {
      toast.error("Enter valid customer name and 10-digit mobile");
      return;
    }
    const res = saveCustomer({
      name: quickCustName.trim(),
      mobile: quickCustMobile.trim(),
      creditEnabled: false,
      creditLimit: 0,
      status: "ACTIVE",
    });
    if (res.ok && res.data) {
      setPosCustomer(res.data.id);
      toast.success(`Selected customer ${res.data.name}`);
      setQuickCustName("");
      setQuickCustMobile("");
      setQuickCustOpen(false);
    } else {
      toast.error(res.error);
    }
  };

  const cashChange =
    paymentMethod === "CASH"
      ? Math.max(0, Number(amountTendered || 0) - totals.grandTotal)
      : 0;

  return (
    <PermissionGuard permission="pos.access">
      <div className="space-y-4">
        {/* Top Scanner & Quick Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3.5 shadow-sm no-print">
          <form onSubmit={handleBarcodeSubmit} className="flex flex-1 items-center gap-2.5 min-w-[260px]">
            <div className="relative flex-1">
              <Barcode className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-primary" />
              <Input
                ref={barcodeInputRef}
                value={barcodeInput}
                onChange={(e) => {
                  setBarcodeInput(e.target.value);
                  if (scanError) setScanError(null);
                }}
                placeholder="Scan product barcode (F2) e.g. DZ10045001 + Enter..."
                className="pl-9 font-mono font-medium"
                autoFocus
              />
            </div>
            <Button type="submit">Scan / Add</Button>
          </form>

          <div className="flex flex-wrap items-center gap-2">
            <Link href="/pos/held">
              <Button variant="outline">
                <PauseCircle className="h-4 w-4 text-amber-600" />
                Hold Bills ({heldBills.length})
              </Button>
            </Link>
            <Link href="/pos/history">
              <Button variant="outline">
                Sales History
              </Button>
            </Link>
          </div>
        </div>

        {scanError && (
          <div className="flex items-center justify-between rounded-md border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive no-print">
            <span className="flex items-center gap-2 font-medium">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {scanError}
            </span>
            <button
              type="button"
              onClick={() => searchInputRef.current?.focus()}
              className="font-semibold underline"
            >
              Search Manually (F4)
            </button>
          </div>
        )}

        {/* Main Desktop Split POS Layout */}
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12 no-print">
          {/* Left: Product Quick Picker + Billing Cart */}
          <div className="space-y-5 xl:col-span-8">
            {/* Cart Table */}
            <Card className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-border bg-muted/30 px-5 py-3">
                <div className="flex items-center gap-2.5">
                  <ShoppingBag className="h-5 w-5 text-primary" />
                  <h2 className="text-lg font-semibold">
                    Billing Cart ({posCart.reduce((s, c) => s + c.quantity, 0)} items)
                  </h2>
                </div>
                {posCart.length > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setCancelAuthOpen(true)}
                    className="text-destructive"
                  >
                    <XCircle className="h-4 w-4" />
                    Cancel Bill
                  </Button>
                )}
              </div>

              {posCart.length === 0 ? (
                <div className="py-12 text-center text-[15px] text-muted-foreground">
                  Scan a product barcode above or select items from the catalog below to begin billing.
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Product</TableHead>
                      <TableHead>Qty</TableHead>
                      <TableHead className="text-right">Price</TableHead>
                      <TableHead>Item Disc</TableHead>
                      <TableHead className="text-right">GST</TableHead>
                      <TableHead className="text-right">Subtotal</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {posCart.map((item) => {
                      const lineObj = totals.lines.find((l) => l.sellableKey === item.sellableKey);
                      return (
                        <TableRow key={item.sellableKey}>
                          <TableCell>
                            <div className="flex items-center gap-3">
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-border bg-muted/40 text-xs font-bold">
                                {item.imageUrl ? (
                                  /* eslint-disable-next-line @next/next/no-img-element */
                                  <img
                                    src={item.imageUrl}
                                    alt={item.name}
                                    className="h-10 w-10 rounded-md object-cover"
                                  />
                                ) : (
                                  item.name.slice(0, 2).toUpperCase()
                                )}
                              </div>
                              <div>
                                <p className="text-[15px] font-semibold leading-snug">
                                  {item.name} {item.variantLabel ? `(${item.variantLabel})` : ""}
                                </p>
                                <p className="font-mono text-xs text-muted-foreground">
                                  {item.sku} · Stock: {item.maxStock}
                                </p>
                              </div>
                            </div>
                          </TableCell>

                          <TableCell>
                            <div className="flex items-center gap-1.5">
                              <Button
                                type="button"
                                size="icon"
                                variant="outline"
                                className="h-9 w-9"
                                onClick={() => {
                                  const res = updateCartItemQty(item.sellableKey, item.quantity - 1);
                                  if (!res.ok) toast.error(res.error);
                                }}
                              >
                                <Minus className="h-4 w-4" />
                              </Button>
                              <Input
                                type="number"
                                min={1}
                                max={item.maxStock}
                                value={item.quantity}
                                onChange={(e) => {
                                  const res = updateCartItemQty(
                                    item.sellableKey,
                                    Number(e.target.value)
                                  );
                                  if (!res.ok) toast.error(res.error);
                                }}
                                className="h-9 w-16 px-2 text-center text-[15px] tabular-nums"
                              />
                              <Button
                                type="button"
                                size="icon"
                                variant="outline"
                                className="h-9 w-9"
                                onClick={() => {
                                  const res = updateCartItemQty(item.sellableKey, item.quantity + 1);
                                  if (!res.ok) toast.error(res.error);
                                }}
                              >
                                <Plus className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>

                          <TableCell className="text-right text-[15px] tabular-nums">
                            {formatCurrency(item.unitPrice, cur)}
                          </TableCell>

                          <TableCell>
                            <div className="flex items-center gap-1.5">
                              <Input
                                type="number"
                                min={0}
                                value={item.discountValue}
                                onChange={(e) =>
                                  updateCartItemDiscount(
                                    item.sellableKey,
                                    item.discountType,
                                    Number(e.target.value)
                                  )
                                }
                                className="h-9 w-20 px-2 text-sm tabular-nums"
                              />
                              <Select
                                value={item.discountType}
                                onChange={(e) =>
                                  updateCartItemDiscount(
                                    item.sellableKey,
                                    e.target.value as "PERCENT" | "FLAT",
                                    item.discountValue
                                  )
                                }
                                className="h-9 w-16 px-1.5 text-sm"
                              >
                                <option value="FLAT">{cur}</option>
                                <option value="PERCENT">%</option>
                              </Select>
                            </div>
                          </TableCell>

                          <TableCell className="text-right text-sm tabular-nums text-muted-foreground">
                            {item.gstRate}%
                          </TableCell>

                          <TableCell className="text-right text-[15px] font-bold tabular-nums">
                            {formatCurrency(lineObj?.lineTotal ?? item.unitPrice * item.quantity, cur)}
                          </TableCell>

                          <TableCell>
                            <button
                              type="button"
                              onClick={() => removeFromCart(item.sellableKey)}
                              className="rounded-md p-1.5 text-destructive hover:bg-destructive/10"
                              aria-label="Remove item"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </Card>

            {/* Manual Product Search & Quick Grid */}
            <Card className="space-y-4 p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    ref={searchInputRef}
                    value={productQuery}
                    onChange={(e) => setProductQuery(e.target.value)}
                    placeholder="Manual product search by name, SKU, or barcode (F4)..."
                    className="pl-9"
                    disabled={!hasPermission("pos.manual_add")}
                  />
                </div>
                <Select
                  value={catFilter}
                  onChange={(e) => setCatFilter(e.target.value)}
                  className="sm:w-52"
                >
                  <option value="ALL">All Categories</option>
                  {categories
                    .filter((c) => c.status === "ACTIVE")
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </Select>
              </div>

              <div className="grid max-h-72 grid-cols-2 gap-3 overflow-y-auto sm:grid-cols-3 md:grid-cols-4">
                {filteredProducts.map((item) => {
                  const out = item.currentStock <= 0;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      disabled={out || !hasPermission("pos.manual_add")}
                      onClick={() => {
                        const res = addToCartByKey(item.key, 1);
                        if (!res.ok) toast.error(res.error);
                      }}
                      className="flex flex-col justify-between rounded-lg border border-border bg-background p-3 text-left transition-colors hover:border-primary hover:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <div>
                        <p className="line-clamp-2 text-[15px] font-semibold leading-snug">
                          {item.name}
                        </p>
                        {item.variantLabel && (
                          <p className="mt-0.5 text-xs font-medium text-primary">{item.variantLabel}</p>
                        )}
                        <p className="mt-1 font-mono text-xs text-muted-foreground">
                          {item.barcode}
                        </p>
                      </div>
                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <span className="text-[15px] font-bold tabular-nums">
                          {formatCurrency(item.sellingPrice, cur)}
                        </span>
                        <Badge variant={out ? "danger" : item.currentStock <= item.minStock ? "warning" : "secondary"} className="text-xs">
                          {out ? "Out" : `${item.currentStock}`}
                        </Badge>
                      </div>
                    </button>
                  );
                })}
              </div>
            </Card>
          </div>

          {/* Right: Customer, Discounts, GST Summary, Payment & Complete Sale */}
          <div className="space-y-4 xl:col-span-4">
            <Card className="space-y-4 p-5">
              {/* Customer Selection */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Customer</Label>
                  <button
                    type="button"
                    onClick={() => setQuickCustOpen(true)}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                  >
                    <UserPlus className="h-4 w-4" />
                    Quick Add
                  </button>
                </div>
                <Select
                  value={posCustomerId || ""}
                  onChange={(e) => setPosCustomer(e.target.value || null)}
                >
                  <option value="">Walk-in Customer</option>
                  {customers
                    .filter((c) => c.status === "ACTIVE")
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.mobile})
                        {c.creditEnabled ? ` [Credit Limit: ${cur}${c.creditLimit}]` : ""}
                      </option>
                    ))}
                </Select>
              </div>

              <div className="flex items-center justify-between rounded-md border border-border px-3.5 py-2.5 text-[15px]">
                <span className="font-medium">Inter-State Supply (IGST)</span>
                <Switch checked={posIsInterState} onCheckedChange={setPosInterState} />
              </div>

              {/* Bill-level Discount */}
              <div className="space-y-2">
                <Label>
                  Bill Discount (Cashier limit: {settings.cashierMaxDiscountPercent}%)
                </Label>
                <div className="flex gap-2">
                  <Input
                    type="number"
                    min={0}
                    value={posBillDiscountValue}
                    onChange={(e) =>
                      handleBillDiscountChange(posBillDiscountType, Number(e.target.value))
                    }
                    className="tabular-nums"
                  />
                  <Select
                    value={posBillDiscountType}
                    onChange={(e) =>
                      handleBillDiscountChange(
                        e.target.value as "PERCENT" | "FLAT",
                        posBillDiscountValue
                      )
                    }
                    className="w-28"
                  >
                    <option value="FLAT">{cur} Flat</option>
                    <option value="PERCENT">% Off</option>
                  </Select>
                </div>
              </div>

              {/* Totals Summary */}
              <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-4 text-[15px] tabular-nums">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Gross Subtotal</span>
                  <span>{formatCurrency(totals.grossSubtotal, cur)}</span>
                </div>
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <span>Total Discounts</span>
                  <span>-{formatCurrency(totals.totalDiscount, cur)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Taxable Amount</span>
                  <span>{formatCurrency(totals.taxableTotal, cur)}</span>
                </div>
                {posIsInterState ? (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">IGST</span>
                    <span>{formatCurrency(totals.igstTotal, cur)}</span>
                  </div>
                ) : (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">CGST + SGST</span>
                    <span>
                      {formatCurrency(totals.cgstTotal, cur)} +{" "}
                      {formatCurrency(totals.sgstTotal, cur)}
                    </span>
                  </div>
                )}
                {totals.roundOff !== 0 && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>Round Off</span>
                    <span>{formatCurrency(totals.roundOff, cur)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-border pt-2.5 text-xl font-bold text-foreground">
                  <span>Grand Total</span>
                  <span>{formatCurrency(totals.grandTotal, cur)}</span>
                </div>
              </div>

              {/* Payment Method */}
              <div className="space-y-2.5">
                <Label>Payment Method</Label>
                <div className="grid grid-cols-3 gap-2">
                  {settings.enabledPaymentMethods.map((method) => {
                    const active = paymentMethod === method;
                    return (
                      <button
                        key={method}
                        type="button"
                        onClick={() => setPaymentMethod(method)}
                        className={`rounded-md border px-2.5 py-2.5 text-sm font-semibold transition-colors ${
                          active
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-background hover:bg-accent"
                        }`}
                      >
                        {PAYMENT_METHOD_LABELS[method]}
                      </button>
                    );
                  })}
                </div>

                {paymentMethod === "CASH" && (
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div className="space-y-1.5">
                      <Label>Cash Tendered ({cur})</Label>
                      <Input
                        type="number"
                        value={amountTendered}
                        onChange={(e) => setAmountTendered(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Change Due</Label>
                      <div className="flex h-10 items-center rounded-md border border-border bg-muted/40 px-3.5 text-base font-bold tabular-nums">
                        {formatCurrency(cashChange, cur)}
                      </div>
                    </div>
                  </div>
                )}

                {(paymentMethod === "UPI" ||
                  paymentMethod === "GOOGLE_PAY" ||
                  paymentMethod === "PHONEPE" ||
                  paymentMethod === "CARD") && (
                  <div className="space-y-1.5 pt-1">
                    <Label>Manual Transaction / UTR Reference</Label>
                    <Input
                      value={paymentReference}
                      onChange={(e) => setPaymentReference(e.target.value)}
                      placeholder="e.g., UPI Ref / Last 4 digits (Manual Verification)"
                    />
                  </div>
                )}

                {paymentMethod === "SPLIT" && (
                  <div className="space-y-2.5 rounded-md border border-border p-3 text-sm">
                    <p className="font-semibold">Split Payment Breakdown</p>
                    {splitPayments.map((sp, idx) => (
                      <div key={idx} className="flex gap-2">
                        <Select
                          value={sp.method}
                          onChange={(e) =>
                            setSplitPayments((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      method: e.target.value as SplitPaymentDetail["method"],
                                    }
                                  : item
                              )
                            )
                          }
                          className="h-9 w-36 text-sm"
                        >
                          <option value="CASH">Cash</option>
                          <option value="UPI">UPI</option>
                          <option value="GOOGLE_PAY">Google Pay</option>
                          <option value="PHONEPE">PhonePe</option>
                          <option value="CARD">Card</option>
                        </Select>
                        <Input
                          type="number"
                          className="h-9 text-sm"
                          value={sp.amount}
                          onChange={(e) =>
                            setSplitPayments((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, amount: Number(e.target.value) } : item
                              )
                            )
                          }
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={() => setHoldModalOpen(true)}
                  disabled={posCart.length === 0}
                >
                  <PauseCircle className="h-4 w-4" />
                  Hold Bill (F8)
                </Button>
                <Button
                  type="button"
                  variant="success"
                  size="lg"
                  onClick={handleCompleteSale}
                  isLoading={isSubmittingSale}
                  disabled={posCart.length === 0}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Complete Sale
                </Button>
              </div>
            </Card>
          </div>
        </div>

        {/* Hold Bill Modal */}
        <Modal
          open={holdModalOpen}
          onClose={() => setHoldModalOpen(false)}
          title="Hold Current Bill"
          description="Suspends this bill without deducting stock so you can resume it later."
          size="sm"
        >
          <form onSubmit={handleHoldBill} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Reference Label / Customer Note</Label>
              <Input
                value={holdLabel}
                onChange={(e) => setHoldLabel(e.target.value)}
                placeholder="e.g., Counter 1 - Blue Basket"
                autoFocus
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setHoldModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Hold Bill</Button>
            </div>
          </form>
        </Modal>

        {/* Quick Customer Modal */}
        <Modal
          open={quickCustOpen}
          onClose={() => setQuickCustOpen(false)}
          title="Quick Register Customer"
          size="sm"
        >
          <form onSubmit={handleQuickCreateCustomer} className="space-y-4">
            <div className="space-y-1.5">
              <Label requiredMark>Customer Name</Label>
              <Input
                value={quickCustName}
                onChange={(e) => setQuickCustName(e.target.value)}
                placeholder="Enter name"
              />
            </div>
            <div className="space-y-1.5">
              <Label requiredMark>Mobile Number</Label>
              <Input
                value={quickCustMobile}
                onChange={(e) => setQuickCustMobile(e.target.value)}
                maxLength={10}
                placeholder="10-digit mobile"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setQuickCustOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Save &amp; Select</Button>
            </div>
          </form>
        </Modal>

        {/* Cancel Bill Authorization Modal */}
        <ManagerAuthModal
          open={cancelAuthOpen}
          onClose={() => setCancelAuthOpen(false)}
          onAuthorized={handleCancelAuthorized}
          title="Authorize Bill Cancellation"
          description="Cancelling an active billing session requires manager authorization."
        />

        {/* Restricted Discount Authorization Modal */}
        <ManagerAuthModal
          open={discountAuthOpen}
          onClose={() => {
            setDiscountAuthOpen(false);
            setPendingDiscount(null);
          }}
          onAuthorized={(authorizer) => {
            if (pendingDiscount) {
              setPosBillDiscount(pendingDiscount.type, pendingDiscount.value);
              logAudit(
                "POS",
                "RESTRICTED_DISCOUNT_AUTHORIZED",
                "ACTIVE_CART",
                `Discount (${pendingDiscount.value} ${pendingDiscount.type}) authorized by ${authorizer}`
              );
              toast.success(`Discount authorized by ${authorizer}`);
            }
          }}
          title="Restricted Discount Authorization"
          description={`Discount exceeds cashier limit (${settings.cashierMaxDiscountPercent}%). Enter Manager/Owner PIN to apply.`}
          requireReason={false}
        />

        {/* Generated GST Invoice Modal */}
        <Modal
          open={Boolean(completedInvoice)}
          onClose={() => {
            setCompletedInvoice(null);
            barcodeInputRef.current?.focus();
          }}
          title={`Invoice Generated — ${completedInvoice?.invoiceNumber || ""}`}
          size="xl"
        >
          {completedInvoice && <InvoiceViewer invoice={completedInvoice} />}
        </Modal>
      </div>
    </PermissionGuard>
  );
}
