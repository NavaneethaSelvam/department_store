export type DiscountType = 'PERCENT' | 'FLAT';

export interface DiscountRuleSettings {
  enabled: boolean;
  type: DiscountType;
  maxPercentage: number;
  maxFlatAmount: number;
}

export interface DiscountSettings {
  individualProduct: DiscountRuleSettings;
  overallBill: DiscountRuleSettings;
}

export const DEFAULT_DISCOUNT_SETTINGS: DiscountSettings = {
  individualProduct: {
    enabled: true,
    type: 'PERCENT',
    maxPercentage: 10,
    maxFlatAmount: 50,
  },
  overallBill: {
    enabled: true,
    type: 'PERCENT',
    maxPercentage: 20,
    maxFlatAmount: 200,
  },
};
