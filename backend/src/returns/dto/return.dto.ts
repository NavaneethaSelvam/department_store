import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class ReturnLineInputDto {
  @IsString() @IsOptional()
  saleItemId?: string;

  @IsString() @IsOptional()
  sellableKey?: string;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 3 }) @Min(0.001)
  quantity!: number;

  @IsIn(['SELLABLE', 'DAMAGED'])
  condition!: 'SELLABLE' | 'DAMAGED';
}

export class CreateReturnDto {
  @IsString() @IsNotEmpty()
  saleId!: string;

  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => ReturnLineInputDto)
  items!: ReturnLineInputDto[];

  @IsString() @IsNotEmpty() @MaxLength(255)
  reason!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsOptional()
  returnDate?: string;

  @IsString() @IsNotEmpty() @MaxLength(128)
  idempotencyKey!: string;
}

export class RefundReturnDto {
  @IsString() @IsNotEmpty()
  refundMethod!: string;

  @IsString() @IsOptional() @MaxLength(120)
  referenceNumber?: string;

  @IsString() @IsNotEmpty() @MaxLength(128)
  idempotencyKey!: string;
}

export class ReturnQueryDto {
  @IsIn(['PENDING_APPROVAL', 'APPROVED', 'REFUNDED', 'REJECTED']) @IsOptional()
  status?: string;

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
