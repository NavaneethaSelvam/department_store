"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  Barcode,
  CheckCircle2,
  ChevronDown,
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

type ProductPickerItem = {
  key: string;
  name: string;
  variantLabel?: string;
  sku: string;
  barcode: string;
  sellingPrice: number;
  currentStock: number;
  minStock: number;
  raw: PosCatalogItem | null;
};

function mapApiCatalogItem(item: PosCatalogItem): ProductPickerItem {
  return {
    key: item.sellableKey,
    name: item.name,
    variantLabel: item.variantLabel ?? (
      item.individualWeight == null
        ? undefined
        : (item.weightUnit || item.unit).toLowerCase() === "bundle"
          ? `${item.individualWeight} per bundle`
          : `${item.individualWeight} ${item.weightUnit || item.unit}`
    ),
    sku: item.sku,
    barcode: item.barcode,
    sellingPrice: item.sellingPrice,
    currentStock: item.availableStock ?? 0,
    minStock: 5,
    raw: item,
  };
}

function findScanProductMatches(query: string, items: ProductPickerItem[]) {
  const normalize = (value: string) =>
    value.trim().toLocaleLowerCase().replace(/[\s\-_\/]+/g, " ");
  const normalizedQuery = normalize(query);
  const exactMatches = items.filter((item) => {
    const name = normalize(`${item.name}${item.variantLabel ? ` ${item.variantLabel}` : ""}`);
    return (
      name === normalizedQuery ||
      normalize(item.sku) === normalizedQuery ||
      normalize(item.barcode) === normalizedQuery
    );
  });
  if (exactMatches.length > 0) return exactMatches;

  return items.filter((item) => {
    const name = normalize(`${item.name}${item.variantLabel ? ` ${item.variantLabel}` : ""}`);
    return name.includes(normalizedQuery);
  });
}

function looksLikeProductName(query: string) {
  return /\s/.test(query) || /^[a-zA-Z][a-zA-Z -]*$/.test(query);
}

