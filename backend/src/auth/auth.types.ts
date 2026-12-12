export type RoleId = 'SUPER_ADMIN' | 'STORE_MANAGER' | 'CASHIER' | 'INVENTORY_STAFF';

export const ROLE_PERMISSIONS: Record<RoleId, string[]> = {
  SUPER_ADMIN: [
    'dashboard.view', 'products.view', 'products.create', 'products.edit', 'products.delete', 'products.bulk_price',
    'categories.manage', 'brands.manage', 'barcode.generate', 'barcode.regenerate', 'barcode.print', 'pos.access',
    'pos.manual_add', 'pos.discount_restricted', 'pos.cancel_bill', 'pos.credit_sale', 'invoices.view', 'invoices.reprint',
    'invoices.cancel', 'purchases.view', 'purchases.create', 'purchases.payment', 'inventory.view', 'inventory.adjust',
    'customers.view', 'customers.manage', 'suppliers.view', 'suppliers.manage', 'returns.view', 'returns.process',
    'expenses.view', 'expenses.manage', 'reports.sales', 'reports.purchases', 'reports.inventory', 'reports.financial',
    'reports.gst', 'users.manage', 'audit.view', 'settings.manage',
  ],
  STORE_MANAGER: [
    'dashboard.view', 'products.view', 'products.create', 'products.edit', 'products.bulk_price', 'categories.manage',
    'brands.manage', 'barcode.generate', 'barcode.regenerate', 'barcode.print', 'pos.access', 'pos.manual_add',
    'pos.discount_restricted', 'pos.cancel_bill', 'pos.credit_sale', 'invoices.view', 'invoices.reprint', 'invoices.cancel',
    'purchases.view', 'purchases.create', 'purchases.payment', 'inventory.view', 'inventory.adjust', 'customers.view',
    'customers.manage', 'suppliers.view', 'suppliers.manage', 'returns.view', 'returns.process', 'expenses.view',
    'expenses.manage', 'reports.sales', 'reports.purchases', 'reports.inventory', 'reports.gst', 'audit.view',
  ],
  CASHIER: ['dashboard.view', 'products.view', 'pos.access', 'pos.manual_add', 'invoices.view', 'invoices.reprint', 'customers.view', 'customers.manage', 'returns.view'],
  INVENTORY_STAFF: ['dashboard.view', 'products.view', 'products.create', 'products.edit', 'categories.manage', 'brands.manage', 'barcode.generate', 'barcode.print', 'purchases.view', 'purchases.create', 'inventory.view', 'inventory.adjust', 'suppliers.view', 'reports.inventory'],
};

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  mobile: string;
  roleId: RoleId;
  status: 'ACTIVE' | 'INACTIVE';
  avatarInitials: string;
  createdAt: string;
  role: { id: RoleId; name: string; permissions: string[] };
}

export interface JwtPayload {
  sub: string;
  email: string;
  roleId: RoleId;
  permissions: string[];
  iat: number;
  exp: number;
}
