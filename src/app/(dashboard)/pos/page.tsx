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
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { usePosStore } from "@/store/usePosStore";
import { CartItem, Customer, CustomerType, PaymentMethod, SaleInvoice, SplitPaymentDetail } from "@/types";
import { PAYMENT_METHOD_LABELS } from "@/constants";
import { getSellableItems } from "@/utils/barcode";
import { formatCurrency } from "@/utils/format";
import { getCustomerType, normalizeCustomerPhone } from "@/utils/customer";
import {
  calculateCartTotals,
  validateBillDiscount,
  validateProductDiscount,
} from "@/utils/gst";
import { quickCustomerSchema } from "@/schemas";
import { DATA_MODE } from "@/services/api/client";
import { apiRegistry, PosCatalogItem, PosIntegrationStatus } from "@/services/api/endpoints";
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
  const mockCustomers = usePosStore((s) => s.customers);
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
  const createQuickCustomer = usePosStore((s) => s.createQuickCustomer);
  const logAudit = usePosStore((s) => s.logAudit);

  const barcodeInputRef = React.useRef<HTMLInputElement>(null);
  const searchInputRef = React.useRef<HTMLInputElement>(null);

  const [barcodeInput, setBarcodeInput] = React.useState("");
  const [scanError, setScanError] = React.useState<string | null>(null);
  const [productQuery, setProductQuery] = React.useState("");
  const [catFilter, setCatFilter] = React.useState("ALL");

  const [apiStatus, setApiStatus] = React.useState<PosIntegrationStatus | null>(null);
  const [apiCatalog, setApiCatalog] = React.useState<PosCatalogItem[]>([]);
  const [apiCustomers, setApiCustomers] = React.useState<Customer[]>([]);
  const [apiHeldCount, setApiHeldCount] = React.useState<number>(0);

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
  const [quickCustOpen, setQuickCustOpen] = React.useState(false);
  const [quickCustName, setQuickCustName] = React.useState("");
  const [quickCustMobile, setQuickCustMobile] = React.useState("");
  const [quickCustType, setQuickCustType] = React.useState<CustomerType>("B2C");
  const [quickCustNameTouched, setQuickCustNameTouched] = React.useState(false);
  const [quickCustMobileTouched, setQuickCustMobileTouched] = React.useState(false);
  const [quickCustAttempted, setQuickCustAttempted] = React.useState(false);
  const [isCreatingQuickCustomer, setIsCreatingQuickCustomer] = React.useState(false);
  const [customerPhoneQuery, setCustomerPhoneQuery] = React.useState("");
  const [productDiscountDrafts, setProductDiscountDrafts] = React.useState<
    Record<string, string>
  >({});
  const [productDiscountErrors, setProductDiscountErrors] = React.useState<
    Record<string, string>
  >({});
  const [billDiscountInput, setBillDiscountInput] = React.useState(
    String(posBillDiscountValue)
  );
  const [billDiscountError, setBillDiscountError] = React.useState("");

  const customers = DATA_MODE === "api" ? apiCustomers : mockCustomers;
  const heldCount = DATA_MODE === "api" ? apiHeldCount : heldBills.length;
  const cur = settings.currencySymbol;

  const loadApiPosContext = React.useCallback(async () => {
    if (DATA_MODE !== "api") return;
    try {
      const [status, custRes, heldList, liveSettings] = await Promise.all([
        apiRegistry.pos.status(),
        apiRegistry.customers.list({ status: "ACTIVE", limit: 100 }),
        apiRegistry.pos.heldBills.list(),
        apiRegistry.settings.get(),
      ]);
      setApiStatus(status);
      setApiCustomers(custRes.items);
      setApiHeldCount(heldList.length);
      usePosStore.setState((s) => ({
        customers: custRes.items,
        heldBills: heldList,
        settings: { ...s.settings, ...liveSettings },
      }));

      if (status.productCatalogAvailable && hasPermission("pos.manual_add")) {
        const items = await apiRegistry.pos.catalog({ limit: 60 });
        setApiCatalog(items);
      } else {
        setApiCatalog([]);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to initialize POS terminal");
    }
  }, [hasPermission]);

  React.useEffect(() => {
    void loadApiPosContext();
  }, [loadApiPosContext]);

  // Refresh catalog search from Member 1 catalog adapter when available in API mode
  React.useEffect(() => {
    if (DATA_MODE !== "api" || !apiStatus?.productCatalogAvailable || !hasPermission("pos.manual_add")) {
      return;
    }
    const timer = setTimeout(() => {
      void apiRegistry.pos
        .catalog({
          search: productQuery.trim() || undefined,
          categoryId: catFilter === "ALL" ? undefined : catFilter,
          limit: 60,
        })
        .then(setApiCatalog)
        .catch(() => undefined);
    }, 200);
    return () => clearTimeout(timer);
  }, [apiStatus?.productCatalogAvailable, catFilter, hasPermission, productQuery]);

  const sellables = React.useMemo(
    () => (DATA_MODE === "api" ? [] : getSellableItems(products).filter((s) => s.status === "ACTIVE")),
    [products]
  );

  const filteredProducts = React.useMemo(() => {
    if (DATA_MODE === "api") {
      const q = productQuery.trim().toLowerCase();
      return apiCatalog
        .filter((item) => {
          if (!item.isActive) return false;
          if (catFilter !== "ALL" && item.categoryId !== catFilter) return false;
          if (!q) return true;
          return (
            item.name.toLowerCase().includes(q) ||
            item.sku.toLowerCase().includes(q) ||
            item.barcode.toLowerCase().includes(q)
          );
        })
        .map((item) => ({
          key: item.sellableKey,
          name: item.name,
          variantLabel: item.variantLabel ?? undefined,
          sku: item.sku,
          barcode: item.barcode,
          sellingPrice: item.sellingPrice,
          currentStock: item.availableStock ?? 0,
          minStock: 5,
          raw: item,
        }));
    }

    const q = productQuery.trim().toLowerCase();
    return sellables
      .filter((s) => {
        if (catFilter !== "ALL" && s.categoryId !== catFilter) return false;
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          s.sku.toLowerCase().includes(q) ||
          s.barcode.toLowerCase().includes(q)
        );
      })
      .map((s) => ({
        key: s.key,
        name: s.name,
        variantLabel: s.variantLabel,
        sku: s.sku,
        barcode: s.barcode,
        sellingPrice: s.sellingPrice,
        currentStock: s.currentStock,
        minStock: s.minStock,
        raw: null as PosCatalogItem | null,
      }));
  }, [apiCatalog, catFilter, productQuery, sellables]);

  const customerSuggestions = React.useMemo(() => {
    const query = normalizeCustomerPhone(customerPhoneQuery);
    if (!query) return [];
    return customers.filter(
      (customer) =>
        customer.status === "ACTIVE" &&
        normalizeCustomerPhone(customer.mobile).includes(query)
    );
  }, [customerPhoneQuery, customers]);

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
  const eligibleBillSubtotal = Math.max(
    0,
    totals.grossSubtotal - totals.itemDiscountsTotal
  );
  const quickCustNameValidation = quickCustomerSchema.shape.name.safeParse(quickCustName);
  const quickCustMobileValidation =
    quickCustomerSchema.shape.mobile.safeParse(quickCustMobile);
  const quickCustValid =
    quickCustNameValidation.success && quickCustMobileValidation.success;

  React.useEffect(() => {
    setBillDiscountInput(String(posBillDiscountValue));
    setBillDiscountError(
      validateBillDiscount(
        posBillDiscountType,
        posBillDiscountValue,
        eligibleBillSubtotal
      ) || ""
    );
  }, [
    eligibleBillSubtotal,
    posBillDiscountType,
    posBillDiscountValue,
  ]);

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

  const addApiCatalogItemToCart = (item: PosCatalogItem, qty = 1) => {
    const maxAvail = item.availableStock ?? 999999;
    const existing = posCart.find((c) => c.sellableKey === item.sellableKey);
    const nextQty = (existing?.quantity || 0) + qty;
    if (apiStatus?.inventoryAvailable && nextQty > maxAvail) {
      toast.error(`Insufficient stock for ${item.name}. Available: ${maxAvail} ${item.unit}`);
      return false;
    }

    const nextCart: CartItem[] = existing
      ? posCart.map((c) =>
          c.sellableKey === item.sellableKey
            ? { ...c, quantity: nextQty, maxStock: maxAvail }
            : c
        )
      : [
          ...posCart,
          {
            sellableKey: item.sellableKey,
            productId: item.productId,
            variantId: item.variantId ?? undefined,
            name: item.name,
            variantLabel: item.variantLabel ?? undefined,
            sku: item.sku,
            barcode: item.barcode,
            hsnCode: item.hsnCode,
            unit: item.unit,
            quantity: qty,
            unitPrice: item.sellingPrice,
            mrp: item.mrp,
            purchasePrice: item.purchasePrice,
            discountType: "FLAT",
            discountValue: 0,
            gstRate: item.gstRate,
            maxStock: maxAvail,
          },
        ];

    usePosStore.setState({ posCart: nextCart });
    return true;
  };

  const handleBarcodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setScanError(null);

    if (DATA_MODE === "api") {
      const code = barcodeInput.trim();
      if (!code) {
        setScanError("Scan or enter a barcode");
        return;
      }
      try {
        const resolved = await apiRegistry.pos.resolveBarcode(code);
        if (addApiCatalogItemToCart(resolved, 1)) {
          toast.success(`Added ${resolved.name}`, { duration: 1400 });
          setBarcodeInput("");
        }
      } catch (error) {
        const msg =
          error instanceof Error
            ? error.message
            : "Barcode resolution failed (Member 1 ProductCatalogPort unavailable)";
        setScanError(msg);
        toast.error(msg);
      }
      barcodeInputRef.current?.focus();
      return;
    }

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

  const handleUpdateQty = (item: CartItem, nextQty: number) => {
    if (DATA_MODE === "api") {
      if (nextQty <= 0) {
        removeFromCart(item.sellableKey);
        return;
      }
      if (apiStatus?.inventoryAvailable && nextQty > item.maxStock) {
        toast.error(`Only ${item.maxStock} ${item.unit || "units"} available in sellable stock`);
        return;
      }
      usePosStore.setState((s) => ({
        posCart: s.posCart.map((c) =>
          c.sellableKey === item.sellableKey ? { ...c, quantity: nextQty } : c
        ),
      }));
      return;
    }

    const res = updateCartItemQty(item.sellableKey, nextQty);
    if (!res.ok) toast.error(res.error);
  };

  const handleBillDiscountChange = (type: "PERCENT" | "FLAT", rawValue: string) => {
    setBillDiscountInput(rawValue);
    if (rawValue === "") {
      setBillDiscountError("");
      const result = setPosBillDiscount(type, 0);
      if (!result.ok) setBillDiscountError(result.error || "Invalid bill discount.");
      return;
    }

    if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(rawValue)) {
      setBillDiscountError("Enter a valid non-negative bill discount.");
      return;
    }
    if (rawValue.endsWith(".")) {
      setBillDiscountError("");
      return;
    }

    const value = Number(rawValue);
    const validationError = validateBillDiscount(
      type,
      value,
      eligibleBillSubtotal
    );
    if (validationError) {
      setBillDiscountError(validationError);
      return;
    }

    const result = setPosBillDiscount(type, value);
    setBillDiscountError(result.ok ? "" : result.error || "Invalid bill discount.");
  };

  const handleBillDiscountTypeChange = (type: "PERCENT" | "FLAT") => {
    const result = setPosBillDiscount(type, posBillDiscountValue);
    if (!result.ok) {
      setBillDiscountError(result.error || "Invalid bill discount.");
      return;
    }
    setBillDiscountInput(String(posBillDiscountValue));
    setBillDiscountError("");
  };

  const handleProductDiscountValueChange = (
    item: (typeof posCart)[number],
    rawValue: string
  ) => {
    setProductDiscountDrafts((current) => ({
      ...current,
      [item.sellableKey]: rawValue,
    }));

    const isPercent = item.discountType === "PERCENT";
    const validFormat = isPercent
      ? /^\d{0,2}$/.test(rawValue)
      : /^\d{0,3}(?:\.\d{0,2})?$/.test(rawValue);
    if (!validFormat) {
      setProductDiscountErrors((current) => ({
        ...current,
        [item.sellableKey]: isPercent
          ? "Enter a whole percentage from 0 to 99."
          : "Enter a valid non-negative amount.",
      }));
      return;
    }

    const value = rawValue === "" ? 0 : Number(rawValue);
    const validationError = validateProductDiscount(
      item.discountType,
      value,
      item.unitPrice * item.quantity
    );
    if (validationError) {
      setProductDiscountErrors((current) => ({
        ...current,
        [item.sellableKey]: validationError,
      }));
      return;
    }

    const result = updateCartItemDiscount(
      item.sellableKey,
      item.discountType,
      value
    );
    if (!result.ok) {
      setProductDiscountErrors((current) => ({
        ...current,
        [item.sellableKey]: result.error || "Invalid product discount.",
      }));
      return;
    }
    setProductDiscountErrors((current) => {
      const remaining = { ...current };
      delete remaining[item.sellableKey];
      return remaining;
    });
  };

  const handleProductDiscountTypeChange = (
    item: (typeof posCart)[number],
    type: "PERCENT" | "FLAT"
  ) => {
    const result = updateCartItemDiscount(
      item.sellableKey,
      type,
      item.discountValue
    );
    if (!result.ok) {
      setProductDiscountErrors((current) => ({
        ...current,
        [item.sellableKey]: result.error || "Invalid product discount.",
      }));
      return;
    }

    setProductDiscountDrafts((current) => ({
      ...current,
      [item.sellableKey]: String(item.discountValue || ""),
    }));
    setProductDiscountErrors((current) => {
      const remaining = { ...current };
      delete remaining[item.sellableKey];
      return remaining;
    });
  };

  const hasProductDiscountErrors = posCart.some((item) => {
    return (
      Boolean(productDiscountErrors[item.sellableKey]) ||
      Boolean(
        validateProductDiscount(
          item.discountType,
          item.discountValue,
          item.unitPrice * item.quantity
        )
      )
    );
  });

  const handleCompleteSale = async () => {
    if (isSubmittingSale) return;
    if (billDiscountError) {
      toast.error(billDiscountError);
      return;
    }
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

    if (DATA_MODE === "api") {
      try {
        const created = await apiRegistry.pos.checkout({
          items: posCart.map((c) => ({
            sellableKey: c.sellableKey,
            quantity: c.quantity,
            discountType: c.discountType,
            discountValue: c.discountValue,
          })),
          customerId: posCustomerId || undefined,
          billDiscountType: posBillDiscountType,
          billDiscountValue: posBillDiscountValue,
          isInterState: posIsInterState,
          paymentMethod,
          paymentReference: paymentReference.trim() || undefined,
          splitPayments:
            paymentMethod === "SPLIT" ? splitPayments.filter((s) => s.amount > 0) : undefined,
          amountTendered: paymentMethod === "CASH" ? Number(amountTendered || 0) : undefined,
          idempotencyKey,
        });
        clearCart();
        setPaymentReference("");
        setCompletedInvoice(created);
        toast.success(`Invoice ${created.invoiceNumber} generated!`);
        void loadApiPosContext();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not complete sale");
      } finally {
        setIsSubmittingSale(false);
      }
      return;
    }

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

  const handleHoldBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (DATA_MODE === "api") {
      try {
        const created = await apiRegistry.pos.heldBills.create({
          label: holdLabel.trim() || undefined,
          customerId: posCustomerId || undefined,
          items: posCart,
          billDiscountType: posBillDiscountType,
          billDiscountValue: posBillDiscountValue,
          isInterState: posIsInterState,
        });
        clearCart();
        setHoldLabel("");
        setHoldModalOpen(false);
        toast.success(`Bill held (${created.label}). Stock unchanged.`);
        void loadApiPosContext();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Unable to hold bill");
      }
      return;
    }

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
    if (DATA_MODE !== "api") {
      logAudit("POS", "CART_CANCELLED", "ACTIVE_CART", `Cancelled POS cart by ${authorizerName}: ${reason}`);
    }
    clearCart();
    toast.info("Active POS bill cancelled");
  };

  const handleQuickCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuickCustAttempted(true);
    const parsedDetails = quickCustomerSchema.safeParse({
      name: quickCustName,
      mobile: quickCustMobile,
    });
    if (!parsedDetails.success) {
      toast.error(parsedDetails.error.issues[0]?.message || "Enter valid customer details");
      return;
    }
    const existingCustomer = customers.find(
      (customer) =>
        normalizeCustomerPhone(customer.mobile) === normalizeCustomerPhone(quickCustMobile)
    );
    if (existingCustomer) {
      if (existingCustomer.status !== "ACTIVE") {
        toast.error("A customer with this mobile number already exists but is inactive");
        return;
      }
      setPosCustomer(existingCustomer.id);
      toast.info(`Selected existing customer ${existingCustomer.name}`);
      setQuickCustName("");
      setQuickCustMobile("");
      setQuickCustAttempted(false);
      setQuickCustNameTouched(false);
      setQuickCustMobileTouched(false);
      setQuickCustOpen(false);
      return;
    }

    if (DATA_MODE === "api") {
      setIsCreatingQuickCustomer(true);
      try {
        const created = await apiRegistry.customers.create({
          name: parsedDetails.data.name,
          mobile: parsedDetails.data.mobile,
          customerType: quickCustType,
          creditEnabled: false,
          creditLimit: 0,
        });
        setApiCustomers((prev) => [created, ...prev]);
        usePosStore.setState((s) => ({
          customers: [created, ...s.customers.filter((c) => c.id !== created.id)],
        }));
        setPosCustomer(created.id);
        toast.success(`Selected customer ${created.name}`);
        setQuickCustName("");
        setQuickCustMobile("");
        setQuickCustType("B2C");
        setQuickCustAttempted(false);
        setQuickCustNameTouched(false);
        setQuickCustMobileTouched(false);
        setQuickCustOpen(false);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Unable to create customer");
      } finally {
        setIsCreatingQuickCustomer(false);
      }
      return;
    }

    const res = createQuickCustomer({
      name: parsedDetails.data.name,
      mobile: parsedDetails.data.mobile,
      customerType: quickCustType,
      creditEnabled: false,
      creditLimit: 0,
      status: "ACTIVE",
    });
    if (res.ok && res.data) {
      setPosCustomer(res.data.id);
      toast.success(`Selected customer ${res.data.name}`);
      setQuickCustName("");
      setQuickCustMobile("");
      setQuickCustType("B2C");
      setQuickCustAttempted(false);
      setQuickCustNameTouched(false);
      setQuickCustMobileTouched(false);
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
        {DATA_MODE === "api" && apiStatus && !apiStatus.productCatalogAvailable && (
          <div className="flex flex-col gap-1 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200 no-print">
            <p className="font-semibold">
              Member 1 Product Catalog &amp; Inventory Integration Pending
            </p>
            <p className="text-xs opacity-90">
              {apiStatus.pendingDependencies.join(" · ")}. Live catalog lookup and barcode scanning return HTTP 503 until Member 1 implements Products &amp; Inventory adapters. Customer selection, Held Bills, Sales History, and Credit collections remain active.
            </p>
          </div>
        )}

        {/* Top Scanner & Quick Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3.5 shadow-sm no-print">
          <form onSubmit={(e) => void handleBarcodeSubmit(e)} className="flex flex-1 items-center gap-2.5 min-w-[260px]">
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
                Hold Bills ({heldCount})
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
                <Table className="min-w-[740px] table-fixed">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[176px]">Product</TableHead>
                      <TableHead className="w-[148px] text-center">Qty</TableHead>
                      <TableHead className="w-[82px] text-right">Price</TableHead>
                      <TableHead className="w-[128px]">Item Disc</TableHead>
                      <TableHead className="w-[56px] text-right">GST</TableHead>
                      <TableHead className="w-[108px] text-right">Subtotal</TableHead>
                      <TableHead className="w-[42px]" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {posCart.map((item) => {
                      const lineObj = totals.lines.find((l) => l.sellableKey === item.sellableKey);
                      const productDiscountError =
                        productDiscountErrors[item.sellableKey] ||
                        validateProductDiscount(
                          item.discountType,
                          item.discountValue,
                          item.unitPrice * item.quantity
                        );
                      return (
                        <TableRow key={item.sellableKey}>
                          <TableCell className="w-[176px]">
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

                          <TableCell className="w-[148px]">
                            <div className="flex items-center justify-center gap-0.5">
                              <Button
                                type="button"
                                size="icon"
                                variant="outline"
                                className="h-9 w-8"
                                onClick={() => handleUpdateQty(item, item.quantity - 1)}
                              >
                                <Minus className="h-4 w-4" />
                              </Button>
                              <Input
                                type="number"
                                min={1}
                                max={item.maxStock}
                                value={item.quantity}
                                onChange={(e) => handleUpdateQty(item, Number(e.target.value))}
                                className="h-9 w-12 px-1 text-center text-[13px] tabular-nums"
                              />
                              <Button
                                type="button"
                                size="icon"
                                variant="outline"
                                className="h-9 w-8"
                                onClick={() => handleUpdateQty(item, item.quantity + 1)}
                              >
                                <Plus className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>

                          <TableCell className="w-[82px] whitespace-nowrap text-right tabular-nums">
                            {formatCurrency(item.unitPrice, cur)}
                          </TableCell>

                          <TableCell className="w-[128px]">
                            <div className="space-y-1">
                              <div className="flex items-center gap-1">
                              <Input
                                type="text"
                                inputMode={
                                  item.discountType === "PERCENT" ? "numeric" : "decimal"
                                }
                                maxLength={
                                  item.discountType === "PERCENT" ? undefined : 6
                                }
                                value={
                                  productDiscountDrafts[item.sellableKey] ??
                                  String(item.discountValue || "")
                                }
                                aria-invalid={Boolean(productDiscountError)}
                                onChange={(e) =>
                                  handleProductDiscountValueChange(item, e.target.value)
                                }
                                className={`h-9 w-12 px-1 text-sm tabular-nums ${
                                  productDiscountError ? "border-destructive" : ""
                                }`}
                              />
                              <Select
                                value={item.discountType}
                                onChange={(e) =>
                                  handleProductDiscountTypeChange(
                                    item,
                                    e.target.value as "PERCENT" | "FLAT"
                                  )
                                }
                                className="h-9 w-10 px-1 text-xs"
                              >
                                <option value="FLAT">{cur}</option>
                                <option value="PERCENT">%</option>
                              </Select>
                              </div>
                              {productDiscountError && (
                                <p
                                  role="alert"
                                  className="max-w-[120px] text-[10px] leading-tight text-destructive"
                                >
                                  {productDiscountError}
                                </p>
                              )}
                            </div>
                          </TableCell>

                          <TableCell className="w-[56px] whitespace-nowrap text-right text-[13px] tabular-nums text-muted-foreground">
                            {item.gstRate}%
                          </TableCell>

                          <TableCell className="w-[108px] whitespace-nowrap text-right font-bold tabular-nums">
                            {formatCurrency(lineObj?.lineTotal ?? item.unitPrice * item.quantity, cur)}
                          </TableCell>

                          <TableCell className="w-[42px] !px-2">
                            <button
                              type="button"
                              onClick={() => removeFromCart(item.sellableKey)}
                              className="rounded-md p-1 text-destructive hover:bg-destructive/10"
                              aria-label="Remove item"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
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
                {DATA_MODE !== "api" && (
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
                )}
              </div>

              {DATA_MODE === "api" && (!apiStatus || !apiStatus.productCatalogAvailable) ? (
                <div className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                  No catalog products loaded because Member 1&apos;s Product Catalog service (`ProductCatalogPort`) has not been integrated yet.
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                  No matching active products found.
                </div>
              ) : (
                <div className="grid max-h-72 grid-cols-2 gap-3 overflow-y-auto sm:grid-cols-3 md:grid-cols-4">
                  {filteredProducts.map((item) => {
                    const out = DATA_MODE === "api"
                      ? Boolean(apiStatus?.inventoryAvailable && item.currentStock <= 0)
                      : item.currentStock <= 0;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        disabled={out || !hasPermission("pos.manual_add")}
                        onClick={() => {
                          if (DATA_MODE === "api" && item.raw) {
                            addApiCatalogItemToCart(item.raw, 1);
                          } else {
                            const res = addToCartByKey(item.key, 1);
                            if (!res.ok) toast.error(res.error);
                          }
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
              )}
            </Card>
          </div>

          {/* Right: Customer, Discounts, GST Summary, Payment & Complete Sale */}
          <div className="space-y-4 xl:col-span-4">
            <Card className="space-y-4 p-5">
              {/* Customer Selection */}
              <div className="space-y-2">
                <Label htmlFor="customer-phone-search">Customer</Label>
                <div className="relative z-20 flex items-center gap-2">
                  <div className="relative min-w-0 flex-1">
                    <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="customer-phone-search"
                      value={customerPhoneQuery}
                      onChange={(e) => setCustomerPhoneQuery(e.target.value)}
                      placeholder="Search by customer phone number..."
                      inputMode="tel"
                      autoComplete="off"
                      className="h-10 pl-9 pr-9 text-sm"
                      aria-label="Search by customer phone number"
                      aria-autocomplete="list"
                      aria-expanded={customerPhoneQuery.trim().length > 0}
                    />
                    {customerPhoneQuery && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="absolute right-0.5 top-0.5 h-9 w-9"
                        aria-label="Clear customer search"
                        onClick={() => setCustomerPhoneQuery("")}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    )}
                    {customerPhoneQuery.trim() && (
                      <div
                        role="listbox"
                        className="absolute left-0 right-0 top-full z-[60] mt-1 max-h-64 overflow-y-auto rounded-md border border-border bg-card py-1 shadow-xl"
                      >
                        {customerSuggestions.length > 0 ? (
                          customerSuggestions.map((customer) => (
                            <button
                              key={customer.id}
                              type="button"
                              role="option"
                              aria-selected={false}
                              onClick={() => {
                                setPosCustomer(customer.id);
                                setCustomerPhoneQuery("");
                              }}
                              className="flex w-full flex-col gap-1 px-3 py-2 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
                            >
                              <span className="flex w-full flex-wrap items-center justify-between gap-2">
                                <span className="font-medium text-foreground">{customer.name}</span>
                                <Badge variant={getCustomerType(customer) === "B2B" ? "default" : "secondary"}>
                                  {getCustomerType(customer)}
                                </Badge>
                              </span>
                              <span className="text-sm text-muted-foreground">
                                {customer.mobile}
                                {customer.email ? ` · ${customer.email}` : ""}
                              </span>
                            </button>
                          ))
                        ) : (
                          <p role="status" className="px-3 py-2 text-sm text-muted-foreground">
                            No customer found
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    className="h-10 shrink-0 px-3"
                    onClick={() => {
                      setQuickCustType("B2C");
                      setQuickCustAttempted(false);
                      setQuickCustNameTouched(false);
                      setQuickCustMobileTouched(false);
                      setQuickCustOpen(true);
                    }}
                  >
                    <UserPlus className="h-4 w-4" />
                    Quick Add
                  </Button>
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
                <Label>Bill Discount (Cashier limit: {settings.cashierMaxDiscountPercent ?? 20}%)</Label>
                <div className="flex gap-2">
                  <Input
                    type="text"
                    inputMode="decimal"
                    maxLength={8}
                    value={billDiscountInput}
                    aria-invalid={Boolean(billDiscountError)}
                    onChange={(e) =>
                      handleBillDiscountChange(posBillDiscountType, e.target.value)
                    }
                    className={`tabular-nums ${
                      billDiscountError ? "border-destructive" : ""
                    }`}
                  />
                  <Select
                    value={posBillDiscountType}
                    onChange={(e) =>
                      handleBillDiscountTypeChange(e.target.value as "PERCENT" | "FLAT")
                    }
                    className="w-28"
                  >
                    <option value="FLAT">{cur} Flat</option>
                    <option value="PERCENT">% Off</option>
                  </Select>
                </div>
                {billDiscountError && (
                  <p role="alert" className="text-xs text-destructive">
                    {billDiscountError}
                  </p>
                )}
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
                  onClick={() => void handleCompleteSale()}
                  isLoading={isSubmittingSale}
                  disabled={
                    posCart.length === 0 ||
                    Boolean(billDiscountError) ||
                    hasProductDiscountErrors
                  }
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
          <form onSubmit={(e) => void handleHoldBill(e)} className="space-y-4">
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
          <form onSubmit={(e) => void handleQuickCreateCustomer(e)} className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label requiredMark>Customer Name</Label>
                <span className="text-xs text-muted-foreground">
                  {quickCustName.length}/20
                </span>
              </div>
              <Input
                value={quickCustName}
                onChange={(e) => setQuickCustName(e.target.value)}
                onBlur={() => setQuickCustNameTouched(true)}
                maxLength={20}
                aria-invalid={(quickCustNameTouched || quickCustAttempted) && !quickCustNameValidation.success}
                className={
                  (quickCustNameTouched || quickCustAttempted) &&
                  !quickCustNameValidation.success
                    ? "border-destructive"
                    : ""
                }
                placeholder="Enter name"
              />
              {(quickCustNameTouched || quickCustAttempted) &&
                !quickCustNameValidation.success && (
                  <p role="alert" className="text-xs text-destructive">
                    {quickCustNameValidation.error.issues[0]?.message}
                  </p>
                )}
            </div>
            <div className="space-y-1.5">
              <Label requiredMark>Mobile Number</Label>
              <Input
                value={quickCustMobile}
                type="tel"
                inputMode="numeric"
                onChange={(e) =>
                  setQuickCustMobile(e.target.value.replace(/[^0-9]/g, "").slice(0, 10))
                }
                onBlur={() => setQuickCustMobileTouched(true)}
                maxLength={10}
                aria-invalid={(quickCustMobileTouched || quickCustAttempted) && !quickCustMobileValidation.success}
                className={
                  (quickCustMobileTouched || quickCustAttempted) &&
                  !quickCustMobileValidation.success
                    ? "border-destructive"
                    : ""
                }
                placeholder="10-digit mobile"
              />
              {(quickCustMobileTouched || quickCustAttempted) &&
                !quickCustMobileValidation.success && (
                  <p role="alert" className="text-xs text-destructive">
                    {quickCustMobileValidation.error.issues[0]?.message}
                  </p>
                )}
            </div>
            <div className="space-y-1.5">
              <Label requiredMark>Customer Type</Label>
              <Select
                value={quickCustType}
                onChange={(e) => setQuickCustType(e.target.value as CustomerType)}
              >
                <option value="B2B">B2B — Business</option>
                <option value="B2C">B2C — Individual</option>
              </Select>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setQuickCustOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!quickCustValid || isCreatingQuickCustomer} isLoading={isCreatingQuickCustomer}>
                Save &amp; Select
              </Button>
            </div>
          </form>
        </Modal>

        {/* Cancel Bill Authorization Modal */}
        <ManagerAuthModal
          open={cancelAuthOpen}
          onClose={() => setCancelAuthOpen(false)}
          onAuthorized={handleCancelAuthorized}
          title="Authorize Bill Cancellation"
          description="Cancelling an active billing session requires authorization."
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