export default function PosBillingPage() {
  const products = usePosStore((s) => s.products);
  const mockCustomers = usePosStore((s) => s.customers);
  const invoices = usePosStore((s) => s.invoices);
  const settings = usePosStore((s) => s.settings);
  const heldBills = usePosStore((s) => s.heldBills);
  const hasPermission = usePosStore((s) => s.hasPermission);
  const currentUserId = usePosStore((s) => s.currentUserId);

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
  const scanSuggestionsRef = React.useRef<HTMLDivElement>(null);
  const cartItemsScrollRef = React.useRef<HTMLDivElement>(null);
  const barcodeScanQueueRef = React.useRef<string[]>([]);
  const isProcessingBarcodeRef = React.useRef(false);
  const barcodeInputVersionRef = React.useRef(0);
  const apiContextRequestIdRef = React.useRef(0);
  const lastQueuedBarcodeVersionRef = React.useRef(-1);
  const scannerKeySequenceRef = React.useRef({ lastKeyAt: 0, count: 0 });
  const scannerIdleTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const [barcodeInput, setBarcodeInput] = React.useState("");
  const [scanError, setScanError] = React.useState<string | null>(null);
  const [scanProductQuery, setScanProductQuery] = React.useState("");
  const [scanProductSuggestions, setScanProductSuggestions] = React.useState<ProductPickerItem[]>([]);
  const [selectedScanProductKeys, setSelectedScanProductKeys] = React.useState<string[]>([]);

  const [apiStatus, setApiStatus] = React.useState<PosIntegrationStatus | null>(null);
  const [apiStatusLoading, setApiStatusLoading] = React.useState(DATA_MODE === "api");
  const [apiStatusError, setApiStatusError] = React.useState<string | null>(null);
  const [apiCatalog, setApiCatalog] = React.useState<PosCatalogItem[]>([]);
  const [apiTopSellingItems, setApiTopSellingItems] = React.useState<PosCatalogItem[]>([]);
  const [apiTopSellingError, setApiTopSellingError] = React.useState<string | null>(null);
  const [apiCustomers, setApiCustomers] = React.useState<Customer[]>([]);
  const [apiHeldCount, setApiHeldCount] = React.useState<number>(0);

  const [paymentMethod, setPaymentMethod] = React.useState<PaymentMethod>("CASH");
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
  const [customerDropdownOpen, setCustomerDropdownOpen] = React.useState(false);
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
  const newestCartItemKey = posCart[posCart.length - 1]?.sellableKey;
  const cur = settings.currencySymbol;
  const productDiscountRule = settings.discountSettings.individualProduct;
  const billDiscountRule = settings.discountSettings.overallBill;
  const availablePaymentMethods = [...settings.enabledPaymentMethods]
    .filter((method) => method !== "CREDIT")
    .sort((a, b) => Number(b === "CASH") - Number(a === "CASH"));

  React.useEffect(() => {
    cartItemsScrollRef.current?.scrollTo({ top: 0 });
  }, [newestCartItemKey]);

  const loadApiPosContext = React.useCallback(async () => {
    if (DATA_MODE !== "api") return;
    const requestId = ++apiContextRequestIdRef.current;
    if (!currentUserId) {
      setApiStatus(null);
      setApiCatalog([]);
      setApiTopSellingItems([]);
      setApiTopSellingError(null);
      setApiStatusLoading(false);
      return;
    }

    setApiStatus(null);
    setApiStatusError(null);
    setApiTopSellingError(null);
    setApiStatusLoading(true);
    setApiCatalog([]);
    setApiTopSellingItems([]);
    try {
      const status = await apiRegistry.pos.status();
      if (requestId !== apiContextRequestIdRef.current) return;
      setApiStatus(status);
      const [custRes, heldList, liveSettings] = await Promise.all([
        apiRegistry.customers.list({ status: "ACTIVE", limit: 100 }),
        apiRegistry.pos.heldBills.list(),
        apiRegistry.settings.get(),
      ]);
      if (requestId !== apiContextRequestIdRef.current) return;
      setApiCustomers(custRes.items);
      setApiHeldCount(heldList.length);
      usePosStore.setState((s) => ({
        customers: custRes.items,
        heldBills: heldList,
        settings: { ...s.settings, ...liveSettings },
      }));

      if (status.productCatalogAvailable && hasPermission("pos.manual_add")) {
        const items = await apiRegistry.pos.catalog({ limit: 200 });
        setApiCatalog(items);
        try {
          const summary = await apiRegistry.dashboard.summary();
          if (requestId !== apiContextRequestIdRef.current) return;
          const bestSellers = await Promise.all(
            summary.topSellingProducts.slice(0, 10).map(async (seller) => {
              const fromCatalog = items.find((item) => item.sellableKey === seller.sellableKey);
              if (fromCatalog) return fromCatalog;
              const matchingItems = await apiRegistry.pos.catalog({
                search: seller.sku,
                limit: 10,
              });
              return matchingItems.find((item) => item.sellableKey === seller.sellableKey) ?? null;
            })
          );
          if (requestId !== apiContextRequestIdRef.current) return;
          setApiTopSellingItems(bestSellers.filter((item): item is PosCatalogItem => item !== null));
          setApiTopSellingError(null);
        } catch (error) {
          if (requestId !== apiContextRequestIdRef.current) return;
          setApiTopSellingItems([]);
          setApiTopSellingError(
            error instanceof Error ? error.message : "Could not load best-selling products"
          );
        }
      } else {
        setApiCatalog([]);
        setApiTopSellingItems([]);
        setApiTopSellingError(null);
      }
    } catch (error) {
      if (requestId !== apiContextRequestIdRef.current) return;
      const message = error instanceof Error ? error.message : "Failed to initialize POS terminal";
      setApiStatusError(message);
      toast.error(message);
    } finally {
      if (requestId === apiContextRequestIdRef.current) {
        setApiStatusLoading(false);
      }
    }
  }, [currentUserId, hasPermission]);

  React.useEffect(() => {
    void loadApiPosContext();
  }, [loadApiPosContext]);

  React.useEffect(() => {
    if (scanProductSuggestions.length === 0) return;
    const closeSuggestionsOutside = (event: PointerEvent) => {
      if (scanSuggestionsRef.current?.contains(event.target as Node)) return;
      setScanProductSuggestions([]);
      setSelectedScanProductKeys([]);
    };
    document.addEventListener("pointerdown", closeSuggestionsOutside);
    return () => document.removeEventListener("pointerdown", closeSuggestionsOutside);
  }, [scanProductSuggestions.length]);

  const sellables = React.useMemo(
    () => (DATA_MODE === "api" ? [] : getSellableItems(products).filter((s) => s.status === "ACTIVE")),
    [products]
  );

  const mockTopSellingKeys = React.useMemo(() => {
    if (DATA_MODE === "api") return [];
    const salesByKey = new Map<string, { revenue: number; quantity: number }>();
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 6);
    cutoff.setHours(0, 0, 0, 0);
    for (const invoice of invoices) {
      if (invoice.status === "CANCELLED" || new Date(invoice.createdAt) < cutoff) continue;
      for (const item of invoice.items) {
        const netQuantity = item.quantity - item.returnedQty;
        if (netQuantity <= 0) continue;
        const totals = salesByKey.get(item.sellableKey) ?? { revenue: 0, quantity: 0 };
        totals.revenue += item.lineTotal;
        totals.quantity += netQuantity;
        salesByKey.set(item.sellableKey, totals);
      }
    }
    return [...salesByKey.entries()]
      .sort((a, b) => b[1].revenue - a[1].revenue || b[1].quantity - a[1].quantity)
      .slice(0, 10)
      .map(([key]) => key);
  }, [invoices]);

  const topSellingProducts = React.useMemo(() => {
    if (DATA_MODE === "api") return apiTopSellingItems.map(mapApiCatalogItem);
    return mockTopSellingKeys
      .map((key) => sellables.find((item) => item.key === key))
      .filter((item): item is (typeof sellables)[number] => item !== undefined)
      .map((item) => ({
        key: item.key,
        name: item.name,
        variantLabel: item.variantLabel,
        sku: item.sku,
        barcode: item.barcode,
        sellingPrice: item.sellingPrice,
        currentStock: item.currentStock,
        minStock: item.minStock,
        raw: null,
      }));
  }, [apiTopSellingItems, mockTopSellingKeys, sellables]);

  const renderProductButton = (item: ProductPickerItem, compact = false) => {
    const out = DATA_MODE === "api"
      ? Boolean(apiStatus?.inventoryAvailable && item.currentStock <= 0)
      : item.currentStock <= 0;
    const productLabel = `${item.name}${item.variantLabel ? ` - ${item.variantLabel}` : ""}`;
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
        aria-label={`Add ${item.name} to cart`}
        title={productLabel}
        className={`flex min-w-0 flex-col justify-between rounded-md border border-border bg-background text-left transition-colors hover:border-primary hover:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-50 ${
          compact ? "h-12 p-1.5" : "min-h-[90px] p-2.5"
        }`}
      >
        <div className="min-w-0 w-full">
          <p
            className={`font-semibold leading-tight ${
              compact ? "line-clamp-2 text-[10px]" : "truncate text-sm"
            }`}
          >
            {compact ? productLabel : item.name}
          </p>
          {!compact && item.variantLabel && (
            <p className="truncate text-[10px] font-medium text-primary">{item.variantLabel}</p>
          )}
          {!compact && (
            <p className="mt-1 truncate font-mono text-[10px] text-muted-foreground">
              {item.barcode}
            </p>
          )}
        </div>
        {!compact && (
          <div className="flex w-full items-center justify-between gap-1">
            <span className="text-sm font-bold tabular-nums">
              {formatCurrency(item.sellingPrice, cur)}
            </span>
            <Badge
              variant={out ? "danger" : item.currentStock <= item.minStock ? "warning" : "secondary"}
              className="h-5 px-1.5 text-[10px]"
            >
              {out ? "Out" : item.currentStock}
            </Badge>
          </div>
        )}
      </button>
    );
  };

  const customerSuggestions = React.useMemo(() => {
    const query = customerPhoneQuery.trim().toLocaleLowerCase();
    const normalizedPhoneQuery = normalizeCustomerPhone(customerPhoneQuery);
    return customers.filter((customer) => {
      if (customer.status !== "ACTIVE") return false;
      if (!query) return true;
      return (
        customer.name.toLocaleLowerCase().includes(query) ||
        Boolean(customer.email && customer.email.toLocaleLowerCase().includes(query)) ||
        (normalizedPhoneQuery.length > 0 &&
          normalizeCustomerPhone(customer.mobile).includes(normalizedPhoneQuery))
      );
    });
  }, [customerPhoneQuery, customers]);

  const totals = React.useMemo(
    () =>
      calculateCartTotals(
        posCart,
        posBillDiscountType,
        posBillDiscountValue,
        posIsInterState,
        settings.discountSettings
      ),
    [posCart, posBillDiscountType, posBillDiscountValue, posIsInterState, settings.discountSettings]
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
        eligibleBillSubtotal,
        billDiscountRule
      ) || ""
    );
  }, [
    eligibleBillSubtotal,
    posBillDiscountType,
    posBillDiscountValue,
    billDiscountRule,
  ]);

  React.useEffect(() => {
    const state = usePosStore.getState();
    const productRule = state.settings.discountSettings.individualProduct;
    const billRule = state.settings.discountSettings.overallBill;
    const normalizedCart = state.posCart.map((item) => {
      const keepDiscount =
        productRule.enabled &&
        item.discountType === productRule.type &&
        !validateProductDiscount(
          productRule.type,
          item.discountValue,
          item.unitPrice * item.quantity,
          productRule
        );
      return {
        ...item,
        discountType: productRule.type,
        discountValue: keepDiscount ? item.discountValue : 0,
      };
    });
    const preDiscountTotals = calculateCartTotals(
      normalizedCart,
      billRule.type,
      0,
      state.posIsInterState,
      state.settings.discountSettings
    );
    const eligibleSubtotal =
      preDiscountTotals.grossSubtotal - preDiscountTotals.itemDiscountsTotal;
    const keepBillDiscount =
      billRule.enabled &&
      state.posBillDiscountType === billRule.type &&
      !validateBillDiscount(
        billRule.type,
        state.posBillDiscountValue,
        eligibleSubtotal,
        billRule
      );
    const billValue = keepBillDiscount ? state.posBillDiscountValue : 0;

    usePosStore.setState({
      posCart: normalizedCart,
      posBillDiscountType: billRule.type,
      posBillDiscountValue: billValue,
    });
    setBillDiscountInput(String(billValue));
    setBillDiscountError("");
    setProductDiscountDrafts({});
    setProductDiscountErrors({});
  }, [
    productDiscountRule.enabled,
    productDiscountRule.type,
    productDiscountRule.maxPercentage,
    productDiscountRule.maxFlatAmount,
    billDiscountRule.enabled,
    billDiscountRule.type,
    billDiscountRule.maxPercentage,
    billDiscountRule.maxFlatAmount,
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
        barcodeInputRef.current?.focus();
      } else if (e.key === "F8" && posCart.length > 0) {
        e.preventDefault();
        setHoldModalOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [posCart.length]);

  React.useEffect(
    () => () => {
      if (scannerIdleTimerRef.current) clearTimeout(scannerIdleTimerRef.current);
    },
    []
  );

  const addApiCatalogItemToCart = (item: PosCatalogItem, qty = 1) => {
    const maxAvail = item.availableStock ?? 999999;
    const currentCart = usePosStore.getState().posCart;
    const existing = currentCart.find((c) => c.sellableKey === item.sellableKey);
    const nextQty = (existing?.quantity || 0) + qty;
    if (apiStatus?.inventoryAvailable && nextQty > maxAvail) {
      const message = `Insufficient stock for ${item.name}. Available: ${maxAvail} ${item.unit}`;
      setScanError(message);
      toast.error(message);
      return false;
    }

    const nextCart: CartItem[] = existing
      ? currentCart.map((c) =>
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
            discountType: settings.discountSettings.individualProduct.type,
            discountValue: 0,
            gstRate: item.gstRate,
            maxStock: maxAvail,
          },
        ];

    usePosStore.setState({ posCart: nextCart });
    return true;
  };

  const processBarcodeScanQueue = async () => {
    if (isProcessingBarcodeRef.current) return;
    isProcessingBarcodeRef.current = true;

    try {
      while (barcodeScanQueueRef.current.length > 0) {
        const code = barcodeScanQueueRef.current.shift();
        if (!code) continue;

        const localCandidates: ProductPickerItem[] = DATA_MODE === "api"
          ? apiCatalog.map(mapApiCatalogItem)
          : sellables.map((item) => ({
              key: item.key,
              name: item.name,
              variantLabel: item.variantLabel,
              sku: item.sku,
              barcode: item.barcode,
              sellingPrice: item.sellingPrice,
              currentStock: item.currentStock,
              minStock: item.minStock,
              raw: null,
            }));
        let matches = findScanProductMatches(code, localCandidates);

        if (DATA_MODE === "api" && matches.length === 0 && looksLikeProductName(code)) {
          try {
            const searchResults = await apiRegistry.pos.catalog({ search: code, limit: 200 });
            matches = findScanProductMatches(code, searchResults.map(mapApiCatalogItem));
          } catch (error) {
            const message = error instanceof Error ? error.message : "Product search failed";
            setScanError(message);
            toast.error(message);
            continue;
          }
        }

        if (matches.length > 1) {
          setScanProductQuery(code);
          setScanProductSuggestions(matches);
          setSelectedScanProductKeys([]);
          setScanError(null);
          continue;
        }

        if (matches.length === 1) {
          const match = matches[0];
          if (match.raw) {
            if (!addApiCatalogItemToCart(match.raw, 1)) continue;
          } else {
            const result = addToCartByKey(match.key, 1);
            if (!result.ok) {
              const message = result.error || "Could not add product to the billing cart";
              setScanError(message);
              toast.error(message);
              continue;
            }
          }
          setScanError(null);
          toast.success(`Added ${match.name}`, { duration: 1400 });
          continue;
        }

        if (DATA_MODE === "api") {
          try {
            const resolved = await apiRegistry.pos.resolveBarcode(code);
            if (addApiCatalogItemToCart(resolved, 1)) {
              toast.success(`Added ${resolved.name}`, { duration: 1400 });
            }
          } catch (error) {
            const errorMessage =
              error instanceof Error
                ? error.message
                : "Barcode resolution failed";
            const message = /no product found|not found/i.test(errorMessage)
              ? `No product found for barcode or name "${code}".`
              : errorMessage;
            setScanError(message);
            toast.error(message);
          }
        } else {
          const result = addToCartByBarcode(code);
          if (result.ok && result.data) {
            toast.success(`Added ${result.data.name}`, { duration: 1400 });
          } else {
            const errorMessage = result.error || "Barcode could not be resolved";
            const message = /no active product found|not found/i.test(errorMessage)
              ? `No product found for barcode or name "${code}".`
              : errorMessage;
            setScanError(message);
            toast.error(message);
          }
        }
      }
    } finally {
      isProcessingBarcodeRef.current = false;
      barcodeInputRef.current?.focus();
    }
  };

  const handleAddSelectedScanProducts = () => {
    const selectedItems = scanProductSuggestions.filter((item) =>
      selectedScanProductKeys.includes(item.key)
    );
    if (selectedItems.length === 0) {
      toast.error("Select at least one product");
      return;
    }

    const failedItems: string[] = [];
    for (const item of selectedItems) {
      if (item.raw) {
        if (!addApiCatalogItemToCart(item.raw, 1)) failedItems.push(item.name);
      } else {
        const result = addToCartByKey(item.key, 1);
        if (!result.ok) failedItems.push(item.name);
      }
    }

    setScanProductSuggestions([]);
    setSelectedScanProductKeys([]);
    setScanError(null);
    if (failedItems.length > 0) {
      toast.error(`Could not add: ${failedItems.join(", ")}`);
    } else {
      toast.success(`Added ${selectedItems.length} product(s)`);
    }
    barcodeInputRef.current?.focus();
  };

  const queueBarcodeScan = (rawBarcode: string) => {
    const code = rawBarcode.trim();
    if (!code) return;

    const inputVersion = barcodeInputVersionRef.current;
    if (inputVersion === lastQueuedBarcodeVersionRef.current) return;
    lastQueuedBarcodeVersionRef.current = inputVersion;
    barcodeScanQueueRef.current.push(code);
    setBarcodeInput("");
    setScanError(null);
    setScanProductQuery("");
    setScanProductSuggestions([]);
    setSelectedScanProductKeys([]);
    if (barcodeInputRef.current) barcodeInputRef.current.value = "";
    void processBarcodeScanQueue();
  };

  const handleBarcodeKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape" && scanProductSuggestions.length > 0) {
      setScanProductSuggestions([]);
      setSelectedScanProductKeys([]);
      return;
    }
    if (e.key === "Enter") {
      if (scannerIdleTimerRef.current) clearTimeout(scannerIdleTimerRef.current);
      scannerIdleTimerRef.current = null;
      scannerKeySequenceRef.current = { lastKeyAt: 0, count: 0 };
      return;
    }
    if (e.key.length !== 1 || e.ctrlKey || e.altKey || e.metaKey) return;

    const now = Date.now();
    const previous = scannerKeySequenceRef.current;
    const count = now - previous.lastKeyAt <= 100 ? previous.count + 1 : 1;
    scannerKeySequenceRef.current = { lastKeyAt: now, count };
    if (count < 4) return;

    if (scannerIdleTimerRef.current) clearTimeout(scannerIdleTimerRef.current);
    scannerIdleTimerRef.current = setTimeout(() => {
      queueBarcodeScan(barcodeInputRef.current?.value ?? "");
      scannerKeySequenceRef.current = { lastKeyAt: 0, count: 0 };
      scannerIdleTimerRef.current = null;
    }, 120);
  };

  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = barcodeInputRef.current?.value ?? barcodeInput;
    if (!code.trim()) {
      if (barcodeInputVersionRef.current !== lastQueuedBarcodeVersionRef.current) {
        setScanError("Scan a barcode or enter a product name");
      }
      return;
    }

    if (scannerIdleTimerRef.current) clearTimeout(scannerIdleTimerRef.current);
    scannerIdleTimerRef.current = null;
    scannerKeySequenceRef.current = { lastKeyAt: 0, count: 0 };
    queueBarcodeScan(code);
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

  const handleBillDiscountChange = (rawValue: string) => {
    const type = billDiscountRule.type;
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
      eligibleBillSubtotal,
      billDiscountRule
    );
    if (validationError) {
      setBillDiscountError(validationError);
      return;
    }

    const result = setPosBillDiscount(type, value);
    setBillDiscountError(result.ok ? "" : result.error || "Invalid bill discount.");
  };

  const handleProductDiscountValueChange = (
    item: (typeof posCart)[number],
    rawValue: string
  ) => {
    setProductDiscountDrafts((current) => ({
      ...current,
      [item.sellableKey]: rawValue,
    }));

    const isPercent = productDiscountRule.type === "PERCENT";
    const validFormat = isPercent
      ? /^\d{0,3}$/.test(rawValue)
      : /^\d{0,3}(?:\.\d{0,2})?$/.test(rawValue);
    if (!validFormat) {
      setProductDiscountErrors((current) => ({
        ...current,
        [item.sellableKey]: isPercent
          ? "Enter a valid whole percentage."
          : "Enter a valid non-negative amount.",
      }));
      return;
    }

    const value = rawValue === "" ? 0 : Number(rawValue);
    const validationError = validateProductDiscount(
      productDiscountRule.type,
      value,
      item.unitPrice * item.quantity,
      productDiscountRule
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
      productDiscountRule.type,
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

  const hasProductDiscountErrors = posCart.some((item) => {
    return (
      Boolean(productDiscountErrors[item.sellableKey]) ||
      Boolean(
        validateProductDiscount(
          productDiscountRule.type,
          item.discountValue,
          item.unitPrice * item.quantity,
          productDiscountRule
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
    if (hasProductDiscountErrors) {
      toast.error("Fix the individual product discount errors before checkout");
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
            discountType: productDiscountRule.type,
            discountValue: productDiscountRule.enabled ? c.discountValue : 0,
          })),
          customerId: posCustomerId || undefined,
          billDiscountType: billDiscountRule.type,
          billDiscountValue: billDiscountRule.enabled ? posBillDiscountValue : 0,
          isInterState: posIsInterState,
          paymentMethod,
          splitPayments:
            paymentMethod === "SPLIT" ? splitPayments.filter((s) => s.amount > 0) : undefined,
          amountTendered: paymentMethod === "CASH" ? Number(amountTendered || 0) : undefined,
          idempotencyKey,
        });
        clearCart();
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
          billDiscountType: billDiscountRule.type,
          billDiscountValue: billDiscountRule.enabled ? posBillDiscountValue : 0,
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
      <div className="flex flex-col gap-4 xl:h-[calc(100vh-6.5rem)] xl:min-h-0 xl:overflow-hidden">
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
            <div ref={scanSuggestionsRef} className="relative flex-1">
              <Barcode className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-primary" />
              <Input
                ref={barcodeInputRef}
                value={barcodeInput}
                onKeyDown={handleBarcodeKeyDown}
                onChange={(e) => {
                  barcodeInputVersionRef.current += 1;
                  setBarcodeInput(e.target.value);
                  setScanProductQuery("");
                  setScanProductSuggestions([]);
                  setSelectedScanProductKeys([]);
                  if (scanError) setScanError(null);
                }}
                placeholder="Scan barcode or enter product name, SKU, or barcode (F2)..."
                className="pl-9 font-mono font-medium"
                aria-autocomplete="list"
                aria-expanded={scanProductSuggestions.length > 0}
                aria-controls="scan-product-suggestions"
                autoFocus
              />
              {scanProductSuggestions.length > 0 && (
                <div
                  id="scan-product-suggestions"
                  role="group"
                  aria-label={`Matching products for ${scanProductQuery}`}
                  className="absolute left-0 right-0 top-full z-[70] mt-1 max-h-64 overflow-y-auto rounded-md border border-border bg-card py-1 shadow-xl"
                >
                  <p className="px-3 py-2 text-xs font-medium text-muted-foreground">
                    Select the correct product variant:
                  </p>
                  {scanProductSuggestions.map((item) => {
                    const checked = selectedScanProductKeys.includes(item.key);
                    return (
                      <label
                        key={item.key}
                        className="flex cursor-pointer items-center gap-2 px-3 py-2 text-left hover:bg-accent"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedScanProductKeys((current) =>
                              checked
                                ? current.filter((key) => key !== item.key)
                                : [...current, item.key]
                            )
                          }
                          className="h-4 w-4 accent-primary"
                          aria-label={`Select ${item.name}${item.variantLabel ? ` - ${item.variantLabel}` : ""}`}
                        />
                        <span className="min-w-0 truncate font-medium text-foreground">
                          {item.name}
                          {item.variantLabel ? ` - ${item.variantLabel}` : ""}
                        </span>
                      </label>
                    );
                  })}
                  <div className="sticky bottom-0 flex justify-end border-t border-border bg-card p-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleAddSelectedScanProducts}
                      disabled={selectedScanProductKeys.length === 0}
                    >
                      Add Selected ({selectedScanProductKeys.length})
                    </Button>
                  </div>
                </div>
              )}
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
              onClick={() => barcodeInputRef.current?.focus()}
              className="font-semibold underline"
            >
              Focus Scan Field (F2 / F4)
            </button>
          </div>
        )}

        {/* Main Desktop Split POS Layout */}
        <div className="grid grid-cols-1 gap-5 no-print xl:min-h-0 xl:flex-1 xl:grid-cols-12 xl:gap-3">
          {/* Left: Product Quick Picker + Billing Cart */}
          <div className="flex flex-col gap-3 xl:col-span-9 xl:min-h-0">
            {/* Cart Table */}
            <Card className="flex flex-col overflow-hidden xl:h-96 xl:shrink-0">
              <div className="flex items-center justify-between border-b border-border bg-muted/30 px-5 py-3">
                <div className="flex items-center gap-2.5">
                  <ShoppingBag className="h-5 w-5 text-primary" />
                  <h2 className="text-sm font-semibold">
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
                <div
                  ref={cartItemsScrollRef}
                  className="min-h-0 overflow-auto xl:flex-1"
                >
                  <Table className="min-w-[680px] table-fixed [&_th]:h-8 [&_th]:px-2 [&_th]:text-[10px] [&_td]:px-2 [&_td]:py-1.5 [&_td]:text-xs">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-[190px]">Product</TableHead>
                        <TableHead className="w-[112px] text-center">Qty</TableHead>
                        <TableHead className="w-[78px] text-right">Price</TableHead>
                        <TableHead className="w-[100px]">
                          Item Disc {productDiscountRule.type === "PERCENT" ? "(%)" : "(₹)"}
                        </TableHead>
                        <TableHead className="w-[48px] text-right">GST</TableHead>
                        <TableHead className="w-[100px] text-right">Subtotal</TableHead>
                        <TableHead className="w-[36px]" />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {posCart.slice().reverse().map((item) => {
                        const lineObj = totals.lines.find((l) => l.sellableKey === item.sellableKey);
                        const productDiscountError =
                          productDiscountErrors[item.sellableKey] ||
                          validateProductDiscount(
                            productDiscountRule.type,
                            item.discountValue,
                            item.unitPrice * item.quantity,
                            productDiscountRule
                          );
                        return (
                          <TableRow key={item.sellableKey}>
                          <TableCell className="w-[190px] align-middle">
                            <div>
                                <p
                                  className="truncate text-xs font-semibold leading-snug"
                                  title={`${item.name}${item.variantLabel ? ` - ${item.variantLabel}` : ""}`}
                                >
                                  {item.name} {item.variantLabel ? `- ${item.variantLabel}` : ""}
                                </p>
                            </div>
                          </TableCell>

                          <TableCell className="w-[112px] align-middle">
                            <div className="flex flex-col items-center gap-1">
                              <div className="flex items-center justify-center gap-0.5">
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="outline"
                                  className="h-7 w-7"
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
                                  className="h-7 w-9 px-1 text-center text-xs tabular-nums"
                                />
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="outline"
                                  className="h-7 w-7"
                                  onClick={() => handleUpdateQty(item, item.quantity + 1)}
                                >
                                  <Plus className="h-4 w-4" />
                                </Button>
                              </div>
                            </div>
                          </TableCell>

                          <TableCell className="w-[78px] whitespace-nowrap text-right tabular-nums align-middle">
                            {formatCurrency(item.unitPrice, cur)}
                          </TableCell>

                          <TableCell className="w-[100px] align-middle">
                            <div>
                              <div className="flex items-center gap-1">
                                <Input
                                  type="text"
                                  inputMode={productDiscountRule.type === "PERCENT" ? "numeric" : "decimal"}
                                  maxLength={productDiscountRule.type === "PERCENT" ? 3 : 8}
                                  value={
                                    productDiscountDrafts[item.sellableKey] ??
                                    String(item.discountValue || "")
                                  }
                                  disabled={!productDiscountRule.enabled}
                                  aria-invalid={Boolean(productDiscountError)}
                                  onChange={(e) =>
                                    handleProductDiscountValueChange(item, e.target.value)
                                  }
                                  className={`h-7 w-14 px-1 text-xs tabular-nums ${
                                    productDiscountError ? "border-destructive" : ""
                                  }`}
                                />
                                <span className="text-xs text-muted-foreground">
                                  {productDiscountRule.type === "PERCENT" ? "%" : cur}
                                </span>
                              </div>
                              {productDiscountError && (
                                <p
                                  role="alert"
                                  className="line-clamp-2 max-w-[120px] overflow-hidden text-[10px] leading-4 text-destructive"
                                >
                                  {productDiscountError}
                                </p>
                              )}
                            </div>
                          </TableCell>

                          <TableCell className="w-[48px] whitespace-nowrap text-right tabular-nums text-muted-foreground align-middle">
                            {item.gstRate}%
                          </TableCell>

                          <TableCell className="w-[100px] whitespace-nowrap text-right font-semibold tabular-nums align-middle">
                            {formatCurrency(lineObj?.lineTotal ?? item.unitPrice * item.quantity, cur)}
                          </TableCell>

                          <TableCell className="w-[36px] !px-1 align-middle">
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
                </div>
              )}
              <div className="shrink-0 border-t border-border bg-muted/20 px-3 py-2">
                <div className="mb-1 flex items-center justify-between text-[10px]">
                  <span className="text-muted-foreground">Total Items</span>
                  <span className="font-semibold tabular-nums">
                    {posCart.reduce((sum, item) => sum + item.quantity, 0)}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-x-3 gap-y-1 sm:grid-cols-6">
                  {[
                    { label: "Taxable", value: formatCurrency(totals.taxableTotal, cur) },
                    { label: "Gross", value: formatCurrency(totals.grossSubtotal, cur) },
                    { label: "Discount", value: `-${formatCurrency(totals.totalDiscount, cur)}` },
                    posIsInterState
                      ? { label: "IGST", value: formatCurrency(totals.igstTotal, cur) }
                      : {
                          label: "CGST + SGST",
                          value: `${formatCurrency(totals.cgstTotal, cur)} + ${formatCurrency(totals.sgstTotal, cur)}`,
                        },
                    { label: "Round Off", value: formatCurrency(totals.roundOff, cur) },
                    { label: "NET", value: formatCurrency(totals.grandTotal, cur) },
                  ].map((entry) => (
                    <div
                      key={entry.label}
                      className={`flex min-w-0 flex-col ${entry.label === "NET" ? "text-primary" : ""}`}
                    >
                      <span className="truncate text-[9px] text-muted-foreground">{entry.label}</span>
                      <span className={`truncate tabular-nums ${entry.label === "NET" ? "text-xs font-bold" : "text-[10px] font-semibold"}`}>
                        {entry.value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </Card>

            {/* Top 10 Best Sellers */}
            <Card className="flex min-h-0 flex-col gap-2 p-2 xl:flex-none">
              {DATA_MODE === "api" && !apiStatus ? (
                <div className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                  {apiStatusLoading
                    ? "Checking POS catalog availability..."
                    : apiStatusError
                      ? `Could not load POS catalog status: ${apiStatusError}`
                      : "POS catalog status is unavailable. Please refresh the terminal."}
                </div>
              ) : DATA_MODE === "api" && apiStatus?.productCatalogAvailable === false ? (
                <div className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                  No catalog products loaded because the Product Catalog service is currently unavailable.
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  <section className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <h3 className="text-sm font-semibold">Top 10 Best Sellers</h3>
                        <p className="truncate text-[11px] text-muted-foreground">
                          Ranked by net sales in the last 7 days
                        </p>
                      </div>
                      {apiTopSellingError && (
                        <p role="status" title={apiTopSellingError} className="max-w-40 truncate text-xs text-destructive">
                          {apiTopSellingError}
                        </p>
                      )}
                    </div>
                    {topSellingProducts.length === 0 ? (
                      <div className="rounded-md border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
                        No best-selling product data yet.
                      </div>
                    ) : (
                      <div className="overflow-y-auto">
                        <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
                          {topSellingProducts.slice(0, 10).map((item) =>
                            renderProductButton(item, true)
                          )}
                        </div>
                      </div>
                    )}
                  </section>
                </div>
              )}
            </Card>
          </div>

          {/* Right: Customer, Discounts, GST Summary, Payment & Complete Sale */}
          <div className="space-y-2 xl:col-span-3 xl:min-h-0 xl:overflow-y-auto">
            <div className="shrink-0 rounded-lg border border-primary/30 bg-card px-3 py-2 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-muted-foreground">Grand Total</span>
                <span className="text-xl font-bold tabular-nums text-foreground">
                  {formatCurrency(totals.grandTotal, cur)}
                </span>
              </div>
            </div>
            <Card className="space-y-2 p-3">
              {/* Customer Selection */}
              <div className="space-y-1">
                <Label className="text-xs">Customer</Label>
                <div className="relative z-20 flex items-center gap-2">
                  <div className="relative min-w-0 flex-1">
                  <Button
                    type="button"
                    variant="outline"
                    className="h-8 w-full justify-between px-2 text-xs font-normal"
                    aria-haspopup="listbox"
                    aria-expanded={customerDropdownOpen}
                    onClick={() => {
                      setCustomerPhoneQuery("");
                      setCustomerDropdownOpen((open) => !open);
                    }}
                  >
                    <span className="truncate">
                      {customers.find((customer) => customer.id === posCustomerId)?.name ??
                        "Walk-in Customer"}
                    </span>
                    <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-60" />
                  </Button>
                  {customerDropdownOpen && (
                    <div className="absolute left-0 right-0 top-full z-[60] mt-1 overflow-hidden rounded-md border border-border bg-card shadow-xl">
                      <div className="relative border-b border-border p-2">
                        <Search className="pointer-events-none absolute left-4 top-4 h-4 w-4 text-muted-foreground" />
                        <Input
                          id="customer-phone-search"
                          value={customerPhoneQuery}
                          onChange={(e) => setCustomerPhoneQuery(e.target.value)}
                          placeholder="Search name or phone..."
                          autoComplete="off"
                          className="h-8 pl-8 text-xs"
                          aria-label="Search customers by name or phone"
                        />
                      </div>
                      <div role="listbox" aria-label="Customers" className="max-h-56 overflow-y-auto py-1">
                        <button
                          type="button"
                          role="option"
                          aria-selected={!posCustomerId}
                          onClick={() => {
                            setPosCustomer(null);
                            setCustomerPhoneQuery("");
                            setCustomerDropdownOpen(false);
                          }}
                          className="w-full px-3 py-2 text-left text-xs hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
                        >
                          Walk-in Customer
                        </button>
                        {customerSuggestions.map((customer) => (
                          <button
                            key={customer.id}
                            type="button"
                            role="option"
                            aria-selected={customer.id === posCustomerId}
                            onClick={() => {
                              setPosCustomer(customer.id);
                              setCustomerPhoneQuery("");
                              setCustomerDropdownOpen(false);
                            }}
                            className="flex w-full flex-col gap-1 px-3 py-2 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
                          >
                            <span className="flex w-full flex-wrap items-center justify-between gap-2">
                              <span className="font-medium text-foreground">{customer.name}</span>
                              <Badge variant={getCustomerType(customer) === "B2B" ? "default" : "secondary"}>
                                {getCustomerType(customer)}
                              </Badge>
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {customer.mobile}
                              {customer.email ? ` · ${customer.email}` : ""}
                            </span>
                          </button>
                        ))}
                        {customerSuggestions.length === 0 && (
                          <p role="status" className="px-3 py-2 text-xs text-muted-foreground">
                            No customer found
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 shrink-0 px-2 text-xs"
                    onClick={() => {
                      setQuickCustType("B2C");
                      setQuickCustAttempted(false);
                      setQuickCustNameTouched(false);
                      setQuickCustMobileTouched(false);
                      setQuickCustOpen(true);
                    }}
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Quick Add
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="flex min-w-0 items-center justify-between gap-1 rounded-md border border-border px-2 py-1.5">
                  <span className="text-[10px] font-medium leading-tight">Inter-State IGST</span>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className={`text-[10px] font-semibold ${posIsInterState ? "text-primary" : "text-muted-foreground"}`}>
                      {posIsInterState ? "On" : "Off"}
                    </span>
                    <Switch checked={posIsInterState} onCheckedChange={setPosInterState} />
                  </div>
                </div>

                {/* Bill-level Discount */}
                <div className="min-w-0 space-y-1">
                  <Label className="block truncate text-[10px]">
                    Bill Discount (
                    {!billDiscountRule.enabled
                      ? "Disabled"
                      : billDiscountRule.type === "PERCENT"
                        ? `Maximum ${billDiscountRule.maxPercentage}%`
                        : `Maximum ${cur}${billDiscountRule.maxFlatAmount}`}
                    )
                  </Label>
                  <div className="flex min-w-0 gap-1">
                    <Input
                      type="text"
                      inputMode={billDiscountRule.type === "PERCENT" ? "numeric" : "decimal"}
                      maxLength={billDiscountRule.type === "PERCENT" ? 6 : 8}
                      value={billDiscountRule.enabled ? billDiscountInput : ""}
                      disabled={!billDiscountRule.enabled}
                      aria-invalid={Boolean(billDiscountError)}
                      onChange={(e) =>
                        handleBillDiscountChange(e.target.value)
                      }
                      className={`h-8 min-w-0 px-2 text-xs tabular-nums ${
                        billDiscountError ? "border-destructive" : ""
                      }`}
                    />
                    <span className="flex h-8 w-10 shrink-0 items-center justify-center rounded-md border border-border bg-muted text-[10px] text-muted-foreground">
                      {billDiscountRule.enabled
                        ? billDiscountRule.type === "PERCENT" ? "%" : cur
                        : "Off"}
                    </span>
                  </div>
                  <p role="alert" className="h-4 overflow-hidden text-[10px] leading-4 text-destructive">
                    {billDiscountError || " "}
                  </p>
                </div>
              </div>

              {/* Payment Method */}
              <div className="space-y-1.5">
                <Label className="text-xs">Payment Method</Label>
                <div className="grid grid-cols-3 gap-1">
                  {availablePaymentMethods.map((method) => {
                    const active = paymentMethod === method;
                    return (
                      <button
                        key={method}
                        type="button"
                        onClick={() => setPaymentMethod(method)}
                        className={`h-8 min-w-0 whitespace-nowrap rounded-md border px-1 py-1 text-[9px] font-semibold transition-colors ${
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
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div className="space-y-1">
                      <Label className="text-xs">Cash Tendered ({cur})</Label>
                      <Input
                        type="number"
                        className="h-8"
                        value={amountTendered}
                        onChange={(e) => setAmountTendered(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Change Due</Label>
                      <div className="flex h-8 items-center rounded-md border border-border bg-muted/40 px-2.5 text-sm font-bold tabular-nums">
                        {formatCurrency(cashChange, cur)}
                      </div>
                    </div>
                  </div>
                )}

                {paymentMethod === "SPLIT" && (
                  <div className="space-y-1.5 rounded-md border border-border p-2 text-xs">
                    <p className="font-semibold">Split Payment Breakdown</p>
                    <div className="grid grid-cols-2 gap-2">
                      {splitPayments.map((sp, idx) => (
                        <div key={idx} className="flex min-w-0 gap-1.5">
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
                            className="h-8 min-w-0 flex-1 px-1 text-[10px]"
                          >
                            <option value="CASH">Cash</option>
                            <option value="UPI">UPI</option>
                            <option value="GOOGLE_PAY">Google Pay</option>
                            <option value="PHONEPE">PhonePe</option>
                            <option value="CARD">Card</option>
                          </Select>
                          <Input
                            type="number"
                            className="h-8 w-20 shrink-0 text-xs"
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
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setHoldModalOpen(true)}
                  disabled={posCart.length === 0}
                >
                  <PauseCircle className="h-4 w-4" />
                  Hold Bill (F8)
                </Button>
                <Button
                  type="button"
                  variant="success"
                  size="sm"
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
