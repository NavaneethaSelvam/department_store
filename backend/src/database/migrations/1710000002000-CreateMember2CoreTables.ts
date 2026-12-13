import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateMember2CoreTables1710000002000 implements MigrationInterface {
  name = 'CreateMember2CoreTables1710000002000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE store_settings (
        id varchar(64) PRIMARY KEY,
        store_name varchar(160) NOT NULL,
        store_tagline varchar(255) NOT NULL DEFAULT '',
        store_logo_url text,
        store_address text NOT NULL,
        store_state varchar(80) NOT NULL,
        store_state_code varchar(4) NOT NULL DEFAULT '33',
        store_phone varchar(30) NOT NULL DEFAULT '',
        store_email varchar(255) NOT NULL DEFAULT '',
        gstin varchar(15) NOT NULL,
        invoice_prefix varchar(20) NOT NULL DEFAULT 'INV',
        next_invoice_number integer NOT NULL DEFAULT 1001 CHECK (next_invoice_number >= 1),
        invoice_footer text NOT NULL DEFAULT 'Thank you for shopping with us!',
        currency_symbol varchar(10) NOT NULL DEFAULT '₹',
        currency_code varchar(10) NOT NULL DEFAULT 'INR',
        tax_rates jsonb NOT NULL DEFAULT '[0,5,12,18,28]'::jsonb,
        product_units jsonb NOT NULL DEFAULT '["Piece","Kg","Litre","Packet","Box","Bottle"]'::jsonb,
        default_barcode_format varchar(20) NOT NULL DEFAULT 'CODE128',
        default_label_size varchar(20) NOT NULL DEFAULT '40x25',
        label_show_store_name boolean NOT NULL DEFAULT true,
        label_show_sku boolean NOT NULL DEFAULT true,
        printer_config jsonb NOT NULL DEFAULT '{}'::jsonb,
        enabled_payment_methods jsonb NOT NULL DEFAULT '["CASH","UPI","GOOGLE_PAY","PHONEPE","CARD","SPLIT","CREDIT"]'::jsonb,
        cashier_max_discount_percent numeric(5,2) NOT NULL DEFAULT 20 CHECK (cashier_max_discount_percent >= 0 AND cashier_max_discount_percent <= 100),
        default_low_stock_threshold integer NOT NULL DEFAULT 10 CHECK (default_low_stock_threshold >= 0),
        expiry_alert_days integer NOT NULL DEFAULT 15 CHECK (expiry_alert_days >= 0),
        cost_valuation_method varchar(30) NOT NULL DEFAULT 'WEIGHTED_AVG',
        updated_by varchar(64),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query(`
      CREATE TABLE gst_configuration (
        id varchar(64) PRIMARY KEY,
        gstin varchar(15) NOT NULL,
        legal_name varchar(160) NOT NULL,
        state_name varchar(80) NOT NULL,
        state_code varchar(4) NOT NULL,
        is_composition_scheme boolean NOT NULL DEFAULT false,
        default_tax_inclusive boolean NOT NULL DEFAULT true,
        supported_rates jsonb NOT NULL DEFAULT '[0,5,12,18,28]'::jsonb,
        rounding_mode varchar(20) NOT NULL DEFAULT 'NEAREST_RUPEE',
        is_active boolean NOT NULL DEFAULT true,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query(`
      CREATE TABLE sales (
        id varchar(64) PRIMARY KEY,
        invoice_number varchar(64) NOT NULL UNIQUE,
        cashier_id varchar(64) NOT NULL REFERENCES users(id),
        cashier_name varchar(120) NOT NULL,
        customer_id varchar(64) REFERENCES customers(id),
        customer_name varchar(120) NOT NULL,
        customer_mobile varchar(30),
        customer_gstin varchar(15),
        customer_state varchar(80),
        store_name_snapshot varchar(160) NOT NULL,
        store_address_snapshot text NOT NULL,
        store_gstin_snapshot varchar(15) NOT NULL,
        store_state_snapshot varchar(80) NOT NULL,
        store_state_code_snapshot varchar(4) NOT NULL,
        invoice_footer_snapshot text NOT NULL DEFAULT '',
        is_inter_state boolean NOT NULL DEFAULT false,
        gross_subtotal numeric(12,2) NOT NULL DEFAULT 0 CHECK (gross_subtotal >= 0),
        item_discounts_total numeric(12,2) NOT NULL DEFAULT 0 CHECK (item_discounts_total >= 0),
        bill_discount_type varchar(10) NOT NULL DEFAULT 'FLAT' CHECK (bill_discount_type IN ('PERCENT','FLAT')),
        bill_discount_value numeric(12,2) NOT NULL DEFAULT 0 CHECK (bill_discount_value >= 0),
        bill_discount_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (bill_discount_amount >= 0),
        total_discount numeric(12,2) NOT NULL DEFAULT 0 CHECK (total_discount >= 0),
        taxable_total numeric(12,2) NOT NULL DEFAULT 0 CHECK (taxable_total >= 0),
        cgst_total numeric(12,2) NOT NULL DEFAULT 0 CHECK (cgst_total >= 0),
        sgst_total numeric(12,2) NOT NULL DEFAULT 0 CHECK (sgst_total >= 0),
        igst_total numeric(12,2) NOT NULL DEFAULT 0 CHECK (igst_total >= 0),
        gst_total numeric(12,2) NOT NULL DEFAULT 0 CHECK (gst_total >= 0),
        round_off numeric(12,2) NOT NULL DEFAULT 0,
        grand_total numeric(12,2) NOT NULL DEFAULT 0 CHECK (grand_total >= 0),
        paid_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
        credit_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (credit_amount >= 0),
        payment_method varchar(20) NOT NULL CHECK (payment_method IN ('CASH','UPI','GOOGLE_PAY','PHONEPE','CARD','SPLIT','CREDIT')),
        payment_status varchar(20) NOT NULL DEFAULT 'PAID' CHECK (payment_status IN ('PAID','PARTIAL','PENDING','REFUNDED','CANCELLED')),
        payment_reference varchar(120),
        amount_tendered numeric(12,2),
        change_given numeric(12,2),
        status varchar(25) NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('COMPLETED','CANCELLED','PARTIALLY_RETURNED','RETURNED')),
        reprint_count integer NOT NULL DEFAULT 0 CHECK (reprint_count >= 0),
        inventory_sync_status varchar(30) NOT NULL DEFAULT 'PENDING_INTEGRATION',
        inventory_sync_note text,
        cancelled_reason text,
        cancelled_by varchar(120),
        cancelled_at timestamptz,
        idempotency_key varchar(128) UNIQUE,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query('CREATE INDEX sales_created_at_idx ON sales(created_at DESC)');
    await queryRunner.query('CREATE INDEX sales_customer_idx ON sales(customer_id)');
    await queryRunner.query('CREATE INDEX sales_cashier_idx ON sales(cashier_id)');
    await queryRunner.query('CREATE INDEX sales_status_method_idx ON sales(status, payment_method)');

    await queryRunner.query(`
      CREATE TABLE sales_items (
        id varchar(64) PRIMARY KEY,
        sale_id varchar(64) NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
        sellable_key varchar(128) NOT NULL,
        product_id varchar(64) NOT NULL,
        variant_id varchar(64),
        product_name varchar(200) NOT NULL,
        variant_label varchar(120),
        sku varchar(64) NOT NULL,
        barcode varchar(64),
        hsn_code varchar(20) NOT NULL,
        unit varchar(30) NOT NULL,
        quantity numeric(12,3) NOT NULL CHECK (quantity > 0),
        returned_qty numeric(12,3) NOT NULL DEFAULT 0 CHECK (returned_qty >= 0),
        unit_price numeric(12,2) NOT NULL CHECK (unit_price >= 0),
        purchase_price numeric(12,2) NOT NULL DEFAULT 0,
        discount_type varchar(10) NOT NULL DEFAULT 'FLAT' CHECK (discount_type IN ('PERCENT','FLAT')),
        discount_value numeric(12,2) NOT NULL DEFAULT 0,
        item_discount_amount numeric(12,2) NOT NULL DEFAULT 0,
        bill_discount_share numeric(12,2) NOT NULL DEFAULT 0,
        taxable_amount numeric(12,2) NOT NULL DEFAULT 0,
        gst_rate numeric(5,2) NOT NULL DEFAULT 0,
        cgst_amount numeric(12,2) NOT NULL DEFAULT 0,
        sgst_amount numeric(12,2) NOT NULL DEFAULT 0,
        igst_amount numeric(12,2) NOT NULL DEFAULT 0,
        line_total numeric(12,2) NOT NULL DEFAULT 0,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query('CREATE INDEX sales_items_sale_idx ON sales_items(sale_id)');
    await queryRunner.query('CREATE INDEX sales_items_product_idx ON sales_items(product_id, sellable_key)');

    await queryRunner.query(`
      CREATE TABLE payments (
        id varchar(64) PRIMARY KEY,
        receipt_number varchar(64) NOT NULL UNIQUE,
        payment_type varchar(25) NOT NULL CHECK (payment_type IN ('SALE_PAYMENT','CUSTOMER_CREDIT','REFUND')),
        sale_id varchar(64) REFERENCES sales(id),
        customer_id varchar(64) REFERENCES customers(id),
        method varchar(20) NOT NULL CHECK (method IN ('CASH','UPI','GOOGLE_PAY','PHONEPE','CARD')),
        amount numeric(12,2) NOT NULL CHECK (amount > 0),
        reference_number varchar(120),
        status varchar(25) NOT NULL DEFAULT 'RECORDED' CHECK (status IN ('RECORDED','PENDING_VERIFICATION','REVERSED')),
        gateway_verified boolean NOT NULL DEFAULT false,
        verification_note text,
        notes text,
        recorded_by varchar(64) NOT NULL REFERENCES users(id),
        recorded_by_name varchar(120) NOT NULL,
        idempotency_key varchar(128) UNIQUE,
        paid_at timestamptz NOT NULL DEFAULT now(),
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query('CREATE INDEX payments_sale_idx ON payments(sale_id)');
    await queryRunner.query('CREATE INDEX payments_customer_idx ON payments(customer_id)');
    await queryRunner.query('CREATE INDEX payments_paid_at_idx ON payments(paid_at DESC)');

    await queryRunner.query(`
      CREATE TABLE payment_allocations (
        id varchar(64) PRIMARY KEY,
        payment_id varchar(64) NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
        sale_id varchar(64) NOT NULL REFERENCES sales(id),
        allocated_amount numeric(12,2) NOT NULL CHECK (allocated_amount > 0),
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query('CREATE INDEX payment_allocations_payment_idx ON payment_allocations(payment_id)');
    await queryRunner.query('CREATE INDEX payment_allocations_sale_idx ON payment_allocations(sale_id)');

    await queryRunner.query(`
      CREATE TABLE held_bills (
        id varchar(64) PRIMARY KEY,
        label varchar(120) NOT NULL,
        customer_id varchar(64) REFERENCES customers(id),
        customer_name varchar(120) NOT NULL DEFAULT 'Walk-in Customer',
        items jsonb NOT NULL,
        bill_discount_type varchar(10) NOT NULL DEFAULT 'FLAT' CHECK (bill_discount_type IN ('PERCENT','FLAT')),
        bill_discount_value numeric(12,2) NOT NULL DEFAULT 0,
        is_inter_state boolean NOT NULL DEFAULT false,
        notes text,
        held_by varchar(64) NOT NULL REFERENCES users(id),
        held_by_name varchar(120) NOT NULL,
        status varchar(20) NOT NULL DEFAULT 'HELD' CHECK (status IN ('HELD','RESUMED','DISCARDED')),
        held_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query('CREATE INDEX held_bills_status_idx ON held_bills(status, held_at DESC)');

    await queryRunner.query(`
      CREATE TABLE returns (
        id varchar(64) PRIMARY KEY,
        return_number varchar(64) NOT NULL UNIQUE,
        sale_id varchar(64) NOT NULL REFERENCES sales(id),
        invoice_number varchar(64) NOT NULL,
        customer_id varchar(64) REFERENCES customers(id),
        customer_name varchar(120) NOT NULL,
        reason varchar(255) NOT NULL,
        return_date date NOT NULL,
        taxable_refund_total numeric(12,2) NOT NULL DEFAULT 0,
        cgst_refund_total numeric(12,2) NOT NULL DEFAULT 0,
        sgst_refund_total numeric(12,2) NOT NULL DEFAULT 0,
        igst_refund_total numeric(12,2) NOT NULL DEFAULT 0,
        total_refund_amount numeric(12,2) NOT NULL CHECK (total_refund_amount > 0),
        status varchar(25) NOT NULL DEFAULT 'PENDING_APPROVAL' CHECK (status IN ('PENDING_APPROVAL','APPROVED','REFUNDED','REJECTED')),
        inventory_sync_status varchar(30) NOT NULL DEFAULT 'PENDING_INTEGRATION',
        inventory_sync_note text,
        processed_by varchar(64) NOT NULL REFERENCES users(id),
        processed_by_name varchar(120) NOT NULL,
        approved_by varchar(64) REFERENCES users(id),
        approved_by_name varchar(120),
        approved_at timestamptz,
        idempotency_key varchar(128) UNIQUE,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query('CREATE INDEX returns_sale_idx ON returns(sale_id)');
    await queryRunner.query('CREATE INDEX returns_status_date_idx ON returns(status, return_date DESC)');

    await queryRunner.query(`
      CREATE TABLE sales_return_items (
        id varchar(64) PRIMARY KEY,
        return_id varchar(64) NOT NULL REFERENCES returns(id) ON DELETE CASCADE,
        sale_item_id varchar(64) NOT NULL REFERENCES sales_items(id),
        sellable_key varchar(128) NOT NULL,
        product_id varchar(64) NOT NULL,
        variant_id varchar(64),
        product_name varchar(200) NOT NULL,
        sku varchar(64) NOT NULL,
        quantity numeric(12,3) NOT NULL CHECK (quantity > 0),
        unit_price numeric(12,2) NOT NULL,
        discount_adjusted numeric(12,2) NOT NULL DEFAULT 0,
        taxable_refund numeric(12,2) NOT NULL DEFAULT 0,
        gst_rate numeric(5,2) NOT NULL DEFAULT 0,
        cgst_refund numeric(12,2) NOT NULL DEFAULT 0,
        sgst_refund numeric(12,2) NOT NULL DEFAULT 0,
        igst_refund numeric(12,2) NOT NULL DEFAULT 0,
        refund_amount numeric(12,2) NOT NULL CHECK (refund_amount >= 0),
        condition varchar(15) NOT NULL CHECK (condition IN ('SELLABLE','DAMAGED'))
      )
    `);
    await queryRunner.query('CREATE INDEX sales_return_items_return_idx ON sales_return_items(return_id)');
    await queryRunner.query('CREATE INDEX sales_return_items_sale_item_idx ON sales_return_items(sale_item_id)');

    await queryRunner.query(`
      CREATE TABLE return_refunds (
        id varchar(64) PRIMARY KEY,
        return_id varchar(64) NOT NULL UNIQUE REFERENCES returns(id) ON DELETE CASCADE,
        payment_id varchar(64) REFERENCES payments(id),
        refund_method varchar(20) NOT NULL CHECK (refund_method IN ('CASH','UPI','GOOGLE_PAY','PHONEPE','CARD','CREDIT_ADJUSTMENT')),
        amount numeric(12,2) NOT NULL CHECK (amount > 0),
        reference_number varchar(120),
        refunded_by varchar(64) NOT NULL REFERENCES users(id),
        refunded_by_name varchar(120) NOT NULL,
        idempotency_key varchar(128) UNIQUE,
        refunded_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query(`
      CREATE TABLE expense_categories (
        id varchar(64) PRIMARY KEY,
        name varchar(80) NOT NULL UNIQUE,
        description text,
        is_active boolean NOT NULL DEFAULT true,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query(`
      CREATE TABLE expenses (
        id varchar(64) PRIMARY KEY,
        category_id varchar(64) REFERENCES expense_categories(id),
        category_name varchar(80) NOT NULL,
        description varchar(255) NOT NULL,
        amount numeric(12,2) NOT NULL CHECK (amount > 0),
        payment_method varchar(20) NOT NULL CHECK (payment_method IN ('CASH','UPI','GOOGLE_PAY','PHONEPE','CARD')),
        expense_date date NOT NULL,
        reference_number varchar(120),
        notes text,
        attachment_url text,
        status varchar(20) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','APPROVED','POSTED','REJECTED')),
        accounting_sync_status varchar(30) NOT NULL DEFAULT 'NOT_INTEGRATED',
        recorded_by varchar(64) NOT NULL REFERENCES users(id),
        recorded_by_name varchar(120) NOT NULL,
        approved_by varchar(64) REFERENCES users(id),
        approved_by_name varchar(120),
        approved_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query('CREATE INDEX expenses_date_status_idx ON expenses(expense_date DESC, status)');
    await queryRunner.query('CREATE INDEX expenses_category_idx ON expenses(category_name)');

    await queryRunner.query(`
      CREATE TABLE audit_logs (
        id varchar(64) PRIMARY KEY,
        user_id varchar(64),
        user_name varchar(120) NOT NULL,
        role_id varchar(30) NOT NULL,
        module varchar(40) NOT NULL,
        action varchar(80) NOT NULL,
        entity_type varchar(60) NOT NULL,
        entity_id varchar(64) NOT NULL,
        details text NOT NULL DEFAULT '',
        before_data jsonb,
        after_data jsonb,
        correlation_id varchar(64),
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query('CREATE INDEX audit_logs_created_idx ON audit_logs(created_at DESC)');
    await queryRunner.query('CREATE INDEX audit_logs_module_entity_idx ON audit_logs(module, entity_type, entity_id)');

    await queryRunner.query(`
      CREATE TABLE idempotency_records (
        id varchar(64) PRIMARY KEY,
        scope varchar(40) NOT NULL,
        idempotency_key varchar(128) NOT NULL,
        request_hash varchar(64),
        response_data jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT idempotency_scope_key_uq UNIQUE (scope, idempotency_key)
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS idempotency_records');
    await queryRunner.query('DROP TABLE IF EXISTS audit_logs');
    await queryRunner.query('DROP TABLE IF EXISTS expenses');
    await queryRunner.query('DROP TABLE IF EXISTS expense_categories');
    await queryRunner.query('DROP TABLE IF EXISTS return_refunds');
    await queryRunner.query('DROP TABLE IF EXISTS sales_return_items');
    await queryRunner.query('DROP TABLE IF EXISTS returns');
    await queryRunner.query('DROP TABLE IF EXISTS held_bills');
    await queryRunner.query('DROP TABLE IF EXISTS payment_allocations');
    await queryRunner.query('DROP TABLE IF EXISTS payments');
    await queryRunner.query('DROP TABLE IF EXISTS sales_items');
    await queryRunner.query('DROP TABLE IF EXISTS sales');
    await queryRunner.query('DROP TABLE IF EXISTS gst_configuration');
    await queryRunner.query('DROP TABLE IF EXISTS store_settings');
  }
}
