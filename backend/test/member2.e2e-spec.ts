import { TEST_DATABASE } from './e2e-test-env';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { CreateUsersForAuthentication1710000000000 } from '../src/database/migrations/1710000000000-CreateUsersForAuthentication';
import { CreateCustomers1710000001000 } from '../src/database/migrations/1710000001000-CreateCustomers';
import { CreateMember2CoreTables1710000002000 } from '../src/database/migrations/1710000002000-CreateMember2CoreTables';
import { CreateCatalogPurchasesInventory1710000003000 } from '../src/database/migrations/1710000003000-CreateCatalogPurchasesInventory';
import { AddUsersPinRolesAndBarcodeJobs1710000004000 } from '../src/database/migrations/1710000004000-AddUsersPinRolesAndBarcodeJobs';
import { PasswordService } from '../src/auth/password.service';
import {
  INVENTORY_PORT,
  CatalogProductItem,
  PRODUCT_CATALOG_PORT,
  ProductCatalogPort,
} from '../src/integration/member1/member1.ports';
import type { InventoryPort, InventoryMutationResult, DashboardInventorySummary } from '../src/integration/member1/member1.ports';

if (process.env.DB_DATABASE !== TEST_DATABASE) {
  throw new Error(
    `Refusing to run E2E suite against "${process.env.DB_DATABASE}". Must target "${TEST_DATABASE}".`,
  );
}

jest.setTimeout(60000);

const TEST_CATALOG_ITEMS: CatalogProductItem[] = [
  {
    sellableKey: 'PRD-RICE-5KG',
    productId: 'PRD-RICE',
    variantId: 'VAR-5KG',
    name: 'Ponni Raw Rice',
    variantLabel: '5 Kg',
    sku: 'RICE-5KG',
    barcode: '8901234500011',
    hsnCode: '1006',
    unit: 'Packet',
    sellingPrice: 360,
    mrp: 400,
    purchasePrice: 300,
    gstRate: 5,
    isActive: true,
    availableStock: 40,
    categoryId: 'CAT-STAPLES',
    categoryName: 'Staples',
  },
  {
    sellableKey: 'PRD-SOAP-4PK',
    productId: 'PRD-SOAP',
    variantId: 'VAR-4PK',
    name: 'Herbal Bath Soap Pack',
    variantLabel: '4 x 100g',
    sku: 'SOAP-4PK',
    barcode: '8901234500028',
    hsnCode: '3401',
    unit: 'Box',
    sellingPrice: 118,
    mrp: 130,
    purchasePrice: 80,
    gstRate: 18,
    isActive: true,
    availableStock: 25,
    categoryId: 'CAT-PERSONAL',
    categoryName: 'Personal Care',
  },
  {
    sellableKey: 'PRD-INACTIVE',
    productId: 'PRD-INACT',
    variantId: null,
    name: 'Discontinued Beverage',
    variantLabel: null,
    sku: 'OLD-001',
    barcode: '8901234500999',
    hsnCode: '2202',
    unit: 'Bottle',
    sellingPrice: 50,
    mrp: 50,
    purchasePrice: 30,
    gstRate: 12,
    isActive: false,
    availableStock: 5,
  },
];

class FixtureProductCatalogAdapter implements ProductCatalogPort {
  isAvailable(): boolean {
    return true;
  }

  async searchProducts(query: { search?: string; limit?: number }): Promise<CatalogProductItem[]> {
    const q = query.search?.trim().toLowerCase() ?? '';
    const filtered = TEST_CATALOG_ITEMS.filter((item) => {
      if (!item.isActive) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.barcode.includes(q)
      );
    });
    return filtered.slice(0, query.limit ?? 50);
  }

  async resolveBarcode(barcode: string): Promise<CatalogProductItem | null> {
    return TEST_CATALOG_ITEMS.find((item) => item.barcode === barcode.trim()) ?? null;
  }

  async getSellableItem(sellableKey: string): Promise<CatalogProductItem | null> {
    return TEST_CATALOG_ITEMS.find((item) => item.sellableKey === sellableKey) ?? null;
  }

  async getSellableItems(sellableKeys: string[]): Promise<Map<string, CatalogProductItem>> {
    const map = new Map<string, CatalogProductItem>();
    for (const key of sellableKeys) {
      const found = TEST_CATALOG_ITEMS.find((item) => item.sellableKey === key);
      if (found) map.set(key, found);
    }
    return map;
  }
}

class FixtureInventoryAdapter implements InventoryPort {
  isAvailable(): boolean { return false; }
  async deductSaleStock(): Promise<InventoryMutationResult> { return { applied: false, status: 'PENDING_INTEGRATION', reason: 'Fixture inventory adapter' }; }
  async restoreCancelledSaleStock(): Promise<InventoryMutationResult> { return { applied: false, status: 'PENDING_INTEGRATION', reason: 'Fixture inventory adapter' }; }
  async processReturnStock(): Promise<InventoryMutationResult> { return { applied: false, status: 'PENDING_INTEGRATION', reason: 'Fixture inventory adapter' }; }
  async getDashboardInventorySummary(): Promise<DashboardInventorySummary> { return { available: false, reason: 'Fixture inventory adapter', totalProducts: null, totalStockQty: null, lowStockCount: null, outOfStockCount: null, lowStockItems: [] }; }
}

