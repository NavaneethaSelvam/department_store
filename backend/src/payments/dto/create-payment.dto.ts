import { Type } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CreatePaymentDto {
  @IsIn(['SALE_PAYMENT', 'CUSTOMER_CREDIT']) @IsOptional()
  paymentType?: 'SALE_PAYMENT' | 'CUSTOMER_CREDIT';

  @IsString() @IsOptional()
  saleId?: string;

  @IsString() @IsOptional()
  customerId?: string;

  @IsString() @IsNotEmpty()
  method!: string;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01)
  amount!: number;

  @IsString() @IsOptional() @MaxLength(120)
  referenceNumber?: string;

  @IsString() @IsOptional() @MaxLength(500)
  notes?: string;

  @IsString() @IsNotEmpty() @MaxLength(128)
  idempotencyKey!: string;
}

export class PaymentQueryDto {
  @IsIn(['SALE_PAYMENT', 'CUSTOMER_CREDIT', 'REFUND']) @IsOptional()
  paymentType?: 'SALE_PAYMENT' | 'CUSTOMER_CREDIT' | 'REFUND';

  @IsString() @IsOptional()
  method?: string;

  @IsString() @IsOptional()
  customerId?: string;

  @IsString() @IsOptional()
  saleId?: string;

  @IsString() @IsOptional()
  fromDate?: string;

  @IsString() @IsOptional()
  toDate?: string;

  @IsString() @IsOptional()
  search?: string;

  @Type(() => Number) @IsOptional()
  page?: number;

  @Type(() => Number) @IsOptional()
  limit?: number;
}
