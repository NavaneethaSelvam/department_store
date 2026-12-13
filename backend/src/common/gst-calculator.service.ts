import { BadRequestException, Injectable } from '@nestjs/common';
import {
  formatMoney,
  fromPaise,
  multiplyPriceByQty,
  roundPaiseToRupee,
  scalePaise,
  toPaise,
} from './money.util';

export interface GstLineInput {
  sellableKey: string;
  productId: string;
  variantId?: string | null;
  productName: string;
  variantLabel?: string | null;
  sku: string;
  barcode?: string | null;
  hsnCode: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  purchasePrice: number;
  gstRate: number;
  discountType: 'PERCENT' | 'FLAT';
  discountValue: number;
}

export interface CalculatedSaleLine {
  sellableKey: string;
  productId: string;
  variantId: string | null;
  productName: string;
  variantLabel: string | null;
  sku: string;
  barcode: string | null;
  hsnCode: string;
  unit: string;
  quantity: number;
  unitPricePaise: number;
  purchasePricePaise: number;
  discountType: 'PERCENT' | 'FLAT';
  discountValuePaise: number;
  itemDiscountPaise: number;
  billDiscountSharePaise: number;
  taxablePaise: number;
  gstRate: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  lineTotalPaise: number;
}

export interface CalculatedSaleTotals {
  lines: CalculatedSaleLine[];
  grossSubtotalPaise: number;
  itemDiscountsTotalPaise: number;
  billDiscountAmountPaise: number;
  totalDiscountPaise: number;
  taxableTotalPaise: number;
  cgstTotalPaise: number;
  sgstTotalPaise: number;
  igstTotalPaise: number;
  gstTotalPaise: number;
  rawTotalPaise: number;
  roundOffPaise: number;
  grandTotalPaise: number;
}

export const MAX_PRODUCT_DISCOUNT_PERCENT = 99;
export const MAX_PRODUCT_DISCOUNT_FLAT = 50;

@Injectable()
export class GstCalculatorService {
  /**
   * Computes retail GST-inclusive invoice totals using decimal-safe paise arithmetic.
   * Intra-state applies CGST + SGST; inter-state applies IGST only (never both).
   */
  calculateSale(params: {
    items: GstLineInput[];
    billDiscountType: 'PERCENT' | 'FLAT';
    billDiscountValue: number;
    isInterState: boolean;
    maxBillDiscountPercent?: number;
    allowRestrictedDiscounts?: boolean;
  }): CalculatedSaleTotals {
    if (!params.items.length) {
      throw new BadRequestException('At least one line item is required');
    }

    const maxBillPercent = params.maxBillDiscountPercent ?? 20;
    const allowRestricted = Boolean(params.allowRestrictedDiscounts);

    let grossSubtotalPaise = 0;
    let itemDiscountsTotalPaise = 0;

    const intermediate = params.items.map((item) => {
      if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
        throw new BadRequestException(`Invalid quantity for ${item.productName}`);
      }
      if (!Number.isFinite(item.unitPrice) || item.unitPrice < 0) {
        throw new BadRequestException(`Invalid unit price for ${item.productName}`);
      }
      if (!Number.isFinite(item.gstRate) || item.gstRate < 0 || item.gstRate > 28) {
        throw new BadRequestException(`Invalid GST rate for ${item.productName}`);
      }
      if (!Number.isFinite(item.discountValue) || item.discountValue < 0) {
        throw new BadRequestException(`Invalid discount for ${item.productName}`);
      }

      const unitPricePaise = toPaise(item.unitPrice);
      const purchasePricePaise = toPaise(item.purchasePrice ?? 0);
      const lineGrossPaise = multiplyPriceByQty(unitPricePaise, item.quantity);

      let itemDiscountPaise = 0;
      let discountValuePaise = 0;

      if (item.discountType === 'PERCENT') {
        if (!allowRestricted && (!Number.isInteger(item.discountValue) || item.discountValue > MAX_PRODUCT_DISCOUNT_PERCENT)) {
          throw new BadRequestException(`Product discount percent must be 0..${MAX_PRODUCT_DISCOUNT_PERCENT}%`);
        }
        if (item.discountValue > 100) {
          throw new BadRequestException('Product discount percent cannot exceed 100%');
        }
        discountValuePaise = toPaise(item.discountValue);
        itemDiscountPaise = scalePaise(lineGrossPaise, item.discountValue, 100);
      } else {
        if (!allowRestricted && item.discountValue > MAX_PRODUCT_DISCOUNT_FLAT) {
          throw new BadRequestException(`Cashier flat product discount cannot exceed ₹${MAX_PRODUCT_DISCOUNT_FLAT}`);
        }
        discountValuePaise = toPaise(item.discountValue);
        itemDiscountPaise = Math.min(lineGrossPaise, discountValuePaise);
      }

      itemDiscountPaise = Math.min(lineGrossPaise, Math.max(0, itemDiscountPaise));
      const netAfterItemPaise = lineGrossPaise - itemDiscountPaise;

      grossSubtotalPaise += lineGrossPaise;
      itemDiscountsTotalPaise += itemDiscountPaise;

      return {
        item,
        unitPricePaise,
        purchasePricePaise,
        discountValuePaise,
        itemDiscountPaise,
        netAfterItemPaise,
      };
    });

