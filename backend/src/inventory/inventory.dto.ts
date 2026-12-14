import { Type } from 'class-transformer';
import { IsIn, IsNotEmpty, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class StockAdjustmentDto {
  @IsString()
  @IsNotEmpty()
  sellableKey!: string;

  @IsIn(['ADD', 'REDUCE', 'DAMAGED', 'EXPIRED'])
  adjustmentType!: 'ADD' | 'REDUCE' | 'DAMAGED' | 'EXPIRED';

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  quantity!: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason!: string;

  @IsString()
  @IsOptional()
  @MaxLength(128)
  reference?: string;
}

export class InventoryQueryDto {
  @IsString()
  @IsOptional()
  sellableKey?: string;

  @IsIn(['ALL', 'LOW', 'OUT', 'DAMAGED', 'EXPIRED'])
  @IsOptional()
  mode?: 'ALL' | 'LOW' | 'OUT' | 'DAMAGED' | 'EXPIRED';

  @IsString()
  @IsOptional()
  lowStock?: string;

  @IsString()
  @IsOptional()
  outOfStock?: string;

  @IsString()
  @IsOptional()
  search?: string;

  @Type(() => Number)
  @IsOptional()
  page?: number;

  @Type(() => Number)
  @IsOptional()
  limit?: number;
}

export class MovementQueryDto {
  @IsString()
  @IsOptional()
  sellableKey?: string;

  @IsString()
  @IsOptional()
  movementType?: string;

  @IsString()
  @IsOptional()
  fromDate?: string;

  @IsString()
  @IsOptional()
  toDate?: string;

  @IsString()
  @IsOptional()
  search?: string;

  @Type(() => Number)
  @IsOptional()
  page?: number;

  @Type(() => Number)
  @IsOptional()
  limit?: number;
}
