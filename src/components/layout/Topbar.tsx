
"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Bell,
  Calendar,
  LogOut,
  Menu,
  Moon,
  Search,
  ShoppingCart,
  Sun,
  User as UserIcon,
} from "lucide-react";
import { format } from "date-fns";

import { usePosStore } from "@/store/usePosStore";
import { getSellableItems } from "@/utils/barcode";
import { formatCurrency } from "@/utils/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StoreBrand } from "@/components/layout/StoreBrand";
import { apiRegistry } from "@/services/api/endpoints";
import { DATA_MODE } from "@/services/api/client";

interface TopbarProps {
  sidebarOpen: boolean;
  onMenuClick: () => void;
}

export function Topbar({ sidebarOpen, onMenuClick }: TopbarProps) {
  const router = useRouter();

  const currentUser = usePosStore((s) => s.getCurrentUser());
  const users = usePosStore((s) => s.users);
  const roles = usePosStore((s) => s.roles);
  const products = usePosStore((s) => s.products);
  const invoices = usePosStore((s) => s.invoices);
  const customers = usePosStore((s) => s.customers);
  const settings = usePosStore((s) => s.settings);
  const darkMode = usePosStore((s) => s.darkMode);
  const toggleDarkMode = usePosStore((s) => s.toggleDarkMode);
  const loginAsRole = usePosStore((s) => s.loginAsRole);
  const logout = usePosStore((s) => s.logout);

  const [query, setQuery] = React.useState("");
  const [searchFocused, setSearchFocused] = React.useState(false);
  const [notifOpen, setNotifOpen] = React.useState(false);
  const [profileOpen, setProfileOpen] = React.useState(false);
  const notifRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!notifOpen) return;
    const closeOnOutsideAction = (event: PointerEvent) => {
      if (notifRef.current?.contains(event.target as Node)) return;
      setNotifOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideAction);
    return () => document.removeEventListener("pointerdown", closeOnOutsideAction);
  }, [notifOpen]);

  const sellables = React.useMemo(
    () => getSellableItems(products),
    [products]
  );

  const lowStockItems = React.useMemo(
    () =>
      sellables.filter(
        (s) =>
          s.status === "ACTIVE" &&
          s.currentStock > 0 &&
          s.currentStock <= s.minStock
      ),
    [sellables]
  );

  const outOfStockItems = React.useMemo(
    () =>
      sellables.filter(
        (s) => s.status === "ACTIVE" && s.currentStock === 0
      ),
    [sellables]
  );

  const expiringItems = React.useMemo(() => {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() + settings.expiryAlertDays);

    return sellables.filter(
      (s) =>
        s.expiryTracking &&
        s.expiryDate &&
        new Date(s.expiryDate) <= cutoff
    );
  }, [sellables, settings.expiryAlertDays]);

  const totalAlerts =
    lowStockItems.length +
    outOfStockItems.length +
    expiringItems.length;

  const searchResults = React.useMemo(() => {
    const q = query.trim().toLowerCase();

    if (!q) {
      return { products: [], invoices: [], customers: [] };
    }

    return {
      products: sellables
        .filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.sku.toLowerCase().includes(q) ||
            p.barcode.toLowerCase().includes(q)
        )
        .slice(0, 5),

      invoices: invoices
        .filter(
          (inv) =>
            inv.invoiceNumber.toLowerCase().includes(q) ||
            inv.customerName.toLowerCase().includes(q)
        )
        .slice(0, 4),

      customers: customers
        .filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            c.mobile.includes(q)
        )
        .slice(0, 3),
    };
  }, [query, sellables, invoices, customers]);

  const todayFormatted = format(new Date(), "EEE, dd MMM yyyy");

  return (
    <header
      className={`no-print sticky top-0 z-30 flex min-h-16 w-full min-w-0 items-center gap-3 border-b border-border bg-card px-3 py-2 lg:h-16 lg:min-h-0 lg:py-0 ${
        sidebarOpen
          ? "md:pl-0 lg:pr-4"
          : "md:pl-3 md:pr-3 lg:px-4"
      }`}
    >

      {/* Store Branding - Only when sidebar is closed */}
      {!sidebarOpen && (
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onMenuClick}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            aria-label="Open menu"
            aria-expanded={false}
            title="Open sidebar"
          >
            <Menu className="h-5 w-5" />
          </button>

          <StoreBrand />
        </div>
      )}

      {/* Global Search */}
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />

        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setSearchFocused(true)}
          onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
          placeholder="Search products, SKU, barcode, invoice, customer..."
          className="h-10 w-full rounded-md border border-input bg-background pl-9 pr-3.5 text-sm text-foreground placeholder:text-muted-foreground/80 focus:outline-none focus:ring-2 focus:ring-ring"
        />

        {searchFocused && query.trim().length > 0 && (
          <div className="absolute left-0 right-0 top-11 z-50 max-h-96 overflow-y-auto rounded-lg border border-border bg-popover p-2.5 shadow-xl">
            {searchResults.products.length === 0 &&
            searchResults.invoices.length === 0 &&
            searchResults.customers.length === 0 ? (
              <p className="px-3 py-5 text-center text-sm text-muted-foreground">
                No matching records found for &quot;{query}&quot;
              </p>
            ) : (
              <div className="space-y-3 text-sm">
                {searchResults.products.length > 0 && (
                  <div>
                    <p className="px-2 py-1 text-xs font-semibold uppercase text-muted-foreground">
                      Products &amp; Barcodes
                    </p>
                    {searchResults.products.map((p) => (
                      <Link
                        key={p.key}
                        href={`/barcode/search?q=${encodeURIComponent(p.barcode)}`}
                        className="flex items-center justify-between rounded-md px-2.5 py-2 hover:bg-accent"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-foreground">
                            {p.name} {p.variantLabel ? `(${p.variantLabel})` : ""}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            SKU: {p.sku} · Barcode: {p.barcode}
                          </p>
                        </div>
                        <span className="shrink-0 font-semibold tabular-nums">
                          {formatCurrency(p.sellingPrice, settings.currencySymbol)}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}

                {searchResults.invoices.length > 0 && (
                  <div>
                    <p className="px-2 py-1 text-xs font-semibold uppercase text-muted-foreground">
                      GST Invoices
                    </p>
                    {searchResults.invoices.map((inv) => (
                      <Link
                        key={inv.id}
                        href={`/gst/details?invoice=${encodeURIComponent(inv.invoiceNumber)}`}
                        className="flex items-center justify-between rounded-md px-2.5 py-2 hover:bg-accent"
                      >
                        <span className="min-w-0 truncate">
                          {inv.invoiceNumber} — {inv.customerName}
                        </span>
                        <span className="shrink-0 font-semibold tabular-nums">
                          {formatCurrency(inv.grandTotal, settings.currencySymbol)}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}

                {searchResults.customers.length > 0 && (
                  <div>
                    <p className="px-2 py-1 text-xs font-semibold uppercase text-muted-foreground">
                      Customers
                    </p>
                    {searchResults.customers.map((c) => (
                      <Link
                        key={c.id}
                        href="/customers"
                        className="flex items-center justify-between rounded-md px-2.5 py-2 hover:bg-accent"
                      >
                        <span>{c.name}</span>
                        <span className="text-xs text-muted-foreground">{c.mobile}</span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right Actions */}
      <div className="flex shrink-0 items-center gap-1 sm:gap-2.5">
        <Link href="/pos" className="hidden sm:inline-flex">
          <Button size="sm" variant="primary">
            <ShoppingCart className="h-4 w-4" />
            <span className="hidden md:inline">POS Terminal</span>
          </Button>
        </Link>

        <div className="hidden items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm text-muted-foreground xl:flex">
          <Calendar className="h-4 w-4" />
          <span>{todayFormatted}</span>
        </div>

        <button
          type="button"
          onClick={toggleDarkMode}
          className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-foreground"
          aria-label="Toggle theme"
          title="Toggle light/dark theme"
        >
          {darkMode ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
        </button>

        {/* Notifications */}
        <div ref={notifRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setNotifOpen((o) => !o);
              setProfileOpen(false);
            }}
            className="relative rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-foreground"
            aria-label="Notifications"
          >
            <Bell className="h-5 w-5" />
            {totalAlerts > 0 && (
              <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[11px] font-bold text-white">
                {totalAlerts}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 top-12 z-50 w-[min(24rem,90vw)] rounded-lg border border-border bg-popover p-4 shadow-xl">
              <div className="mb-3 flex items-center justify-between border-b border-border pb-2">
                <span className="text-sm font-semibold">
                  Store Alerts ({totalAlerts})
                </span>
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Close
                </button>
              </div>

              <div className="max-h-80 space-y-2.5 overflow-y-auto text-sm">
                {outOfStockItems.map((item) => (
                  <Link
                    key={`oos-${item.key}`}
                    href="/inventory/out-of-stock"
                    onClick={() => setNotifOpen(false)}
                    className="flex items-start gap-2.5 rounded-md bg-rose-50/80 p-2.5 text-rose-900 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-200"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <p className="font-semibold">Out of Stock: {item.name}</p>
                      <p className="text-xs opacity-85">SKU: {item.sku} · Qty: 0</p>
                    </div>
                  </Link>
                ))}

                {lowStockItems.map((item) => (
                  <Link
                    key={`low-${item.key}`}
                    href="/inventory/low-stock"
                    onClick={() => setNotifOpen(false)}
                    className="flex items-start gap-2.5 rounded-md bg-amber-50/80 p-2.5 text-amber-900 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <p className="font-semibold">Low Stock: {item.name}</p>
                      <p className="text-xs opacity-85">
                        Available: {item.currentStock} / Min: {item.minStock}
                      </p>
                    </div>
                  </Link>
                ))}

                {expiringItems.map((item) => (
                  <Link
                    key={`exp-${item.key}`}
                    href="/inventory/expired"
                    onClick={() => setNotifOpen(false)}
                    className="flex items-start gap-2.5 rounded-md bg-blue-50/80 p-2.5 text-blue-900 hover:bg-blue-100 dark:bg-blue-950/40 dark:text-blue-200"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <p className="font-semibold">Expiring Soon: {item.name}</p>
                      <p className="text-xs opacity-85">Expiry: {item.expiryDate}</p>
                    </div>
                  </Link>
                ))}

                {totalAlerts === 0 && (
                  <p className="py-4 text-center text-sm text-muted-foreground">
                    No active stock alerts.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* User Profile */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setProfileOpen((o) => !o);
              setNotifOpen(false);
            }}
            className="flex items-center gap-2 rounded-md border border-border bg-background px-2 py-1.5 hover:bg-accent sm:px-2.5"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
              {currentUser?.avatarInitials || "U"}
            </div>
            <div className="hidden text-left sm:block">
              <p className="text-sm font-semibold leading-tight">
                {currentUser?.name || "Guest"}
              </p>
              <p className="text-xs text-muted-foreground">
                {currentUser ? roles[currentUser.roleId]?.name : "Not signed in"}
              </p>
            </div>
          </button>

          {profileOpen && (
            <div className="absolute right-0 top-12 z-50 w-72 max-w-[90vw] rounded-lg border border-border bg-popover p-2.5 shadow-xl">
              <div className="border-b border-border px-2.5 py-2.5">
                <p className="text-sm font-semibold">{currentUser?.name}</p>
                <p className="text-xs text-muted-foreground">{currentUser?.email}</p>
                <Badge variant="default" className="mt-2">
                  {currentUser ? roles[currentUser.roleId]?.name : ""}
                </Badge>
              </div>

              {DATA_MODE === "mock" && <div className="border-b border-border py-2">
                <p className="px-2.5 py-1 text-xs font-semibold uppercase text-muted-foreground">
                  Quick Switch SRS Role (QA)
                </p>
                {users
                  .filter((u) => u.status === "ACTIVE")
                  .map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => {
                        loginAsRole(u.id);
                        setProfileOpen(false);
                      }}
                      className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-sm hover:bg-accent"
                    >
                      <span>{u.name}</span>
                      <span className="text-xs text-muted-foreground">{u.roleId}</span>
                    </button>
                  ))}
              </div>}

              <div className="space-y-1 pt-2">
                <Link
                  href="/profile"
                  onClick={() => setProfileOpen(false)}
                  className="flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm hover:bg-accent"
                >
                  <UserIcon className="h-4 w-4" />
                  Profile Settings
                </Link>

                <button
                  type="button"
                  onClick={async () => {
                    setProfileOpen(false);
                    try { await apiRegistry.auth.logout(); } finally {
                      sessionStorage.removeItem("pos_access_token");
                      logout();
                    }
                    router.push("/login");
                  }}
                  className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm text-destructive hover:bg-destructive/10"
                >
                  <LogOut className="h-4 w-4" />
                  Logout
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
