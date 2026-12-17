import {
  BarChart3,
  Barcode,
  Building2,
  ClipboardList,
  FileSpreadsheet,
  LayoutDashboard,
  Package,
  ReceiptIndianRupee,
  RotateCcw,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Truck,
  Users,
  Wallet,
  Warehouse,
} from "lucide-react";
import { PermissionKey } from "@/types";

export interface NavChildItem {
  label: string;
  href: string;
  permission?: PermissionKey;
}

export interface NavGroupItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  href?: string;
  permission?: PermissionKey;
  children?: NavChildItem[];
}

export const SIDEBAR_NAV: NavGroupItem[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
    href: "/dashboard",
    permission: "dashboard.view",
  },
  {
    id: "pos",
    label: "POS Billing",
    icon: ShoppingCart,
    permission: "pos.access",
    children: [
      { label: "New Sale", href: "/pos", permission: "pos.access" },
      { label: "Hold Bills", href: "/pos/held", permission: "pos.access" },
      { label: "Sales History", href: "/pos/history", permission: "invoices.view" },
    ],
  },
  {
    id: "products",
    label: "Products",
    icon: Package,
    permission: "products.view",
    children: [
      { label: "All Products", href: "/products", permission: "products.view" },
      { label: "Add Product", href: "/products/new", permission: "products.create" },
      { label: "Product Variants", href: "/products/variants", permission: "products.view" },
      { label: "Categories", href: "/categories", permission: "categories.manage" },
      { label: "Brands", href: "/brands", permission: "brands.manage" },
    ],
  },
  {
    id: "barcode",
    label: "Barcode Management",
    icon: Barcode,
    permission: "barcode.generate",
    children: [
      { label: "Generate Barcode", href: "/barcode", permission: "barcode.generate" },
      { label: "Barcode Search", href: "/barcode/search", permission: "barcode.generate" },
      { label: "Bulk Generation", href: "/barcode/bulk", permission: "barcode.generate" },
      { label: "Label Templates", href: "/barcode/templates", permission: "barcode.print" },
      { label: "Print Labels", href: "/barcode/print", permission: "barcode.print" },
    ],
  },
  {
    id: "purchases",
    label: "Purchases",
    icon: Truck,
    permission: "purchases.view",
    children: [
      { label: "Purchase Entry", href: "/purchases/new", permission: "purchases.create" },
      { label: "Purchase History", href: "/purchases", permission: "purchases.view" },
      { label: "Supplier Payments", href: "/purchases/payments", permission: "purchases.payment" },
    ],
  },
  {
    id: "inventory",
    label: "Inventory",
    icon: Warehouse,
    permission: "inventory.view",
    children: [
      { label: "Current Stock", href: "/inventory", permission: "inventory.view" },
      { label: "Stock Adjustments", href: "/inventory/adjustments", permission: "inventory.adjust" },
      { label: "Low Stock", href: "/inventory/low-stock", permission: "inventory.view" },
      { label: "Out of Stock", href: "/inventory/out-of-stock", permission: "inventory.view" },
      { label: "Damaged Stock", href: "/inventory/damaged", permission: "inventory.view" },
      { label: "Expired Stock", href: "/inventory/expired", permission: "inventory.view" },
      { label: "Stock Movement History", href: "/inventory/movements", permission: "inventory.view" },
    ],
  },
  {
    id: "customers",
    label: "Customers",
    icon: Users,
    permission: "customers.view",
    children: [
      { label: "All Customers", href: "/customers", permission: "customers.view" },
      { label: "Add Customer", href: "/customers/new", permission: "customers.manage" },
      { label: "Customer History", href: "/customers/history", permission: "customers.view" },
    ],
  },
  {
    id: "suppliers",
    label: "Suppliers",
    icon: Building2,
    permission: "suppliers.view",
    children: [
      { label: "All Suppliers", href: "/suppliers", permission: "suppliers.view" },
      { label: "Add Supplier", href: "/suppliers/new", permission: "suppliers.manage" },
      { label: "Supplier History", href: "/suppliers/history", permission: "suppliers.view" },
    ],
  },
  {
    id: "gst",
    label: "GST Invoices",
    icon: ReceiptIndianRupee,
    permission: "invoices.view",
    children: [
      { label: "Invoice List", href: "/gst", permission: "invoices.view" },
      { label: "Invoice Details", href: "/gst/details", permission: "invoices.view" },
      { label: "GST Summary", href: "/gst/summary", permission: "invoices.view" },
    ],
  },
  {
    id: "returns",
    label: "Sales Returns & Refunds",
    icon: RotateCcw,
    href: "/returns",
    permission: "returns.view",
  },
  {
    id: "expenses",
    label: "Expense Management",
    icon: Wallet,
    href: "/expenses",
    permission: "expenses.view",
  },
  {
    id: "reports",
    label: "Reports & Analytics",
    icon: BarChart3,
    children: [
      { label: "Sales Reports", href: "/reports/sales", permission: "reports.sales" },
      { label: "Purchase Reports", href: "/reports/purchases", permission: "reports.purchases" },
      { label: "Inventory Reports", href: "/reports/inventory", permission: "reports.inventory" },
      { label: "Financial Reports", href: "/reports/financial", permission: "reports.financial" },
      { label: "GST Reports", href: "/reports/gst", permission: "reports.gst" },
    ],
  },
  {
    id: "users",
    label: "User Management",
    icon: ShieldCheck,
    href: "/users",
    permission: "users.manage",
  },
  {
    id: "audit-logs",
    label: "Audit Logs",
    icon: ClipboardList,
    href: "/audit-logs",
    permission: "audit.view",
  },
  {
    id: "settings",
    label: "Settings",
    icon: Settings,
    href: "/settings",
    permission: "settings.manage",
  },
];

export const QUICK_REPORT_ICON = FileSpreadsheet;
