import { BadRequestException } from '@nestjs/common';
import {
  formatMoney,
  fromPaise,
  multiplyPriceByQty,
  roundPaiseToRupee,
  scalePaise,
  toPaise,
} from './money.util';
import { GstCalculatorService } from './gst-calculator.service';
import { DEFAULT_DISCOUNT_SETTINGS, DiscountSettings } from '../settings/discount-settings';

describe('Money & GST Calculator (decimal-safe paise arithmetic)', () => {
  const gst = new GstCalculatorService();

  it('avoids IEEE-754 floating-point errors (0.1 + 0.2 === 0.30)', () => {
    const a = toPaise(0.1);
    const b = toPaise(0.2);
    expect(a + b).toBe(30);
    expect(fromPaise(a + b)).toBe(0.3);
    expect(formatMoney(a + b)).toBe('0.30');

    // Classic float bug: 19.99 * 3 = 59.97 (not 59.96999999999999)
    const qtyTotal = multiplyPriceByQty(toPaise(19.99), 3);
    expect(qtyTotal).toBe(5997);
    expect(formatMoney(qtyTotal)).toBe('59.97');
  });

  it('rounds paise half-up to nearest rupee accurately', () => {
    expect(roundPaiseToRupee(10049)).toEqual({ grandTotalPaise: 10000, roundOffPaise: -49 });
    expect(roundPaiseToRupee(10050)).toEqual({ grandTotalPaise: 10100, roundOffPaise: 50 });
    expect(scalePaise(10000, 100, 118)).toBe(8475);
  });

  it('computes intra-state GST-inclusive CGST + SGST with zero IGST and item/bill discounts', () => {
    const totals = gst.calculateSale({
      items: [
        {
          sellableKey: 'PROD-1',
          productId: 'PROD-1',
          productName: 'Basmati Rice 5kg',
          sku: 'RICE-5KG',
          hsnCode: '1006',
          unit: 'bag',
          quantity: 2,
          unitPrice: 500,
          purchasePrice: 400,
          gstRate: 5,
          discountType: 'PERCENT',
          discountValue: 5,
        },
        {
          sellableKey: 'PROD-2',
          productId: 'PROD-2',
          productName: 'Olive Oil 1L',
          sku: 'OIL-1L',
          hsnCode: '1509',
          unit: 'btl',
          quantity: 1,
          unitPrice: 1000,
          purchasePrice: 750,
          gstRate: 18,
          discountType: 'PERCENT',
          discountValue: 10,
        },
      ],
      billDiscountType: 'PERCENT',
      billDiscountValue: 10,
      isInterState: false,
      discountSettings: DEFAULT_DISCOUNT_SETTINGS,
    });

    // Gross = 1000 + 1000 = 2000. Item disc = 50 + 100 = 150. Eligible = 1850.
    // Bill disc 10% = 185. Total disc = 335. Raw total = 1665.
    expect(totals.grossSubtotalPaise).toBe(200000);
    expect(totals.itemDiscountsTotalPaise).toBe(15000);
    expect(totals.billDiscountAmountPaise).toBe(18500);
    expect(totals.totalDiscountPaise).toBe(33500);
    expect(totals.grandTotalPaise).toBe(166500);
    expect(totals.igstTotalPaise).toBe(0);
    expect(totals.taxableTotalPaise + totals.gstTotalPaise).toBe(totals.rawTotalPaise);
    expect(totals.cgstTotalPaise + totals.sgstTotalPaise).toBe(totals.gstTotalPaise);
  });

  it('computes inter-state IGST with zero CGST and SGST', () => {
    const totals = gst.calculateSale({
      items: [
        {
          sellableKey: 'PROD-3',
          productId: 'PROD-3',
          productName: 'Premium Coffee',
          sku: 'COF-1',
          hsnCode: '0901',
          unit: 'jar',
          quantity: 1,
          unitPrice: 590,
          purchasePrice: 400,
          gstRate: 18,
          discountType: 'FLAT',
          discountValue: 0,
        },
      ],
      billDiscountType: 'FLAT',
      billDiscountValue: 0,
      isInterState: true,
      discountSettings: DEFAULT_DISCOUNT_SETTINGS,
    });

    // 590 inclusive @ 18% => taxable = 500, IGST = 90
    expect(totals.taxableTotalPaise).toBe(50000);
    expect(totals.igstTotalPaise).toBe(9000);
    expect(totals.cgstTotalPaise).toBe(0);
    expect(totals.sgstTotalPaise).toBe(0);
    expect(totals.grandTotalPaise).toBe(59000);
  });

  it('enforces saved discounts for all users without permission-based overrides', () => {
    const baseItem = {
      sellableKey: 'PROD-1',
      productId: 'PROD-1',
      productName: 'Milk',
      sku: 'MLK-1',
      hsnCode: '0401',
      unit: 'pkt',
      quantity: 2,
      unitPrice: 100,
      purchasePrice: 80,
      gstRate: 0,
      discountType: 'PERCENT' as const,
      discountValue: 0,
    };

    expect(() =>
      gst.calculateSale({
        items: [baseItem],
        billDiscountType: 'PERCENT',
      billDiscountValue: 21,
        isInterState: false,
      discountSettings: DEFAULT_DISCOUNT_SETTINGS,
      }),
    ).toThrow('Maximum bill discount is 20%');
  });

  it.each([
    ['PERCENT', 'PERCENT', 10, 20, 720],
    ['PERCENT', 'FLAT', 10, 100, 800],
    ['FLAT', 'PERCENT', 50, 20, 760],
    ['FLAT', 'FLAT', 50, 100, 850],
  ] as const)(
    'calculates independent %s individual and %s bill discounts',
    (individualType, billType, individualValue, billValue, expectedTotal) => {
    const settings: DiscountSettings = {
      individualProduct: {
        ...DEFAULT_DISCOUNT_SETTINGS.individualProduct,
        type: individualType,
      },
      overallBill: {
        ...DEFAULT_DISCOUNT_SETTINGS.overallBill,
        type: billType,
      },
    };
    const sale = gst.calculateSale({
      items: [
        {
          sellableKey: 'PROD-1',
          productId: 'PROD-1',
          productName: 'Milk',
          sku: 'MLK-1',
          hsnCode: '0401',
          unit: 'pkt',
          quantity: 1,
          unitPrice: 1000,
          purchasePrice: 800,
          gstRate: 0,
          discountType: individualType,
          discountValue: individualValue,
        },
      ],
      billDiscountType: billType,
      billDiscountValue: billValue,
      isInterState: false,
      discountSettings: settings,
    });

    expect(sale.grandTotalPaise).toBe(expectedTotal * 100);
    },
  );

  it('rejects discounts disabled in saved settings', () => {
    const disabledSettings: DiscountSettings = {
    individualProduct: {
      ...DEFAULT_DISCOUNT_SETTINGS.individualProduct,
      enabled: false,
    },
    overallBill: DEFAULT_DISCOUNT_SETTINGS.overallBill,
    };

    expect(() =>
    gst.calculateSale({
      items: [{
        sellableKey: 'PROD-1',
        productId: 'PROD-1',
        productName: 'Milk',
        sku: 'MLK-1',
        hsnCode: '0401',
        unit: 'pkt',
        quantity: 1,
        unitPrice: 100,
        purchasePrice: 80,
        gstRate: 0,
        discountType: 'PERCENT',
        discountValue: 1,
      }],
      billDiscountType: 'PERCENT',
      billDiscountValue: 0,
      isInterState: false,
      discountSettings: disabledSettings,
    }),
    ).toThrow('Individual product discounts are disabled');
  });

  it('calculates pro-rata line return refund and tax reversal accurately', () => {
    const refund = gst.calculateLineRefund({
      soldQty: 4,
      returnQty: 1,
      unitPrice: '118.00',
      itemDiscountAmount: '0.00',
      billDiscountShare: '0.00',
      taxableAmount: '400.00',
      cgstAmount: '36.00',
      sgstAmount: '36.00',
      igstAmount: '0.00',
      lineTotal: '472.00',
    });

    expect(refund.refundPaise).toBe(11800);
    expect(refund.taxableRefundPaise).toBe(10000);
    expect(refund.cgstRefundPaise).toBe(900);
    expect(refund.sgstRefundPaise).toBe(900);
    expect(refund.igstRefundPaise).toBe(0);
  });
});