    const subtotalAfterItemDiscountsPaise = intermediate.reduce((sum, entry) => sum + entry.netAfterItemPaise, 0);

    if (!Number.isFinite(params.billDiscountValue) || params.billDiscountValue < 0) {
      throw new BadRequestException('Bill discount must be non-negative');
    }

    let billDiscountAmountPaise = 0;
    if (params.billDiscountType === 'PERCENT') {
      if (params.billDiscountValue > 100) {
        throw new BadRequestException('Bill discount percent cannot exceed 100%');
      }
      if (!allowRestricted && params.billDiscountValue > maxBillPercent) {
        throw new BadRequestException(
          `Bill discount of ${params.billDiscountValue}% exceeds cashier limit (${maxBillPercent}%). Manager authorization required.`,
        );
      }
      billDiscountAmountPaise = scalePaise(subtotalAfterItemDiscountsPaise, params.billDiscountValue, 100);
    } else {
      const requestedFlatPaise = toPaise(params.billDiscountValue);
      if (requestedFlatPaise > subtotalAfterItemDiscountsPaise) {
        throw new BadRequestException('Bill discount cannot exceed eligible subtotal');
      }
      if (!allowRestricted && subtotalAfterItemDiscountsPaise > 0) {
        const effectivePercent = (requestedFlatPaise * 100) / subtotalAfterItemDiscountsPaise;
        if (effectivePercent > maxBillPercent) {
          throw new BadRequestException(
            `Flat bill discount exceeds cashier limit (${maxBillPercent}%). Manager authorization required.`,
          );
        }
      }
      billDiscountAmountPaise = requestedFlatPaise;
    }

    billDiscountAmountPaise = Math.min(subtotalAfterItemDiscountsPaise, Math.max(0, billDiscountAmountPaise));

    let allocatedBillDiscountPaise = 0;
    let taxableTotalPaise = 0;
    let cgstTotalPaise = 0;
    let sgstTotalPaise = 0;
    let igstTotalPaise = 0;

