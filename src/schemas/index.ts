import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(4, "Password must be at least 4 characters"),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email("Enter a valid registered email address"),
});

export const resetPasswordSchema = z
  .object({
    token: z.string().min(4, "Enter a valid reset code"),
    newPassword: z.string().min(6, "Password must be at least 6 characters"),
    confirmPassword: z.string().min(6, "Confirm your new password"),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const userSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  email: z.string().email("Enter a valid email address"),
  mobile: z.string().regex(/^[0-9]{10}$/, "Enter a valid 10-digit mobile number"),
  roleId: z.enum(["SUPER_ADMIN", "STORE_MANAGER", "CASHIER", "INVENTORY_STAFF"]),
  status: z.enum(["ACTIVE", "INACTIVE"]),
  pinCode: z
    .string()
    .regex(/^[0-9]{4}$/, "PIN must be 4 digits")
    .optional()
    .or(z.literal("")),
});

export const categorySchema = z.object({
  name: z.string().min(2, "Category name is required"),
  description: z.string().optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]),
});

export const brandSchema = z.object({
  name: z.string().min(2, "Brand name is required"),
  description: z.string().optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]),
});

export const productVariantSchema = z.object({
  id: z.string().optional(),
  sku: z.string().min(2, "Variant SKU is required"),
  barcode: z.string().optional(),
  barcodeType: z.enum(["CODE128", "EAN13", "EAN8"]).default("CODE128"),
  size: z.string().optional(),
  weight: z.string().optional(),
  color: z.string().optional(),
  packagingQty: z.string().optional(),
  purchasePrice: z.coerce.number().min(0, "Must be >= 0"),
  sellingPrice: z.coerce.number().min(0.01, "Must be > 0"),
  mrp: z.coerce.number().min(0.01, "Must be > 0"),
  currentStock: z.coerce.number().int().min(0, "Cannot be negative"),
  minStock: z.coerce.number().int().min(0, "Cannot be negative"),
  status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
});

export const productSchema = z
  .object({
    name: z.string().min(2, "Product name is required"),
    categoryId: z.string().min(1, "Select a category"),
    subcategoryId: z.string().optional(),
    brandId: z.string().min(1, "Select a brand"),
    hsnCode: z.string().min(2, "HSN/SAC code is required"),
    sku: z.string().min(2, "SKU is required"),
    barcode: z.string().optional(),
    barcodeType: z.enum(["CODE128", "EAN13", "EAN8"]).default("CODE128"),
    purchasePrice: z.coerce.number().min(0, "Purchase price cannot be negative"),
    sellingPrice: z.coerce.number().min(0.01, "Selling price must be greater than 0"),
    mrp: z.coerce.number().min(0.01, "MRP must be greater than 0"),
    gstRate: z.coerce.number().min(0).max(28),
    unit: z.string().min(1, "Unit is required"),
    openingStock: z.coerce.number().int().min(0, "Opening stock cannot be negative"),
    minStock: z.coerce.number().int().min(0, "Minimum stock cannot be negative"),
    imageUrl: z.string().optional(),
    status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
    expiryTracking: z.boolean().default(false),
    expiryDate: z.string().optional(),
    hasVariants: z.boolean().default(false),
    variants: z.array(productVariantSchema).default([]),
  })
  .refine((data) => data.mrp >= data.sellingPrice, {
    message: "MRP cannot be less than Selling Price",
    path: ["mrp"],
  });

export const supplierSchema = z.object({
  name: z.string().min(2, "Supplier name is required"),
  contactPerson: z.string().min(2, "Contact person is required"),
  mobile: z.string().regex(/^[0-9]{10}$/, "Enter a valid 10-digit mobile number"),
  email: z.string().email("Invalid email").optional().or(z.literal("")),
  address: z.string().min(4, "Address is required"),
  gstin: z
    .string()
    .regex(/^[0-9A-Z]{15}$/, "GSTIN must be 15 alphanumeric characters")
    .optional()
    .or(z.literal("")),
  openingBalance: z.coerce.number().min(0, "Cannot be negative").default(0),
  status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
});

export const customerSchema = z.object({
  name: z.string().min(2, "Customer name is required"),
  mobile: z.string().regex(/^[0-9]{10}$/, "Enter a valid 10-digit mobile number"),
  customerType: z.enum(["B2B", "B2C"]).default("B2C"),
  email: z.string().email("Invalid email").optional().or(z.literal("")),
  address: z.string().optional(),
  gstin: z
    .string()
    .regex(/^[0-9A-Z]{15}$/, "GSTIN must be 15 alphanumeric characters")
    .optional()
    .or(z.literal("")),
  creditEnabled: z.boolean().default(false),
  creditLimit: z.coerce.number().min(0).default(0),
  status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
});

export const quickCustomerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Customer name must contain at least 2 letters.")
    .max(20, "Customer name cannot exceed 20 characters.")
    .regex(/^[\p{L} ]+$/u, "Use letters and spaces only."),
  mobile: z.string().regex(/^[0-9]{10}$/, "Enter exactly 10 digits."),
});

export const expenseSchema = z.object({
  category: z.enum([
    "Electricity",
    "Rent",
    "Staff Salary",
    "Transportation",
    "Maintenance",
    "Other Expenses",
  ]),
  description: z.string().min(3, "Description is required"),
  amount: z.coerce.number().min(1, "Amount must be greater than 0"),
  paymentMethod: z.enum(["CASH", "UPI", "GOOGLE_PAY", "PHONEPE", "CARD"]),
  date: z.string().min(1, "Date is required"),
  referenceNumber: z.string().optional(),
  notes: z.string().optional(),
});

export const stockAdjustmentSchema = z.object({
  sellableKey: z.string().min(1, "Select a product"),
  adjustmentType: z.enum(["ADD", "REDUCE", "DAMAGED", "EXPIRED"]),
  quantity: z.coerce.number().int().min(1, "Quantity must be at least 1"),
  reason: z.string().min(3, "Adjustment reason is required"),
});
