import { Type } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreateExpenseDto {
  @IsString() @IsNotEmpty() @MaxLength(80)
  category!: string;

  @IsString() @IsNotEmpty() @MinLength(3) @MaxLength(255)
  description!: string;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01)
  amount!: number;

  @IsString() @IsNotEmpty()
  paymentMethod!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date!: string;

  @IsString() @IsOptional() @MaxLength(120)
  referenceNumber?: string;

  @IsString() @IsOptional() @MaxLength(1000)
  notes?: string;

  @IsString() @IsOptional()
  attachmentUrl?: string;
}

export class UpdateExpenseDto {
  @IsString() @IsOptional() @MaxLength(80)
  category?: string;

  @IsString() @IsOptional() @MinLength(3) @MaxLength(255)
  description?: string;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @IsOptional()
  amount?: number;

  @IsString() @IsOptional()
  paymentMethod?: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsOptional()
  date?: string;

  @IsString() @IsOptional() @MaxLength(120)
  referenceNumber?: string | null;

  @IsString() @IsOptional() @MaxLength(1000)
  notes?: string | null;

  @IsString() @IsOptional()
  attachmentUrl?: string | null;
}

export class ExpenseStatusDto {
  @IsIn(['APPROVED', 'POSTED', 'REJECTED'])
  status!: 'APPROVED' | 'POSTED' | 'REJECTED';
}

export class ExpenseQueryDto {
  @IsString() @IsOptional()
  category?: string;

  @IsIn(['DRAFT', 'APPROVED', 'POSTED', 'REJECTED']) @IsOptional()
  status?: string;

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