    const lines: CalculatedSaleLine[] = intermediate.map((entry, idx) => {
      let billDiscountSharePaise = 0;
      if (subtotalAfterItemDiscountsPaise > 0 && billDiscountAmountPaise > 0) {
        if (idx === intermediate.length - 1) {
          billDiscountSharePaise = billDiscountAmountPaise - allocatedBillDiscountPaise;
        } else {
          billDiscountSharePaise = scalePaise(
            billDiscountAmountPaise,
            entry.netAfterItemPaise,
            subtotalAfterItemDiscountsPaise,
          );
          allocatedBillDiscountPaise += billDiscountSharePaise;
        }
      }

      const lineTotalPaise = Math.max(0, entry.netAfterItemPaise - billDiscountSharePaise);
      const gstRate = entry.item.gstRate;
      const taxablePaise = gstRate > 0 ? scalePaise(lineTotalPaise, 100, 100 + gstRate) : lineTotalPaise;
      const lineGstPaise = Math.max(0, lineTotalPaise - taxablePaise);

      let cgstPaise = 0;
      let sgstPaise = 0;
      let igstPaise = 0;

      if (params.isInterState) {
        igstPaise = lineGstPaise;
      } else {
        cgstPaise = Math.floor(lineGstPaise / 2);
        sgstPaise = lineGstPaise - cgstPaise;
      }

      taxableTotalPaise += taxablePaise;
      cgstTotalPaise += cgstPaise;
      sgstTotalPaise += sgstPaise;
      igstTotalPaise += igstPaise;

      return {
        sellableKey: entry.item.sellableKey,
        productId: entry.item.productId,
        variantId: entry.item.variantId ?? null,
        productName: entry.item.productName,
        variantLabel: entry.item.variantLabel ?? null,
        sku: entry.item.sku,
        barcode: entry.item.barcode ?? null,
        hsnCode: entry.item.hsnCode,
        unit: entry.item.unit,
        quantity: entry.item.quantity,
        unitPricePaise: entry.unitPricePaise,
        purchasePricePaise: entry.purchasePricePaise,
        discountType: entry.item.discountType,
        discountValuePaise: entry.discountValuePaise,
        itemDiscountPaise: entry.itemDiscountPaise,
        billDiscountSharePaise,
        taxablePaise,
        gstRate,
        cgstPaise,
        sgstPaise,
        igstPaise,
        lineTotalPaise,
      };
    });

    const gstTotalPaise = cgstTotalPaise + sgstTotalPaise + igstTotalPaise;
    const rawTotalPaise = Math.max(0, subtotalAfterItemDiscountsPaise - billDiscountAmountPaise);
    const { grandTotalPaise, roundOffPaise } = roundPaiseToRupee(rawTotalPaise);

    return {
      lines,
      grossSubtotalPaise,
      itemDiscountsTotalPaise,
      billDiscountAmountPaise,
      totalDiscountPaise: itemDiscountsTotalPaise + billDiscountAmountPaise,
      taxableTotalPaise,
      cgstTotalPaise,
      sgstTotalPaise,
      igstTotalPaise,
      gstTotalPaise,
      rawTotalPaise,
      roundOffPaise,
      grandTotalPaise,
    };
  }

  /**
   * Computes pro-rata return refund and tax reversal from original sale line snapshots.
   */
  calculateLineRefund(params: {
    soldQty: number;
    returnQty: number;
    unitPrice: number | string;
    itemDiscountAmount: number | string;
    billDiscountShare: number | string;
    taxableAmount: number | string;
    cgstAmount: number | string;
    sgstAmount: number | string;
    igstAmount: number | string;
    lineTotal: number | string;
  }) {
    const soldMilli = Math.round(params.soldQty * 1000);
    const retMilli = Math.round(params.returnQty * 1000);
    const lineTotalPaise = toPaise(params.lineTotal);
    const taxablePaise = toPaise(params.taxableAmount);
    const cgstPaise = toPaise(params.cgstAmount);
    const sgstPaise = toPaise(params.sgstAmount);
    const igstPaise = toPaise(params.igstAmount);
    const discountPaise = toPaise(params.itemDiscountAmount) + toPaise(params.billDiscountShare);

    const refundPaise = scalePaise(lineTotalPaise, retMilli, soldMilli);
    const taxableRefundPaise = scalePaise(taxablePaise, retMilli, soldMilli);
    const cgstRefundPaise = scalePaise(cgstPaise, retMilli, soldMilli);
    const sgstRefundPaise = scalePaise(sgstPaise, retMilli, soldMilli);
    const igstRefundPaise = scalePaise(igstPaise, retMilli, soldMilli);
    const discountAdjustedPaise = scalePaise(discountPaise, retMilli, soldMilli);

    return {
      refundAmount: fromPaise(refundPaise),
      refundAmountStr: formatMoney(refundPaise),
      taxableRefund: fromPaise(taxableRefundPaise),
      cgstRefund: fromPaise(cgstRefundPaise),
      sgstRefund: fromPaise(sgstRefundPaise),
      igstRefund: fromPaise(igstRefundPaise),
      discountAdjusted: fromPaise(discountAdjustedPaise),
      refundPaise,
      taxableRefundPaise,
      cgstRefundPaise,
      sgstRefundPaise,
      igstRefundPaise,
    };
  }
}
