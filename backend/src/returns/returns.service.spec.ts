import { BadRequestException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { JwtPayload } from '../auth/auth.types';
import { GstCalculatorService } from '../common/gst-calculator.service';
import { IdempotencyService } from '../common/idempotency.service';
import { CustomersService } from '../customers/customers.service';
import { UnavailableInventoryAdapter } from '../integration/member1/member1.adapters';
import { PaymentsService } from '../payments/payments.service';
import { ExpensesService } from '../expenses/expenses.service';
import { UnavailableAccountingLedgerAdapter } from '../integration/member1/member1.adapters';
import { ReturnsService } from './returns.service';

describe('ReturnsService & ExpensesService Business Rules', () => {
  const managerActor: JwtPayload = {
    sub: 'USR-MGR',
    email: 'manager@durozen.com',
    roleId: 'STORE_MANAGER',
    permissions: ['returns.process', 'expenses.manage'],
    iat: 0,
    exp: 0,
  };

  it('rejects return quantities that exceed remaining eligible quantity including pending returns', async () => {
    const manager = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('FROM idempotency_records')) return [];
        if (sql.includes('FROM sales WHERE')) {
          return [{ id: 'SAL-1', invoice_number: 'INV-01001', status: 'COMPLETED' }];
        }
        if (sql.includes('FROM sales_items')) {
          return [
            {
              id: 'SI-1',
              sellable_key: 'P-1',
              product_name: 'Milk 1L',
              quantity: '3.000',
              returned_qty: '1.000',
              unit_price: '60.00',
              item_discount_amount: '0.00',
              bill_discount_share: '0.00',
              taxable_amount: '180.00',
              cgst_amount: '0.00',
              sgst_amount: '0.00',
              igst_amount: '0.00',
              line_total: '180.00',
            },
          ];
        }
        if (sql.includes('FROM sales_return_items')) {
          return [{ sale_item_id: 'SI-1', pending_qty: '1.000' }]; // 3 sold - 1 returned - 1 pending = 1 left
        }
        if (sql.includes('FROM users')) return [{ name: 'Manager' }];
        return [];
      }),
    };

    const dataSource = {
      query: jest.fn(),
      transaction: jest.fn(async (cb: (m: any) => any) => cb(manager)),
    } as unknown as DataSource;

    const audit = new AuditService(dataSource);
    const returns = new ReturnsService(
      dataSource,
      new GstCalculatorService(),
      new IdempotencyService(),
      new PaymentsService(dataSource, new IdempotencyService(), new CustomersService(dataSource, audit), audit),
      new CustomersService(dataSource, audit),
      audit,
      new UnavailableInventoryAdapter(),
    );

    await expect(
      returns.createReturn(
        {
          saleId: 'SAL-1',
          items: [{ sellableKey: 'P-1', quantity: 2, condition: 'SELLABLE' }],
          reason: 'Defective',
          idempotencyKey: 'RET-EXCEED',
        },
        managerActor,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('prevents editing non-DRAFT expenses and enforces valid state transitions', async () => {
    const manager = {
      query: jest.fn().mockResolvedValueOnce([
        {
          id: 'EXP-1',
          status: 'APPROVED',
          category_id: 'ECAT-RENT',
          category_name: 'Rent',
          description: 'Shop Rent',
          amount: '25000.00',
          payment_method: 'UPI',
          expense_date: '2026-12-01',
        },
      ]),
    };

    const dataSource = {
      query: jest.fn(),
      transaction: jest.fn(async (cb: (m: any) => any) => cb(manager)),
    } as unknown as DataSource;

    const expenses = new ExpensesService(
      dataSource,
      new AuditService(dataSource),
      new UnavailableAccountingLedgerAdapter(),
    );

    await expect(
      expenses.update('EXP-1', { amount: 26000 }, managerActor),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Invalid expense date rejected cleanly before DB access
    await expect(
      expenses.create(
        {
          category: 'Rent',
          description: 'Bad Date',
          amount: 500,
          paymentMethod: 'CASH',
          date: '2026-02-31',
        },
        managerActor,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
