"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Boxes,
  IndianRupee,
  Package,
  PackageX,
  ReceiptText,
  RotateCcw,
  ShoppingBag,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { format, isSameDay, parseISO, subDays } from "date-fns";
import { usePosStore } from "@/store/usePosStore";
import { getSellableItems } from "@/utils/barcode";
import { formatCurrency, formatDateTime, round2 } from "@/utils/format";
import { PAYMENT_METHOD_LABELS } from "@/constants";
import { PaymentMethod } from "@/types";
import { DATA_MODE } from "@/services/api/client";
import { apiRegistry, DashboardSummaryResponse } from "@/services/api/endpoints";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatCard } from "@/components/shared/StatCard";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const CHART_COLORS = ["#1d4ed8", "#059669", "#d97706", "#7c3aed", "#0891b2", "#e11d48"];

export default function DashboardPage() {
  const products = usePosStore((s) => s.products);
  const invoices = usePosStore((s) => s.invoices);
  const purchases = usePosStore((s) => s.purchases);
  const returns = usePosStore((s) => s.returns);
  const expenses = usePosStore((s) => s.expenses);
  const settings = usePosStore((s) => s.settings);

  const [range, setRange] = React.useState<"TODAY" | "7D" | "30D" | "ALL">("7D");
  const cur = settings.currencySymbol;

  const [apiSummary, setApiSummary] = React.useState<DashboardSummaryResponse | null>(null);
  const [apiTrend, setApiTrend] = React.useState<Array<{ date: string; sales: number; invoices: number }>>([]);
  const [apiPayments, setApiPayments] = React.useState<Array<{ name: string; value: number }>>([]);
  const [apiRecent, setApiRecent] = React.useState<
    Array<{
      id: string;
      invoiceNumber: string;
      customerName: string;
      cashierName: string;
      paymentMethod: PaymentMethod;
      status: string;
      itemCount: number;
      grandTotal: number;
      createdAt: string;
    }>
  >([]);
  const [loading, setLoading] = React.useState(DATA_MODE === "api");

  const loadApiDashboard = React.useCallback(async () => {
    if (DATA_MODE !== "api") return;
    setLoading(true);
    try {
      const days = range === "30D" ? 14 : 7;
      const [summary, trend, payRows, recent] = await Promise.all([
        apiRegistry.dashboard.summary(range),
        apiRegistry.dashboard.salesTrend(days),
        apiRegistry.dashboard.paymentSummary(range),
        apiRegistry.dashboard.recentSales(6),
      ]);
      setApiSummary(summary);
      setApiTrend(trend.map((t) => ({ date: t.date, sales: t.sales, invoices: t.invoices })));
      setApiPayments(
        payRows.map((p) => ({
          name: PAYMENT_METHOD_LABELS[p.method as PaymentMethod] || p.method,
          value: p.amount,
        }))
      );
      setApiRecent(recent);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to load dashboard metrics");
    } finally {
      setLoading(false);
    }
  }, [range]);

  React.useEffect(() => {
    void loadApiDashboard();
  }, [loadApiDashboard]);

  // Mock mode computations
  const sellables = React.useMemo(
    () => (DATA_MODE === "api" ? [] : getSellableItems(products)),
    [products]
  );

  const now = React.useMemo(() => new Date(), []);

  const isInRange = React.useCallback(
    (isoDate: string) => {
      const d = parseISO(isoDate);
      if (range === "ALL") return true;
      if (range === "TODAY") return isSameDay(d, now);
      const days = range === "7D" ? 7 : 30;
      const cutoff = subDays(now, days - 1);
      cutoff.setHours(0, 0, 0, 0);
      return d >= cutoff;
    },
    [range, now]
  );

  const todayInvoices = React.useMemo(
    () =>
      DATA_MODE === "api"
        ? []
        : invoices.filter((i) => i.status !== "CANCELLED" && isSameDay(parseISO(i.createdAt), now)),
    [invoices, now]
  );
  const mockTodaysSales = round2(todayInvoices.reduce((s, i) => s + i.grandTotal, 0));

  const mockTodaysExpenses = React.useMemo(
    () =>
      DATA_MODE === "api"
        ? 0
        : round2(
            expenses
              .filter((e) => isSameDay(parseISO(e.date), now))
              .reduce((s, e) => s + e.amount, 0)
          ),
    [expenses, now]
  );

  const filteredInvoices = React.useMemo(
    () =>
      DATA_MODE === "api"
        ? []
        : invoices.filter((i) => i.status !== "CANCELLED" && isInRange(i.createdAt)),
    [invoices, isInRange]
  );
  const filteredPurchases = React.useMemo(
    () =>
      DATA_MODE === "api"
        ? []
        : purchases.filter((p) => p.status === "RECEIVED" && isInRange(p.createdAt)),
    [purchases, isInRange]
  );
  const filteredReturns = React.useMemo(
    () => (DATA_MODE === "api" ? [] : returns.filter((r) => isInRange(r.createdAt))),
    [returns, isInRange]
  );

  const mockProductsCount = products.filter((p) => p.status === "ACTIVE").length;
  const mockStockQty = sellables
    .filter((s) => s.status === "ACTIVE")
    .reduce((sum, s) => sum + s.currentStock, 0);
  const lowStockList = sellables.filter(
    (s) => s.status === "ACTIVE" && s.currentStock > 0 && s.currentStock <= s.minStock
  );
  const outOfStockList = sellables.filter((s) => s.status === "ACTIVE" && s.currentStock === 0);

  const totalPurchasesVal = round2(filteredPurchases.reduce((s, p) => s + p.grandTotal, 0));
  const mockReturnsVal = round2(filteredReturns.reduce((s, r) => s + r.totalRefundAmount, 0));

  const mockTrendData = React.useMemo(() => {
    if (DATA_MODE === "api") return [];
    const daysCount = range === "30D" ? 14 : 7;
    const buckets: { date: string; sales: number; invoices: number }[] = [];
    for (let i = daysCount - 1; i >= 0; i--) {
      const d = subDays(now, i);
      const dayInvoices = invoices.filter(
        (inv) => inv.status !== "CANCELLED" && isSameDay(parseISO(inv.createdAt), d)
      );
      buckets.push({
        date: format(d, "dd MMM"),
        sales: round2(dayInvoices.reduce((s, inv) => s + inv.grandTotal, 0)),
        invoices: dayInvoices.length,
      });
    }
    return buckets;
  }, [invoices, now, range]);

  const mockPaymentBreakdown = React.useMemo(() => {
    if (DATA_MODE === "api") return [];
    const map: Record<string, number> = {};
    for (const inv of filteredInvoices) {
      const label = PAYMENT_METHOD_LABELS[inv.paymentMethod];
      map[label] = round2((map[label] || 0) + inv.grandTotal);
    }
    return Object.entries(map).map(([name, value]) => ({ name, value }));
  }, [filteredInvoices]);

  const mockTopSellingProducts = React.useMemo(() => {
    if (DATA_MODE === "api") return [];
    const map: Record<string, { name: string; qty: number; revenue: number }> = {};
    for (const inv of filteredInvoices) {
      for (const item of inv.items) {
        const netQty = item.quantity - item.returnedQty;
        if (netQty <= 0) continue;
        if (!map[item.sellableKey]) {
          map[item.sellableKey] = {
            name: item.name.length > 22 ? `${item.name.slice(0, 20)}..` : item.name,
            qty: 0,
            revenue: 0,
          };
        }
        map[item.sellableKey].qty += netQty;
        map[item.sellableKey].revenue = round2(map[item.sellableKey].revenue + item.lineTotal);
      }
    }
    return Object.values(map)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
  }, [filteredInvoices]);

  const isApi = DATA_MODE === "api";
  const todaysSales = isApi ? (apiSummary?.todaysSales ?? 0) : mockTodaysSales;
  const todaysInvoiceCount = isApi ? (apiSummary?.todaysInvoices ?? 0) : todayInvoices.length;
  const todaysExpenses = isApi ? (apiSummary?.todaysExpenses ?? 0) : mockTodaysExpenses;
  const totalReturnsVal = isApi ? (apiSummary?.totalReturns ?? 0) : mockReturnsVal;
  const returnCount = isApi ? (apiSummary?.returnCount ?? 0) : filteredReturns.length;

  const inventoryAvailable = isApi ? Boolean(apiSummary?.inventorySummary?.available) : true;
  const totalProductsDisplay = isApi
    ? inventoryAvailable
      ? String(apiSummary?.inventorySummary?.totalProducts ?? 0)
      : "Pending Member 1"
    : totalProductsCountString(mockProductsCount);
  const totalStockDisplay = isApi
    ? inventoryAvailable
      ? (apiSummary?.inventorySummary?.totalStockQty ?? 0).toLocaleString("en-IN")
      : "Pending Member 1"
    : mockStockQty.toLocaleString("en-IN");
  const lowStockDisplay = isApi
    ? inventoryAvailable
      ? String(apiSummary?.inventorySummary?.lowStockCount ?? 0)
      : "Pending"
    : String(lowStockList.length);
  const outOfStockDisplay = isApi
    ? inventoryAvailable
      ? String(apiSummary?.inventorySummary?.outOfStockCount ?? 0)
      : "Pending"
    : String(outOfStockList.length);

  const salesTrendData = isApi ? apiTrend : mockTrendData;
  const paymentBreakdown = isApi ? apiPayments : mockPaymentBreakdown;
  const topSellingProducts = isApi
    ? (apiSummary?.topSellingProducts ?? []).map((p) => ({
        name: p.name.length > 22 ? `${p.name.slice(0, 20)}..` : p.name,
        qty: p.qty,
        revenue: p.revenue,
      }))
    : mockTopSellingProducts;

  const recentRows = isApi
    ? apiRecent
    : invoices.slice(0, 6).map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        customerName: inv.customerName,
        cashierName: inv.cashierName,
        paymentMethod: inv.paymentMethod,
        status: inv.status,
        itemCount: inv.items.length,
        grandTotal: inv.grandTotal,
        createdAt: inv.createdAt,
      }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Store Operations Dashboard"
        description="Real-time retail KPIs derived directly from store billing, returns, payments, and expenses."
        breadcrumbs={[{ label: "Dashboard" }]}
        actions={
          <>
            <Select
              value={range}
              onChange={(e) => setRange(e.target.value as typeof range)}
              className="w-52"
            >
              <option value="TODAY">Analytics: Today</option>
              <option value="7D">Analytics: Last 7 Days</option>
              <option value="30D">Analytics: Last 30 Days</option>
              <option value="ALL">Analytics: All Time</option>
            </Select>
            <Link href="/pos">
              <Button>Open POS Billing</Button>
            </Link>
          </>
        }
      />

      {isApi && apiSummary && !inventoryAvailable && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <strong>Member 1 Integration Pending:</strong> Inventory counts, low-stock alerts, out-of-stock alerts, and purchases require Member 1&apos;s Product &amp; Inventory service (`InventoryPort`). Sales, GST, Returns, Payments, and Expense analytics are live from PostgreSQL.
        </div>
      )}

      {/* Row 1: Today & Inventory Core KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Today's Total Sales"
          value={loading && isApi && !apiSummary ? "..." : formatCurrency(todaysSales, cur)}
          subtitle={`${todaysInvoiceCount} completed invoice(s) today`}
          icon={<IndianRupee className="h-5 w-5" />}
          tone="blue"
          href="/pos/history"
        />
        <StatCard
          title="Today's Total Invoices"
          value={todaysInvoiceCount}
          subtitle="Sequential GST bills generated"
          icon={<ReceiptText className="h-5 w-5" />}
          tone="emerald"
          href="/gst"
        />
        <StatCard
          title="Total Active Products"
          value={totalProductsDisplay}
          subtitle={
            isApi && !inventoryAvailable
              ? "Awaiting Member 1 Product module"
              : `${sellables.length} total sellable SKUs`
          }
          icon={<Package className="h-5 w-5" />}
          tone="slate"
          href="/products"
        />
        <StatCard
          title="Total Stock Quantity"
          value={totalStockDisplay}
          subtitle={
            isApi && !inventoryAvailable
              ? "Awaiting Member 1 Inventory module"
              : "Units across sellable inventory"
          }
          icon={<Boxes className="h-5 w-5" />}
          tone="blue"
          href="/inventory"
        />
      </div>

      {/* Row 2: Alerts, Net Sales / Purchases, Returns, Expenses */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          title="Low Stock Products"
          value={lowStockDisplay}
          subtitle={isApi && !inventoryAvailable ? "Awaiting InventoryPort" : "At or below min threshold"}
          icon={<AlertTriangle className="h-5 w-5" />}
          tone="amber"
          href="/inventory/low-stock"
        />
        <StatCard
          title="Out of Stock Products"
          value={outOfStockDisplay}
          subtitle={isApi && !inventoryAvailable ? "Awaiting InventoryPort" : "Requires immediate purchase"}
          icon={<PackageX className="h-5 w-5" />}
          tone="rose"
          href="/inventory/out-of-stock"
        />
        {isApi ? (
          <StatCard
            title="Total Purchases"
            value={formatCurrency(apiSummary?.purchaseSummary?.totalPurchases ?? 0, cur)}
            subtitle={`${apiSummary?.purchaseSummary?.purchaseCount ?? 0} receipt(s) · Payables: ${formatCurrency(apiSummary?.purchaseSummary?.outstandingSupplierPayables ?? 0, cur)}`}
            icon={<ShoppingBag className="h-5 w-5" />}
            tone="blue"
            href="/purchases"
          />
        ) : (
          <StatCard
            title="Total Purchases"
            value={formatCurrency(totalPurchasesVal, cur)}
            subtitle={`${filteredPurchases.length} receipt(s) in range`}
            icon={<ShoppingBag className="h-5 w-5" />}
            tone="blue"
            href="/purchases"
          />
        )}
        <StatCard
          title="Sales Returns"
          value={formatCurrency(totalReturnsVal, cur)}
          subtitle={`${returnCount} return(s) in range`}
          icon={<RotateCcw className="h-5 w-5" />}
          tone="amber"
          href="/returns"
        />
        <StatCard
          title="Today's Expenses"
          value={formatCurrency(todaysExpenses, cur)}
          subtitle="Approved & posted outgoings"
          icon={<Wallet className="h-5 w-5" />}
          tone="slate"
          href="/expenses"
        />
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-primary" />
                Sales Overview &amp; Revenue Trend
              </CardTitle>
              <CardDescription>Daily completed GST invoice totals</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={salesTrendData}>
                <defs>
                  <linearGradient id="salesGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tick={{ fontSize: 13 }} />
                <YAxis tick={{ fontSize: 13 }} />
                <Tooltip
                  formatter={(value: number) => [formatCurrency(value, cur), "Sales"]}
                />
                <Area
                  type="monotone"
                  dataKey="sales"
                  stroke="#1d4ed8"
                  strokeWidth={2}
                  fill="url(#salesGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Payment-Wise Sales Summary</CardTitle>
            <CardDescription>Breakdown across Cash, UPI, Card &amp; Credit</CardDescription>
          </CardHeader>
          <CardContent>
            {paymentBreakdown.length === 0 ? (
              <p className="py-16 text-center text-sm text-muted-foreground">
                No completed transactions in selected range.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={paymentBreakdown}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={42}
                        outerRadius={72}
                        paddingAngle={3}
                      >
                        {paymentBreakdown.map((_, idx) => (
                          <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(val: number) => formatCurrency(val, cur)} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-2 text-[15px]">
                  {paymentBreakdown.map((entry, idx) => (
                    <div key={entry.name} className="flex items-center justify-between">
                      <span className="flex items-center gap-2">
                        <span
                          className="h-3 w-3 rounded-full"
                          style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                        />
                        {entry.name}
                      </span>
                      <span className="font-semibold tabular-nums">
                        {formatCurrency(entry.value, cur)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Top Selling Products + Low Stock Alerts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Top-Selling Products</CardTitle>
            <CardDescription>Ranked by net revenue in selected period</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {topSellingProducts.length === 0 ? (
              <p className="py-20 text-center text-sm text-muted-foreground">
                No product sales data in selected period.
              </p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topSellingProducts} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" tick={{ fontSize: 12 }} />
                  <YAxis type="category" dataKey="name" width={140} tick={{ fontSize: 12 }} />
                  <Tooltip formatter={(val: number) => [formatCurrency(val, cur), "Revenue"]} />
                  <Bar dataKey="revenue" fill="#1d4ed8" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Stock Replenishment Alerts</CardTitle>
              <CardDescription>Out-of-stock and low-stock items needing attention</CardDescription>
            </div>
            <Link href="/purchases/new">
              <Button size="xs" variant="outline">
                New Purchase
              </Button>
            </Link>
          </CardHeader>
          <CardContent>
            {isApi && !inventoryAvailable ? (
              <div className="py-10 text-center text-sm text-muted-foreground">
                Stock alerts require Member 1&apos;s Inventory module (`InventoryPort`).
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product / SKU</TableHead>
                    <TableHead>Available</TableHead>
                    <TableHead>Min</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(isApi
                    ? (apiSummary?.inventorySummary?.lowStockItems ?? []).slice(0, 5).map((item) => ({
                        key: item.sellableKey,
                        name: item.name,
                        sku: item.sku,
                        currentStock: item.availableStock,
                        minStock: item.minStock,
                        unit: item.unit,
                      }))
                    : [...outOfStockList, ...lowStockList].slice(0, 5)
                  ).map((item) => (
                    <TableRow key={item.key}>
                      <TableCell>
                        <p className="font-semibold">{item.name}</p>
                        <p className="text-sm text-muted-foreground">{item.sku}</p>
                      </TableCell>
                      <TableCell className="tabular-nums font-semibold">
                        {item.currentStock} {item.unit}
                      </TableCell>
                      <TableCell className="tabular-nums text-muted-foreground">
                        {item.minStock}
                      </TableCell>
                      <TableCell>
                        <Badge variant={item.currentStock === 0 ? "danger" : "warning"}>
                          {item.currentStock === 0 ? "Out of Stock" : "Low Stock"}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                  {((isApi ? (apiSummary?.inventorySummary?.lowStockItems ?? []).length : outOfStockList.length + lowStockList.length) === 0) && (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center text-sm text-muted-foreground py-8">
                        All active items are sufficiently stocked.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Transactions */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Recent POS Transactions</CardTitle>
            <CardDescription>Latest bills generated across counters</CardDescription>
          </div>
          <Link href="/pos/history">
            <Button size="xs" variant="outline">
              View All Sales
            </Button>
          </Link>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Invoice No</TableHead>
                <TableHead>Date &amp; Time</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Items</TableHead>
                <TableHead>Payment</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Grand Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recentRows.map((inv) => (
                <TableRow key={inv.id}>
                  <TableCell className="font-mono font-semibold">
                    <Link
                      href={`/gst/details?invoice=${encodeURIComponent(inv.invoiceNumber)}`}
                      className="text-primary hover:underline"
                    >
                      {inv.invoiceNumber}
                    </Link>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {formatDateTime(inv.createdAt)}
                  </TableCell>
                  <TableCell>{inv.customerName}</TableCell>
                  <TableCell>{inv.itemCount} item(s)</TableCell>
                  <TableCell>
                    <Badge variant="secondary">{PAYMENT_METHOD_LABELS[inv.paymentMethod] || inv.paymentMethod}</Badge>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        inv.status === "COMPLETED"
                          ? "success"
                          : inv.status === "CANCELLED"
                          ? "danger"
                          : "warning"
                      }
                    >
                      {inv.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">
                    {formatCurrency(inv.grandTotal, cur)}
                  </TableCell>
                </TableRow>
              ))}
              {recentRows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="py-8 text-center text-sm text-muted-foreground">
                    No sales transactions recorded yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

function totalProductsCountString(count: number): string {
  return String(count);
}