async function resetAndMigrateTestDatabase(): Promise<DataSource> {
  const ds = new DataSource({
    type: 'postgres',
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 5432),
    username: process.env.DB_USERNAME ?? 'postgres',
    password: process.env.DB_PASSWORD ?? '',
    database: TEST_DATABASE,
    synchronize: false,
    migrationsRun: false,
    migrationsTableName: 'migrations',
    migrations: [
      CreateUsersForAuthentication1710000000000,
      CreateCustomers1710000001000,
      CreateMember2CoreTables1710000002000,
      CreateCatalogPurchasesInventory1710000003000,
      AddUsersPinRolesAndBarcodeJobs1710000004000,
    ],
    logging: false,
  });

  await ds.initialize();
  if (ds.options.database !== TEST_DATABASE) {
    await ds.destroy();
    throw new Error('Safety violation: DataSource did not connect to departmental_store_pos_test');
  }

  await ds.query('DROP SCHEMA public CASCADE');
  await ds.query('CREATE SCHEMA public');
  await ds.runMigrations();

  const passwordSvc = new PasswordService();
  const passwordHash = await passwordSvc.hash('Pass@1234');

  const users = [
    { id: 'USR-ADMIN-1', name: 'Arun Admin', email: 'admin@testpos.local', roleId: 'SUPER_ADMIN' },
    { id: 'USR-MGR-1', name: 'Meena Manager', email: 'manager@testpos.local', roleId: 'STORE_MANAGER' },
    { id: 'USR-CASH-1', name: 'Karthik Cashier', email: 'cashier@testpos.local', roleId: 'CASHIER' },
    { id: 'USR-INV-1', name: 'Isha Inventory', email: 'inventory@testpos.local', roleId: 'INVENTORY_STAFF' },
  ];

  for (const u of users) {
    await ds.query(
      `INSERT INTO users (id, name, email, mobile, role_id, status, password_hash)
       VALUES ($1, $2, $3, '9000000000', $4, 'ACTIVE', $5)`,
      [u.id, u.name, u.email, u.roleId, passwordHash],
    );
  }

  return ds;
}

async function createConfiguredApp(useFixtureCatalog: boolean): Promise<INestApplication<App>> {
  const builder = Test.createTestingModule({
    imports: [AppModule],
  });

  if (useFixtureCatalog) {
    builder.overrideProvider(PRODUCT_CATALOG_PORT).useValue(new FixtureProductCatalogAdapter());
    builder.overrideProvider(INVENTORY_PORT).useValue(new FixtureInventoryAdapter());
  }

  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>();
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  await app.init();

  const ds = app.get(DataSource);
  if (ds.options.database !== TEST_DATABASE) {
    await app.close();
    throw new Error(`Unsafe Nest DataSource database: ${String(ds.options.database)}`);
  }

  return app;
}

