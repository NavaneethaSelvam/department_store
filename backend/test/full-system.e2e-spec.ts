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

if (process.env.DB_DATABASE !== TEST_DATABASE) {
  throw new Error(
    `Refusing to run full-system E2E against "${process.env.DB_DATABASE}". Must target "${TEST_DATABASE}".`,
  );
}

jest.setTimeout(60000);

async function resetFullTestDb(): Promise<DataSource> {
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
  await ds.query('DROP SCHEMA public CASCADE');
  await ds.query('CREATE SCHEMA public');
  await ds.runMigrations();

  const passwordSvc = new PasswordService();
  const hash = await passwordSvc.hash('Pass@1234');
  await ds.query(
    `INSERT INTO users (id, name, email, mobile, role_id, status, password_hash)
     VALUES ('USR-ADMIN-FS', 'System Admin', 'sysadmin@testpos.local', '9876543210', 'SUPER_ADMIN', 'ACTIVE', $1)`,
    [hash],
  );

  return ds;
}

describe('Full Integrated Store POS System E2E (Isolated Test DB)', () => {
  let ds: DataSource;
  let app: INestApplication<App>;
  let adminToken = '';
  let cashierToken = '';

  let categoryId = '';
  let brandId = '';
  let simpleProductId = '';
  let variantProductId = '';
  let variantId1 = '';
  let limitedProductId = '';
  let supplierId = '';
  let draftPoId = '';
  let saleId = '';

  beforeAll(async () => {
    ds = await resetFullTestDb();
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication<INestApplication<App>>();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'sysadmin@testpos.local', password: 'Pass@1234' })
      .expect(201);
    adminToken = String(loginRes.body.data.accessToken);
  });

  afterAll(async () => {
    if (app) await app.close();
    if (ds?.isInitialized) await ds.destroy();
  });

  it('manages users, roles, supervisor PIN verification, and profile updates', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Branch Manager',
        email: 'branchmgr@testpos.local',
        mobile: '9111111111',
        roleId: 'STORE_MANAGER',
        status: 'ACTIVE',
        password: 'Pass@1234',
        pinCode: '4321',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Front Cashier',
        email: 'frontcashier@testpos.local',
        mobile: '9222222222',
        roleId: 'CASHIER',
        status: 'ACTIVE',
        password: 'Pass@1234',
      })
      .expect(201);

    const cashLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'frontcashier@testpos.local', password: 'Pass@1234' })
      .expect(201);
    cashierToken = String(cashLogin.body.data.accessToken);

    // Cashier is blocked from /users
    await request(app.getHttpServer())
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(403);

    // Cashier can verify supervisor PIN for override
    const pinOk = await request(app.getHttpServer())
      .post('/api/v1/auth/verify-pin')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ pin: '4321' })
      .expect(201);
    expect(pinOk.body.data.authorized).toBe(true);
    expect(pinOk.body.data.authorizer.name).toBe('Branch Manager');

    await request(app.getHttpServer())
      .post('/api/v1/auth/verify-pin')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ pin: '9999' })
      .expect(401);

    const profileRes = await request(app.getHttpServer())
      .patch('/api/v1/auth/profile')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ name: 'Senior Cashier', mobile: '9333333333' })
      .expect(200);
    expect(profileRes.body.data.name).toBe('Senior Cashier');
  });

  it('creates categories, brands, products (simple + variant), bulk prices, and barcode print jobs', async () => {
    const catRes = await request(app.getHttpServer())
      .post('/api/v1/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Grocery Staples', description: 'Daily essentials', status: 'ACTIVE' })
      .expect(201);
    categoryId = catRes.body.data.id;

    await request(app.getHttpServer())
      .patch(`/api/v1/categories/${categoryId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        subcategories: [{ id: 'SUB-1', name: 'Salts & Spices', categoryId, status: 'ACTIVE' }],
      })
      .expect(200);

    const brandRes = await request(app.getHttpServer())
      .post('/api/v1/brands')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Tata Consumer', status: 'ACTIVE' })
      .expect(201);
    brandId = brandRes.body.data.id;

    const p1 = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Tata Salt Iodized 1Kg',
        categoryId,
        subcategoryId: 'SUB-1',
        brandId,
        hsnCode: '25010010',
        sku: 'SALT-1KG',
        barcode: '8904001000011',
        barcodeType: 'EAN13',
        purchasePrice: 20,
        sellingPrice: 25,
        mrp: 28,
        gstRate: 0,
        unit: 'Packet',
        openingStock: 5,
        minStock: 2,
        status: 'ACTIVE',
      })
      .expect(201);
    simpleProductId = p1.body.data.id;

    // Duplicate SKU must fail 409
    await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Duplicate Salt',
        categoryId,
        brandId,
        hsnCode: '25010010',
        sku: 'SALT-1KG',
        barcode: '8904001000099',
        purchasePrice: 20,
        sellingPrice: 25,
        mrp: 28,
        gstRate: 0,
        unit: 'Packet',
        minStock: 2,
      })
      .expect(409);

    const p2 = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Sunflower Cooking Oil',
        categoryId,
        brandId,
        hsnCode: '15121110',
        sku: 'OIL-BASE',
        barcode: '8904001000022',
        purchasePrice: 120,
        sellingPrice: 150,
        mrp: 165,
        gstRate: 5,
        unit: 'Bottle',
        hasVariants: true,
        variants: [
          {
            sku: 'OIL-1L',
            size: '1 Litre',
            purchasePrice: 120,
            sellingPrice: 150,
            mrp: 165,
            currentStock: 10,
            minStock: 3,
            status: 'ACTIVE',
          },
        ],
      })
      .expect(201);
    variantProductId = p2.body.data.id;
    variantId1 = p2.body.data.variants[0].id;

    const pLim = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Single Reserve Tea',
        categoryId,
        brandId,
        hsnCode: '0902',
        sku: 'TEA-RES-1',
        purchasePrice: 100,
        sellingPrice: 140,
        mrp: 150,
        gstRate: 5,
        unit: 'Box',
        openingStock: 1,
        minStock: 1,
      })
      .expect(201);
    limitedProductId = pLim.body.data.id;

    // Bulk price update & print job
    await request(app.getHttpServer())
      .post('/api/v1/products/bulk-prices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        updates: [{ productId: simpleProductId, purchasePrice: 20, sellingPrice: 26, mrp: 28 }],
      })
      .expect(201);

    const pj = await request(app.getHttpServer())
      .post('/api/v1/barcodes/print-jobs')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        template: '40x25',
        printerName: 'Zebra ZD220',
        totalLabels: 10,
        isReprint: false,
        items: [
          {
            sellableKey: `PRODUCT:${simpleProductId}`,
            productId: simpleProductId,
            productName: 'Tata Salt Iodized 1Kg',
            sku: 'SALT-1KG',
            barcode: '8904001000011',
            barcodeType: 'EAN13',
            sellingPrice: 26,
            mrp: 28,
            quantity: 10,
          },
        ],
      })
      .expect(201);
    expect(pj.body.data.totalLabels).toBe(10);

    const lookup = await request(app.getHttpServer())
      .get('/api/v1/barcodes/lookup/8904001000011')
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(200);
    expect(lookup.body.data.sellingPrice).toBe(26);
  });

  it('handles supplier balances, draft->receive purchases, payments, and negative stock guards', async () => {
    const supRes = await request(app.getHttpServer())
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Sri Murugan Traders',
        contactPerson: 'Senthil',
        mobile: '9888877777',
        openingBalance: 1000,
        status: 'ACTIVE',
      })
      .expect(201);
    supplierId = supRes.body.data.id;

    // Create DRAFT purchase -> should NOT increase stock or balance yet
    const poRes = await request(app.getHttpServer())
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId,
        supplierInvoiceNumber: 'SMT-2026-01',
        purchaseDate: '2026-12-13',
        status: 'DRAFT',
        paidAmount: 0,
        idempotencyKey: 'po-draft-1',
        items: [
          {
            sellableKey: `PRODUCT:${simpleProductId}`,
            quantity: 20,
            purchasePrice: 20,
            gstRate: 0,
          },
        ],
      })
      .expect(201);
    draftPoId = poRes.body.data.id;

    const stockBeforeReceive = await ds.query(
      `SELECT current_stock::numeric FROM inventory_stock WHERE sellable_key = $1`,
      [`PRODUCT:${simpleProductId}`],
    );
    expect(Number(stockBeforeReceive[0].current_stock)).toBe(5);

    // Receive DRAFT -> increases stock to 25 and payable to 1400 (1000 opening + 400 purchase)
    const rcvRes = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${draftPoId}/receive`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);
    expect(rcvRes.body.data.status).toBe('RECEIVED');

    const stockAfterReceive = await ds.query(
      `SELECT current_stock::numeric FROM inventory_stock WHERE sellable_key = $1`,
      [`PRODUCT:${simpleProductId}`],
    );
    expect(Number(stockAfterReceive[0].current_stock)).toBe(25);

    // Cannot cancel RECEIVED purchase
    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${draftPoId}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(400);

    // Pay 300 towards PO (PO grandTotal=400, remaining PO due=100, supplier total due=1100); overpayment 5000 fails 400
    await request(app.getHttpServer())
      .post('/api/v1/suppliers/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId,
        purchaseId: draftPoId,
        amount: 300,
        method: 'UPI',
        idempotencyKey: 'sup-pay-1',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/suppliers/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId,
        amount: 5000,
        method: 'CASH',
        idempotencyKey: 'sup-pay-over',
      })
      .expect(400);

    // Inventory adjust: reducing below 0 must fail
    await request(app.getHttpServer())
      .post('/api/v1/inventory/adjust')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sellableKey: `PRODUCT:${simpleProductId}`,
        type: 'DECREASE',
        quantity: 999,
        reason: 'Over-reduction test',
      })
      .expect(400);
  });

  it('prevents concurrent POS overselling, rolls back partial failures, and handles cancel/return stock atomically', async () => {
    // Two concurrent checkouts racing for last 1 unit of limitedProductId
    const [r1, r2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/sales')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          items: [{ sellableKey: `PRODUCT:${limitedProductId}`, quantity: 1 }],
          paymentMethod: 'CASH',
          idempotencyKey: 'race-sale-1',
        }),
      request(app.getHttpServer())
        .post('/api/v1/sales')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          items: [{ sellableKey: `PRODUCT:${limitedProductId}`, quantity: 1 }],
          paymentMethod: 'CASH',
          idempotencyKey: 'race-sale-2',
        }),
    ]);
    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 400]);

    const limStock = await ds.query(
      `SELECT current_stock::numeric FROM inventory_stock WHERE sellable_key = $1`,
      [`PRODUCT:${limitedProductId}`],
    );
    expect(Number(limStock[0].current_stock)).toBe(0);

    // Transaction rollback test: item 1 has stock, item 2 exceeds stock -> item 1 stock untouched
    const preSalt = await ds.query(
      `SELECT current_stock::numeric FROM inventory_stock WHERE sellable_key = $1`,
      [`PRODUCT:${simpleProductId}`],
    );
    await request(app.getHttpServer())
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        items: [
          { sellableKey: `PRODUCT:${simpleProductId}`, quantity: 2 },
          { sellableKey: `VARIANT:${variantId1}`, quantity: 999 },
        ],
        paymentMethod: 'CASH',
        idempotencyKey: 'rollback-sale-1',
      })
      .expect(400);
    const postSalt = await ds.query(
      `SELECT current_stock::numeric FROM inventory_stock WHERE sellable_key = $1`,
      [`PRODUCT:${simpleProductId}`],
    );
    expect(Number(postSalt[0].current_stock)).toBe(Number(preSalt[0].current_stock));

    // Successful sale with 3 units of Tata Salt + 2 units of Oil variant, and idempotent retry
    const salePayload = {
      items: [
        { sellableKey: `PRODUCT:${simpleProductId}`, quantity: 3 },
        { sellableKey: `VARIANT:${variantId1}`, quantity: 2 },
      ],
      paymentMethod: 'CASH',
      idempotencyKey: 'valid-sale-fs-1',
    };
    const sRes1 = await request(app.getHttpServer())
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send(salePayload)
      .expect(201);
    const sRes2 = await request(app.getHttpServer())
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send(salePayload)
      .expect(201);

    saleId = sRes1.body.data.id;
    expect(sRes2.body.data.id).toBe(saleId); // Idempotency preserved

    // Salt: 25 - 3 = 22; Oil variant: 10 - 2 = 8
    const sAfterSale = await ds.query(
      `SELECT current_stock::numeric FROM inventory_stock WHERE sellable_key = $1`,
      [`PRODUCT:${simpleProductId}`],
    );
    expect(Number(sAfterSale[0].current_stock)).toBe(22);

    // Return 1 SELLABLE + 1 DAMAGED of Tata Salt via Admin
    const retRes = await request(app.getHttpServer())
      .post('/api/v1/returns')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        saleId,
        reason: '1 good 1 torn bag',
        items: [
          { sellableKey: `PRODUCT:${simpleProductId}`, quantity: 1, condition: 'SELLABLE' },
          { sellableKey: `PRODUCT:${simpleProductId}`, quantity: 1, condition: 'DAMAGED' },
        ],
        idempotencyKey: 'ret-fs-1',
      })
      .expect(201);
    const retId = retRes.body.data.id;

    await request(app.getHttpServer())
      .post(`/api/v1/returns/${retId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);

    // Sellable Salt = 22 + 1 = 23; Damaged Salt = 1
    const sAfterReturn = await ds.query(
      `SELECT current_stock::numeric, damaged_stock::numeric FROM inventory_stock WHERE sellable_key = $1`,
      [`PRODUCT:${simpleProductId}`],
    );
    expect(Number(sAfterReturn[0].current_stock)).toBe(23);
    expect(Number(sAfterReturn[0].damaged_stock)).toBe(1);
  });

  it('serves live dashboard purchaseSummary, financial/purchase/inventory reports, CSV exports, and audit logs', async () => {
    const dashRes = await request(app.getHttpServer())
      .get('/api/v1/dashboard/summary?range=7D')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(dashRes.body.data.inventorySummary.available).toBe(true);
    expect(dashRes.body.data.purchaseSummary.available).toBe(true);
    expect(dashRes.body.data.purchaseSummary.totalPurchases).toBeGreaterThan(0);

    const finRes = await request(app.getHttpServer())
      .get('/api/v1/reports/financial')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(finRes.body.data.purchaseIntegrationPending).toBe(false);
    expect(finRes.body.data.totalPurchases).toBeGreaterThan(0);
    expect(finRes.body.data.outstandingSupplierPayables).toBeGreaterThan(0);

    for (const tab of ['daily', 'monthly', 'supplier', 'product']) {
      const pRep = await request(app.getHttpServer())
        .get(`/api/v1/reports/purchases?tab=${tab}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(Array.isArray(pRep.body.data.items)).toBe(true);
    }

    for (const tab of ['current', 'low', 'out', 'damaged', 'movements']) {
      const iRep = await request(app.getHttpServer())
        .get(`/api/v1/reports/inventory?tab=${tab}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(Array.isArray(iRep.body.data.items)).toBe(true);
    }

    const csvRes = await request(app.getHttpServer())
      .get('/api/v1/reports/purchases?tab=daily&export=csv')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(csvRes.text).toContain('purchaseNumber');

    const auditRes = await request(app.getHttpServer())
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(auditRes.body.data.items.length).toBeGreaterThan(5);
  });
});
