import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class SaleItemInputDto {
  @IsString() @IsNotEmpty()
  sellableKey!: string;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 3 }) @Min(0.001)
  quantity!: number;

  @IsIn(['PERCENT', 'FLAT']) @IsOptional()
  discountType?: 'PERCENT' | 'FLAT';

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @IsOptional()
  discountValue?: number;
}

export class SplitPaymentInputDto {
  @IsString() @IsNotEmpty()
  method!: string;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01)
  amount!: number;

  @IsString() @IsOptional() @MaxLength(120)
  reference?: string;
}

export class CreateSaleDto {
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => SaleItemInputDto)
  items!: SaleItemInputDto[];

  @IsString() @IsOptional()
  customerId?: string;

  @IsIn(['PERCENT', 'FLAT']) @IsOptional()
  billDiscountType?: 'PERCENT' | 'FLAT';

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @IsOptional()
  billDiscountValue?: number;

  @IsBoolean() @IsOptional()
  isInterState?: boolean;

  @IsString() @IsNotEmpty()
  paymentMethod!: string;

  @IsString() @IsOptional() @MaxLength(120)
  paymentReference?: string;

  @IsArray() @ValidateNested({ each: true }) @Type(() => SplitPaymentInputDto) @IsOptional()
  splitPayments?: SplitPaymentInputDto[];

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @IsOptional()
  amountTendered?: number;

  @IsString() @IsOptional()
  heldBillId?: string;

  @IsString() @IsNotEmpty() @MaxLength(128)
  idempotencyKey!: string;
}

export class CancelSaleDto {
  @IsString() @IsNotEmpty() @MaxLength(500)
  reason!: string;
}

export class SaleQueryDto {
  @IsString() @IsOptional()
  search?: string;

  @IsString() @IsOptional()
  fromDate?: string;

  @IsString() @IsOptional()
  toDate?: string;

  @IsString() @IsOptional()
  customerId?: string;

  @IsString() @IsOptional()
  paymentMethod?: string;

  @IsIn(['COMPLETED', 'CANCELLED', 'PARTIALLY_RETURNED', 'RETURNED']) @IsOptional()
  status?: string;

  @Type(() => Number) @IsOptional()
  page?: number;

  @Type(() => Number) @IsOptional()
  limit?: number;
}