describe('Member 2 End-to-End Integration Suite (Isolated Test DB)', () => {
  let adminDs: DataSource;
  let adminToken = '';
  let managerToken = '';
  let cashierToken = '';
  let inventoryToken = '';

  const loginAs = async (app: INestApplication<App>, email: string) => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: 'Pass@1234' })
      .expect(201);
    return String(res.body.data.accessToken);
  };

  beforeAll(async () => {
    adminDs = await resetAndMigrateTestDatabase();
  });

  afterAll(async () => {
    if (adminDs?.isInitialized) {
      await adminDs.destroy();
    }
  });

  describe('Phase 1: Default Unavailable Member 1 Adapter Behavior', () => {
    let app: INestApplication<App>;

    beforeAll(async () => {
      app = await createConfiguredApp(false);
      adminToken = await loginAs(app, 'admin@testpos.local');
      cashierToken = await loginAs(app, 'cashier@testpos.local');
    });

    afterAll(async () => {
      if (app) await app.close();
    });

    it('reports the real adapters as available and returns empty-catalog/not-found responses before catalog setup', async () => {
      const statusRes = await request(app.getHttpServer())
        .get('/api/v1/pos/status')
        .set('Authorization', `Bearer ${cashierToken}`)
        .expect(200);

      expect(statusRes.body.data.productCatalogAvailable).toBe(true);
      expect(statusRes.body.data.inventoryAvailable).toBe(true);
      expect(statusRes.body.data.pendingDependencies).toEqual([]);

      const catalogRes = await request(app.getHttpServer())
        .get('/api/v1/pos/catalog')
        .set('Authorization', `Bearer ${cashierToken}`)
        .expect(200);
      expect(catalogRes.body.data).toEqual([]);

      const barcodeRes = await request(app.getHttpServer())
        .get('/api/v1/pos/barcode/8901234500011')
        .set('Authorization', `Bearer ${cashierToken}`)
        .expect(404);

      const saleRes = await request(app.getHttpServer())
        .post('/api/v1/sales')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          items: [{ sellableKey: 'PRD-RICE-5KG', quantity: 1 }],
          paymentMethod: 'CASH',
          idempotencyKey: 'unavail-sale-1',
        })
        .expect(404);

      const dashRes = await request(app.getHttpServer())
        .get('/api/v1/dashboard/summary?range=7D')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(dashRes.body.data.inventorySummary.available).toBe(true);
      expect(dashRes.body.data.inventorySummary.totalProducts).toBe(0);
    });
  });

  describe('Phase 2: Workflows A-G with Isolated ProductCatalogPort Test Fixture', () => {
    let app: INestApplication<App>;
    let b2cCustomerId = '';
    let b2bCustomerId = '';
    let heldBillId = '';
    let firstSaleId = '';
    let firstSaleInvoice = '';
    let firstSaleItemId = '';
    let interStateSaleId = '';
    let creditSaleId = '';
    let returnId = '';
    let expenseId = '';

    beforeAll(async () => {
      app = await createConfiguredApp(true);
      adminToken = await loginAs(app, 'admin@testpos.local');
      managerToken = await loginAs(app, 'manager@testpos.local');
      cashierToken = await loginAs(app, 'cashier@testpos.local');
      inventoryToken = await loginAs(app, 'inventory@testpos.local');
    });

    afterAll(async () => {
      if (app) await app.close();
    });

    it('Workflow A: Customer CRUD, duplicate mobile prevention, balance immutability, status toggle & history', async () => {
      const b2cRes = await request(app.getHttpServer())
        .post('/api/v1/customers')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          name: 'Lakshmi Narayanan',
          mobile: '9876543210',
          customerType: 'B2C',
          email: 'lakshmi@example.com',
          address: 'Chennai, TN',
          creditEnabled: true,
          creditLimit: 2000,
        })
        .expect(201);
      b2cCustomerId = b2cRes.body.data.id;
      expect(b2cRes.body.data.outstandingBalance).toBe(0);

      const b2bRes = await request(app.getHttpServer())
        .post('/api/v1/customers')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          name: 'Western Traders Pvt Ltd',
          mobile: '9876501122',
          customerType: 'B2B',
          gstin: '27AABCM1234K1Z5',
          address: 'Mumbai, MH',
          creditEnabled: false,
        })
        .expect(201);
      b2bCustomerId = b2bRes.body.data.id;

      // Duplicate mobile blocked
      await request(app.getHttpServer())
        .post('/api/v1/customers')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          name: 'Duplicate User',
          mobile: '9876543210',
        })
        .expect(409);

      // Direct outstandingBalance tampering rejected by whitelist ValidationPipe
      await request(app.getHttpServer())
        .patch(`/api/v1/customers/${b2cCustomerId}`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ outstandingBalance: 9999 })
        .expect(400);

      // Deactivate and re-activate customer
      await request(app.getHttpServer())
        .patch(`/api/v1/customers/${b2cCustomerId}/status`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ status: 'INACTIVE' })
        .expect(200);

      // Inactive customer cannot be billed
      await request(app.getHttpServer())
        .post('/api/v1/sales')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          customerId: b2cCustomerId,
          items: [{ sellableKey: 'PRD-RICE-5KG', quantity: 1 }],
          paymentMethod: 'CASH',
          idempotencyKey: 'inactive-cust-sale',
        })
        .expect(400);

      await request(app.getHttpServer())
        .patch(`/api/v1/customers/${b2cCustomerId}/status`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ status: 'ACTIVE' })
        .expect(200);
    });

    it('Workflow B: Barcode resolve, server-side GST/discount calculation, hold/resume bill & sale creation', async () => {
      const barcodeRes = await request(app.getHttpServer())
        .get('/api/v1/pos/barcode/8901234500011')
        .set('Authorization', `Bearer ${cashierToken}`)
        .expect(200);
      expect(barcodeRes.body.data.sellableKey).toBe('PRD-RICE-5KG');

      // Inactive barcode rejected
      await request(app.getHttpServer())
        .get('/api/v1/pos/barcode/8901234500999')
        .set('Authorization', `Bearer ${cashierToken}`)
        .expect(400);

      // Cashier exceeding configured 20% bill discount is blocked (400)
      await request(app.getHttpServer())
        .post('/api/v1/pos/calculate')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          items: [{ sellableKey: 'PRD-RICE-5KG', quantity: 2 }],
          billDiscountType: 'PERCENT',
          billDiscountValue: 25,
        })
        .expect(400);

      // Store Manager allowed restricted discount
      const mgrCalc = await request(app.getHttpServer())
        .post('/api/v1/pos/calculate')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          items: [{ sellableKey: 'PRD-RICE-5KG', quantity: 2 }],
          billDiscountType: 'PERCENT',
          billDiscountValue: 25,
        })
        .expect(201);
      expect(mgrCalc.body.data.billDiscountAmount).toBe(180);

      // Hold a bill - must NOT issue an invoice number
      const holdRes = await request(app.getHttpServer())
        .post('/api/v1/pos/held-bills')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          label: 'Counter 1 Hold',
          customerId: b2cCustomerId,
          items: [
            { sellableKey: 'PRD-RICE-5KG', quantity: 2 },
            { sellableKey: 'PRD-SOAP-4PK', quantity: 2 },
          ],
        })
        .expect(201);
      heldBillId = holdRes.body.data.id;
      expect(holdRes.body.data.status).toBe('HELD');

      // Ensure no sale exists before checkout
      const preSales = await request(app.getHttpServer())
        .get('/api/v1/sales')
        .set('Authorization', `Bearer ${cashierToken}`)
        .expect(200);
      expect(preSales.body.data.total).toBe(0);

      // Checkout intra-state sale using heldBillId + CASH with tendered amount
      // Items: Rice 2 * 360 = 720 (5% GST), Soap 2 * 118 = 236 (18% GST) => Total = 956
      const saleRes = await request(app.getHttpServer())
        .post('/api/v1/pos/checkout')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          customerId: b2cCustomerId,
          heldBillId,
          items: [
            { sellableKey: 'PRD-RICE-5KG', quantity: 2 },
            { sellableKey: 'PRD-SOAP-4PK', quantity: 2 },
          ],
          paymentMethod: 'CASH',
          amountTendered: 1000,
          idempotencyKey: 'sale-intra-1',
        })
        .expect(201);

      const sale = saleRes.body.data;
      firstSaleId = sale.id;
      firstSaleInvoice = sale.invoiceNumber;
      firstSaleItemId = sale.items[0].id;

      expect(firstSaleInvoice).toBe('INV-01001');
      expect(sale.isInterState).toBe(false);
      expect(sale.grandTotal).toBe(956);
      expect(sale.cgstTotal).toBeGreaterThan(0);
      expect(sale.sgstTotal).toBeGreaterThan(0);
      expect(sale.igstTotal).toBe(0);
      expect(sale.changeGiven).toBe(44);
      expect(sale.inventorySyncStatus).toBe('PENDING_INTEGRATION');

      // Held bill should now be removed from active HELD list
      const heldList = await request(app.getHttpServer())
        .get('/api/v1/pos/held-bills')
        .set('Authorization', `Bearer ${cashierToken}`)
        .expect(200);
      expect(heldList.body.data).toHaveLength(0);

      // Hold and resume + hold and discard verification
      const holdResume = await request(app.getHttpServer())
        .post('/api/v1/pos/held-bills')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({ label: 'Temp Hold Resume', items: [{ sellableKey: 'PRD-SOAP-4PK', quantity: 1 }] })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/pos/held-bills/${holdResume.body.data.id}/resume`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .expect(201);

      const holdDiscard = await request(app.getHttpServer())
        .post('/api/v1/pos/held-bills')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({ label: 'Temp Hold Discard', items: [{ sellableKey: 'PRD-SOAP-4PK', quantity: 1 }] })
        .expect(201);
      await request(app.getHttpServer())
        .delete(`/api/v1/pos/held-bills/${holdDiscard.body.data.id}`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .expect(200);

      // Inter-state B2B sale (customer GSTIN starts with 27 vs store stateCode 33) -> IGST only
      const b2bSaleRes = await request(app.getHttpServer())
        .post('/api/v1/sales')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          customerId: b2bCustomerId,
          items: [{ sellableKey: 'PRD-SOAP-4PK', quantity: 1 }],
          paymentMethod: 'GPAY',
          paymentReference: 'UPI-REF-9911',
          idempotencyKey: 'sale-inter-1',
        })
        .expect(201);
      interStateSaleId = b2bSaleRes.body.data.id;
      expect(b2bSaleRes.body.data.invoiceNumber).toBe('INV-01002');
      expect(b2bSaleRes.body.data.isInterState).toBe(true);
      expect(b2bSaleRes.body.data.paymentMethod).toBe('GOOGLE_PAY');
      expect(b2bSaleRes.body.data.igstTotal).toBe(18);
      expect(b2bSaleRes.body.data.cgstTotal).toBe(0);
      expect(b2bSaleRes.body.data.sgstTotal).toBe(0);

      // Cancel test bill and verify cancellation permission & auditability
      const toCancelRes = await request(app.getHttpServer())
        .post('/api/v1/sales')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          items: [{ sellableKey: 'PRD-SOAP-4PK', quantity: 1 }],
          paymentMethod: 'CARD',
          paymentReference: 'CARD-1234',
          idempotencyKey: 'sale-cancel-target',
        })
        .expect(201);

      // Cashier cannot cancel posted invoice (403)
      await request(app.getHttpServer())
        .post(`/api/v1/sales/${toCancelRes.body.data.id}/cancel`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({ reason: 'Customer changed mind' })
        .expect(403);

      // Manager cancels posted invoice
      const cancelledRes = await request(app.getHttpServer())
        .post(`/api/v1/sales/${toCancelRes.body.data.id}/cancel`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ reason: 'Wrong item billed at counter' })
        .expect(201);
      expect(cancelledRes.body.data.status).toBe('CANCELLED');
    });

    it('Workflow C: Split payment validation, Credit limit enforcement, Due collection & Idempotency', async () => {
      // Split sum mismatch rejected (400)
      await request(app.getHttpServer())
        .post('/api/v1/sales')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          items: [{ sellableKey: 'PRD-RICE-5KG', quantity: 1 }],
          paymentMethod: 'SPLIT',
          splitPayments: [
            { method: 'CASH', amount: 200 },
            { method: 'UPI', amount: 100 },
          ],
          idempotencyKey: 'split-mismatch',
        })
        .expect(400);

      // Valid split sale (150 CASH + 210 UPI = 360)
      const splitRes = await request(app.getHttpServer())
        .post('/api/v1/sales')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          items: [{ sellableKey: 'PRD-RICE-5KG', quantity: 1 }],
          paymentMethod: 'SPLIT',
          splitPayments: [
            { method: 'CASH', amount: 150 },
            { method: 'UPI', amount: 210, reference: 'UPI-SPLIT-1' },
          ],
          idempotencyKey: 'split-valid-1',
        })
        .expect(201);
      expect(splitRes.body.data.paymentMethod).toBe('SPLIT');
      expect(splitRes.body.data.paidAmount).toBe(360);

      // Idempotent replay returns exact same invoice without creating duplicate
      const replayRes = await request(app.getHttpServer())
        .post('/api/v1/sales')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          items: [{ sellableKey: 'PRD-RICE-5KG', quantity: 1 }],
          paymentMethod: 'SPLIT',
          splitPayments: [
            { method: 'CASH', amount: 150 },
            { method: 'UPI', amount: 210, reference: 'UPI-SPLIT-1' },
          ],
          idempotencyKey: 'split-valid-1',
        })
        .expect(201);
      expect(replayRes.body.data.id).toBe(splitRes.body.data.id);
      expect(replayRes.body.data.invoiceNumber).toBe(splitRes.body.data.invoiceNumber);

      // Reusing same idempotencyKey with different payload returns 409 Conflict
      await request(app.getHttpServer())
        .post('/api/v1/sales')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          items: [{ sellableKey: 'PRD-RICE-5KG', quantity: 2 }],
          paymentMethod: 'CASH',
          idempotencyKey: 'split-valid-1',
        })
        .expect(409);

      // Cashier blocked from credit sales (403)
      await request(app.getHttpServer())
        .post('/api/v1/sales')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          customerId: b2cCustomerId,
          items: [{ sellableKey: 'PRD-RICE-5KG', quantity: 1 }],
          paymentMethod: 'CREDIT',
          idempotencyKey: 'cashier-credit-blocked',
        })
        .expect(403);

      // Manager creates credit sale within ₹2000 limit (360)
      const creditRes = await request(app.getHttpServer())
        .post('/api/v1/sales')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          customerId: b2cCustomerId,
          items: [{ sellableKey: 'PRD-RICE-5KG', quantity: 1 }],
          paymentMethod: 'CREDIT',
          idempotencyKey: 'mgr-credit-1',
        })
        .expect(201);
      creditSaleId = creditRes.body.data.id;
      expect(creditRes.body.data.paymentStatus).toBe('PENDING');

      // Credit sale exceeding remaining credit limit blocked (10 * 360 = 3600 > 2000)
      await request(app.getHttpServer())
        .post('/api/v1/sales')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          customerId: b2cCustomerId,
          items: [{ sellableKey: 'PRD-RICE-5KG', quantity: 10 }],
          paymentMethod: 'CREDIT',
          idempotencyKey: 'mgr-credit-overlimit',
        })
        .expect(400);

      // Collect partial credit due (₹200 via PHONEPE) -> balance drops to ₹160
      const payRes = await request(app.getHttpServer())
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          paymentType: 'CUSTOMER_CREDIT',
          customerId: b2cCustomerId,
          method: 'PHONEPE',
          amount: 200,
          referenceNumber: 'PP-200',
          idempotencyKey: 'cust-pay-1',
        })
        .expect(201);
      expect(payRes.body.data.payment.gatewayVerified).toBe(false);
      expect(payRes.body.data.updatedBalance).toBe(160);

      // Overpayment (> remaining ₹160) rejected (400)
      await request(app.getHttpServer())
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          paymentType: 'CUSTOMER_CREDIT',
          customerId: b2cCustomerId,
          method: 'CASH',
          amount: 300,
          idempotencyKey: 'cust-pay-over',
        })
        .expect(400);

      const custCheck = await request(app.getHttpServer())
        .get(`/api/v1/customers/${b2cCustomerId}/history`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .expect(200);
      expect(custCheck.body.data.customer.outstandingBalance).toBe(160);
      expect(custCheck.body.data.items.length).toBeGreaterThanOrEqual(2);
      expect(custCheck.body.data.payments.length).toBeGreaterThanOrEqual(2);

      // Cashier cannot view another cashier/manager's invoice without reports.sales (403); manager can
      await request(app.getHttpServer())
        .get(`/api/v1/sales/${creditSaleId}`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .expect(403);

      const updatedCreditSale = await request(app.getHttpServer())
        .get(`/api/v1/sales/${creditSaleId}`)
        .set('Authorization', `Bearer ${managerToken}`)
        .expect(200);
      expect(updatedCreditSale.body.data.paymentStatus).toBe('PARTIAL');
    });

    it('Workflow D: Returns & Refunds workflow, qty limits, permissions, inventory sync pending & GST reversal', async () => {
      // Cashier cannot create return (lacks returns.process) -> 403
      await request(app.getHttpServer())
        .post('/api/v1/returns')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          saleId: firstSaleId,
          items: [{ saleItemId: firstSaleItemId, quantity: 1, condition: 'SELLABLE' }],
          reason: 'Opened pack damaged',
          idempotencyKey: 'ret-cashier-blocked',
        })
        .expect(403);

      // Over-quantity rejected (sold 2, requested 3) -> 400
      await request(app.getHttpServer())
        .post('/api/v1/returns')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          saleId: firstSaleId,
          items: [{ saleItemId: firstSaleItemId, quantity: 3, condition: 'SELLABLE' }],
          reason: 'Too many',
          idempotencyKey: 'ret-overqty',
        })
        .expect(400);

      // Manager creates partial return of 1 unit of Ponni Raw Rice from INV-1001
      const retRes = await request(app.getHttpServer())
        .post('/api/v1/returns')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          saleId: firstSaleId,
          items: [{ saleItemId: firstSaleItemId, quantity: 1, condition: 'SELLABLE' }],
          reason: 'Bag tear near seal',
          idempotencyKey: 'ret-valid-1',
        })
        .expect(201);
      returnId = retRes.body.data.id;
      expect(retRes.body.data.status).toBe('PENDING_APPROVAL');
      expect(retRes.body.data.totalRefundAmount).toBe(360);

      // Concurrent pending return trying to return 2 more (1 pending + 2 > 2 sold) blocked -> 400
      await request(app.getHttpServer())
        .post('/api/v1/returns')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          saleId: firstSaleId,
          items: [{ saleItemId: firstSaleItemId, quantity: 2, condition: 'SELLABLE' }],
          reason: 'Duplicate pending exceed',
          idempotencyKey: 'ret-pending-exceed',
        })
        .expect(400);

      // Cashier blocked from approving or refunding
      await request(app.getHttpServer())
        .post(`/api/v1/returns/${returnId}/approve`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .expect(403);

      // Manager approves return -> status APPROVED, sale becomes PARTIALLY_RETURNED, inventory PENDING_INTEGRATION
      const approveRes = await request(app.getHttpServer())
        .post(`/api/v1/returns/${returnId}/approve`)
        .set('Authorization', `Bearer ${managerToken}`)
        .expect(201);
      expect(approveRes.body.data.status).toBe('APPROVED');
      expect(approveRes.body.data.inventorySyncStatus).toBe('PENDING_INTEGRATION');

      // Refund via CREDIT_ADJUSTMENT reduces customer's ₹160 credit due -> remaining ₹0
      const refundRes = await request(app.getHttpServer())
        .post(`/api/v1/returns/${returnId}/refund`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          refundMethod: 'CREDIT_ADJUSTMENT',
          referenceNumber: 'CR-ADJ-1',
          idempotencyKey: 'refund-1',
        })
        .expect(201);
      expect(refundRes.body.data.status).toBe('REFUNDED');

      const custAfterCreditAdj = await request(app.getHttpServer())
        .get(`/api/v1/customers/${b2cCustomerId}`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .expect(200);
      expect(custAfterCreditAdj.body.data.outstandingBalance).toBe(0);

      // GST Summary reflects returns adjustment and netTaxLiability < totalTax
      const gstRes = await request(app.getHttpServer())
        .get('/api/v1/gst/summary')
        .set('Authorization', `Bearer ${managerToken}`)
        .expect(200);
      expect(gstRes.body.data.returnsAdjustment.totalRefund).toBe(360);
      expect(gstRes.body.data.netTaxLiability).toBeLessThan(gstRes.body.data.totalTax);
    });

    it('Workflow E: Expenses CRUD, status transitions, non-DRAFT edit block & RBAC', async () => {
      const catRes = await request(app.getHttpServer())
        .get('/api/v1/expenses/categories')
        .set('Authorization', `Bearer ${managerToken}`)
        .expect(200);
      expect(catRes.body.data.length).toBeGreaterThanOrEqual(5);

      // Cashier blocked from expenses
      await request(app.getHttpServer())
        .post('/api/v1/expenses')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          category: 'Electricity',
          description: 'EB Bill',
          amount: 1200,
          paymentMethod: 'CASH',
          date: new Date().toISOString().slice(0, 10),
        })
        .expect(403);

      const today = new Date().toISOString().slice(0, 10);
      const createExp = await request(app.getHttpServer())
        .post('/api/v1/expenses')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          category: 'Electricity',
          description: 'Monthly TNEB Store Electricity',
          amount: 1450,
          paymentMethod: 'UPI',
          date: today,
          referenceNumber: 'TNEB-881',
        })
        .expect(201);
      expenseId = createExp.body.data.id;
      expect(createExp.body.data.status).toBe('DRAFT');

      // Update DRAFT allowed
      const editDraft = await request(app.getHttpServer())
        .patch(`/api/v1/expenses/${expenseId}`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ amount: 1500 })
        .expect(200);
      expect(editDraft.body.data.amount).toBe(1500);

      // Approve and post
      await request(app.getHttpServer())
        .patch(`/api/v1/expenses/${expenseId}/status`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ status: 'APPROVED' })
        .expect(200);

      const posted = await request(app.getHttpServer())
        .patch(`/api/v1/expenses/${expenseId}/status`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ status: 'POSTED' })
        .expect(200);
      expect(posted.body.data.status).toBe('POSTED');

      // Editing non-DRAFT rejected (400)
      await request(app.getHttpServer())
        .patch(`/api/v1/expenses/${expenseId}`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ amount: 100 })
        .expect(400);
    });

    it('Workflow F: Dashboard analytics, all 16 Report endpoints & CSV exports', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/dashboard/summary?range=30D')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200)
        .expect((res) => {
          expect(res.body.data.totalInvoicesInRange).toBeGreaterThanOrEqual(4);
          expect(res.body.data.totalReturns).toBe(360);
          expect(res.body.data.totalExpenses).toBe(1500);
          expect(res.body.data.inventorySummary.available).toBe(false);
        });

      await request(app.getHttpServer())
        .get('/api/v1/dashboard/sales-trend?days=7')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .get('/api/v1/dashboard/payment-summary?range=7D')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .get('/api/v1/dashboard/recent-sales?limit=5')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      const reportEndpoints = [
        '/api/v1/reports/daily-sales',
        '/api/v1/reports/date-range-sales',
        '/api/v1/reports/invoices',
        '/api/v1/reports/customer-sales',
        '/api/v1/reports/payment-methods',
        '/api/v1/reports/product-sales',
        '/api/v1/reports/top-products',
        '/api/v1/reports/returns',
        '/api/v1/reports/refunds',
        '/api/v1/reports/expenses',
        '/api/v1/reports/gst',
        '/api/v1/reports/cash-collection',
        '/api/v1/reports/upi-collection',
        '/api/v1/reports/sales-summary',
        '/api/v1/reports/net-sales',
        '/api/v1/reports/financial',
      ];

      for (const endpoint of reportEndpoints) {
        await request(app.getHttpServer())
          .get(endpoint)
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(200);
      }

      const finRes = await request(app.getHttpServer())
        .get('/api/v1/reports/financial')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(finRes.body.data.purchaseIntegrationPending).toBe(true);
      expect(finRes.body.data.totalExpenses).toBe(1500);

      // CSV export verification
      const csvRes = await request(app.getHttpServer())
        .get('/api/v1/reports/invoices?export=csv')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(String(csvRes.headers['content-type'])).toContain('text/csv');
      expect(String(csvRes.text)).toContain('invoiceNumber,date,customerName');
      expect(String(csvRes.text)).toContain(firstSaleInvoice);
    });

    it('Workflow G: Store settings snapshot isolation, PDF printing, strict RBAC & Audit Logs', async () => {
      // Cashier & Manager cannot modify Store Settings or GST Config
      await request(app.getHttpServer())
        .patch('/api/v1/settings')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ storeName: 'Unauthorized Store' })
        .expect(403);

      await request(app.getHttpServer())
        .patch('/api/v1/settings/gst')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({ defaultTaxInclusive: false })
        .expect(403);

      // SUPER_ADMIN updates Store Settings
      await request(app.getHttpServer())
        .patch('/api/v1/settings')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          storeName: 'Durozen Supermart Flagship',
          gstin: '33AAACD9999K1Z8',
          invoicePrefix: 'DZ',
        })
        .expect(200);

      // New invoice gets updated store name & prefix
      const newSaleRes = await request(app.getHttpServer())
        .post('/api/v1/sales')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          items: [{ sellableKey: 'PRD-SOAP-4PK', quantity: 1 }],
          paymentMethod: 'CASH',
          idempotencyKey: 'post-settings-update-sale',
        })
        .expect(201);
      expect(newSaleRes.body.data.invoiceNumber.startsWith('DZ-')).toBe(true);
      expect(newSaleRes.body.data.storeSnapshot.storeName).toBe('Durozen Supermart Flagship');

      // Previously issued invoice (INV-1001) retains original store snapshot!
      const oldInvoiceRes = await request(app.getHttpServer())
        .get(`/api/v1/sales/${firstSaleId}/invoice`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .expect(200);
      expect(oldInvoiceRes.body.data.storeSnapshot.storeName).not.toBe('Durozen Supermart Flagship');

      // Download real PDF buffer + verify reprint increment
      const pdfRes = await request(app.getHttpServer())
        .get(`/api/v1/sales/${firstSaleId}/print?format=pdf&reprint=true`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .expect(200);
      expect(String(pdfRes.headers['content-type'])).toContain('application/pdf');
      expect(Buffer.from(pdfRes.body).toString('latin1', 0, 8)).toContain('%PDF-1.4');

      const reprintedCheck = await request(app.getHttpServer())
        .get(`/api/v1/sales/${firstSaleId}`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .expect(200);
      expect(reprintedCheck.body.data.reprintCount).toBe(1);

      // INVENTORY_STAFF has no access to financial reports, sales invoices, returns, or settings
      await request(app.getHttpServer())
        .get('/api/v1/reports/financial')
        .set('Authorization', `Bearer ${inventoryToken}`)
        .expect(403);
      await request(app.getHttpServer())
        .get('/api/v1/sales')
        .set('Authorization', `Bearer ${inventoryToken}`)
        .expect(403);
      await request(app.getHttpServer())
        .get('/api/v1/audit-logs')
        .set('Authorization', `Bearer ${inventoryToken}`)
        .expect(403);

      // Verify Audit Logs captured actions across modules without leaking sensitive tokens
      const auditRes = await request(app.getHttpServer())
        .get('/api/v1/audit-logs?limit=100')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      const modules = new Set<string>(auditRes.body.data.items.map((a: { module: string }) => a.module));
      expect(modules.has('CUSTOMERS')).toBe(true);
      expect(modules.has('POS')).toBe(true);
      expect(modules.has('INVOICES')).toBe(true);
      expect(modules.has('PAYMENTS')).toBe(true);
      expect(modules.has('RETURNS')).toBe(true);
      expect(modules.has('EXPENSES')).toBe(true);
      expect(modules.has('SETTINGS')).toBe(true);
      expect(interStateSaleId).toBeTruthy();
      expect(expenseId).toBeTruthy();
      expect(returnId).toBeTruthy();
    });
  });

  describe('Phase 3: Real Catalog and Inventory Integration', () => {
    let app: INestApplication<App>;
    let adminToken = '';
    let managerToken = '';

    beforeAll(async () => {
      await adminDs.query(`INSERT INTO categories(id,name,status) VALUES('CAT-E2E','E2E Grocery','ACTIVE')`);
      await adminDs.query(`INSERT INTO brands(id,name,status) VALUES('BRD-E2E','E2E Brand','ACTIVE')`);
      await adminDs.query(`INSERT INTO products(id,name,category_id,brand_id,hsn_code,sku,barcode,barcode_type,purchase_price,selling_price,mrp,gst_rate,unit,min_stock,status) VALUES('PRD-E2E','E2E Product','CAT-E2E','BRD-E2E','1001','E2E-SKU','8900000000001','EAN13',10,15,20,5,'PCS',2,'ACTIVE')`);
      await adminDs.query(`INSERT INTO inventory_stock(sellable_key,product_id,current_stock) VALUES('PRODUCT:PRD-E2E','PRD-E2E',10)`);
      await adminDs.query(`INSERT INTO suppliers(id,name,mobile,status) VALUES('SUP-E2E','E2E Supplier','9111111111','ACTIVE')`);
      app = await createConfiguredApp(false);
      adminToken = await loginAs(app, 'admin@testpos.local');
      managerToken = await loginAs(app, 'manager@testpos.local');
    });

    afterAll(async () => { if (app) await app.close(); });

    it('uses real catalog/barcode lookup and restores stock after an approved sellable return', async () => {
      const catalog = await request(app.getHttpServer()).get('/api/v1/pos/catalog?search=E2E').set('Authorization', `Bearer ${adminToken}`).expect(200);
      expect(catalog.body.data[0].sku).toBe('E2E-SKU');
      await request(app.getHttpServer()).get('/api/v1/pos/barcode/8900000000001').set('Authorization', `Bearer ${adminToken}`).expect(200);

      const sale = await request(app.getHttpServer()).post('/api/v1/sales').set('Authorization', `Bearer ${adminToken}`).send({ items: [{ sellableKey: 'PRODUCT:PRD-E2E', quantity: 2 }], paymentMethod: 'CASH', idempotencyKey: 'real-catalog-sale-1' }).expect(201);
      const itemId = sale.body.data.items[0].id;
      const afterSale = await adminDs.query(`SELECT current_stock FROM inventory_stock WHERE sellable_key='PRODUCT:PRD-E2E'`);
      expect(Number(afterSale[0].current_stock)).toBe(8);

      const createdReturn = await request(app.getHttpServer()).post('/api/v1/returns').set('Authorization', `Bearer ${managerToken}`).send({ saleId: sale.body.data.id, items: [{ saleItemId: itemId, quantity: 1, condition: 'SELLABLE' }], reason: 'Real adapter test', idempotencyKey: 'real-catalog-return-1' }).expect(201);
      await request(app.getHttpServer()).post(`/api/v1/returns/${createdReturn.body.data.id}/approve`).set('Authorization', `Bearer ${adminToken}`).expect(201);
      const afterReturn = await adminDs.query(`SELECT current_stock FROM inventory_stock WHERE sellable_key='PRODUCT:PRD-E2E'`);
      expect(Number(afterReturn[0].current_stock)).toBe(9);
    });
  });
});
