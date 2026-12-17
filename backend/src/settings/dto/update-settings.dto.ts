import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { DiscountRuleSettings } from '../discount-settings';

export class DiscountRuleSettingsDto implements DiscountRuleSettings {
  @IsBoolean()
  enabled!: boolean;

  @IsIn(['PERCENT', 'FLAT'])
  type!: 'PERCENT' | 'FLAT';

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100)
  maxPercentage!: number;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  maxFlatAmount!: number;
}

export class UpdateDiscountSettingsDto {
  @IsDefined() @ValidateNested() @Type(() => DiscountRuleSettingsDto)
  individualProduct!: DiscountRuleSettingsDto;

  @IsDefined() @ValidateNested() @Type(() => DiscountRuleSettingsDto)
  overallBill!: DiscountRuleSettingsDto;
}

export class UpdateStoreSettingsDto {
  @IsString() @IsOptional() @MaxLength(160)
  storeName?: string;

  @IsString() @IsOptional() @MaxLength(255)
  storeTagline?: string;

  @IsString() @IsOptional()
  storeLogoUrl?: string | null;

  @IsString() @IsOptional()
  storeAddress?: string;

  @IsString() @IsOptional() @MaxLength(80)
  storeState?: string;

  @Matches(/^\d{2}$/) @IsOptional()
  storeStateCode?: string;

  @IsString() @IsOptional() @MaxLength(30)
  storePhone?: string;

  @IsString() @IsOptional() @MaxLength(255)
  storeEmail?: string;

  @Matches(/^[0-9A-Z]{15}$/) @IsOptional()
  gstin?: string;

  @IsString() @IsOptional() @MaxLength(20)
  invoicePrefix?: string;

  @Type(() => Number) @IsInt() @Min(1) @IsOptional()
  nextInvoiceNumber?: number;

  @IsString() @IsOptional()
  invoiceFooter?: string;

  @IsString() @IsOptional() @MaxLength(10)
  currencySymbol?: string;

  @IsString() @IsOptional() @MaxLength(10)
  currencyCode?: string;

  @IsArray() @ArrayMinSize(1) @IsNumber({}, { each: true }) @IsOptional()
  taxRates?: number[];

  @IsArray() @ArrayMinSize(1) @IsString({ each: true }) @IsOptional()
  productUnits?: string[];

  @IsIn(['CODE128', 'EAN13', 'EAN8']) @IsOptional()
  defaultBarcodeFormat?: 'CODE128' | 'EAN13' | 'EAN8';

  @IsIn(['25x15', '40x25', '50x30']) @IsOptional()
  defaultLabelSize?: '25x15' | '40x25' | '50x30';

  @IsBoolean() @IsOptional()
  labelShowStoreName?: boolean;

  @IsBoolean() @IsOptional()
  labelShowSku?: boolean;

  @IsObject() @IsOptional()
  printerConfig?: Record<string, unknown>;

  @IsArray() @IsString({ each: true }) @IsOptional()
  enabledPaymentMethods?: string[];

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) @IsOptional()
  cashierMaxDiscountPercent?: number;

  @Type(() => Number) @IsInt() @Min(0) @IsOptional()
  defaultLowStockThreshold?: number;

  @Type(() => Number) @IsInt() @Min(0) @IsOptional()
  expiryAlertDays?: number;

  @IsIn(['WEIGHTED_AVG', 'LATEST_PURCHASE', 'FIFO']) @IsOptional()
  costValuationMethod?: 'WEIGHTED_AVG' | 'LATEST_PURCHASE' | 'FIFO';
}

export class UpdateGstConfigDto {
  @Matches(/^[0-9A-Z]{15}$/) @IsOptional()
  gstin?: string;

  @IsString() @IsOptional() @MaxLength(160)
  legalName?: string;

  @IsString() @IsOptional() @MaxLength(80)
  stateName?: string;

  @Matches(/^\d{2}$/) @IsOptional()
  stateCode?: string;

  @IsBoolean() @IsOptional()
  isCompositionScheme?: boolean;

  @IsBoolean() @IsOptional()
  defaultTaxInclusive?: boolean;

  @IsArray() @ArrayMinSize(1) @IsNumber({}, { each: true }) @IsOptional()
  supportedRates?: number[];

  @IsIn(['NEAREST_RUPEE', 'EXACT_PAISE']) @IsOptional()
  roundingMode?: 'NEAREST_RUPEE' | 'EXACT_PAISE';
}
