import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { SaleItemInputDto } from '../../sales/dto/sale.dto';

export class PosCalculateDto {
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => SaleItemInputDto)
  items!: SaleItemInputDto[];

  @IsIn(['PERCENT', 'FLAT']) @IsOptional()
  billDiscountType?: 'PERCENT' | 'FLAT';

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @IsOptional()
  billDiscountValue?: number;

  @IsBoolean() @IsOptional()
  isInterState?: boolean;

  @IsString() @IsOptional()
  customerId?: string;
}

export class CreateHeldBillDto {
  @IsString() @IsOptional() @MaxLength(120)
  label?: string;

  @IsString() @IsOptional()
  customerId?: string;

  @IsArray() @ArrayMinSize(1)
  items!: Record<string, unknown>[];

  @IsIn(['PERCENT', 'FLAT']) @IsOptional()
  billDiscountType?: 'PERCENT' | 'FLAT';

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @IsOptional()
  billDiscountValue?: number;

  @IsBoolean() @IsOptional()
  isInterState?: boolean;

  @IsString() @IsOptional() @MaxLength(500)
  notes?: string;
}
