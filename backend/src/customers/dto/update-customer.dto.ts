import { IsBoolean, IsEmail, IsIn, IsNumber, IsOptional, IsString, Matches, MaxLength, Min, MinLength } from 'class-validator';

export class UpdateCustomerDto {
  @IsString() @IsOptional() @MinLength(2) @MaxLength(120)
  name?: string;
  @Matches(/^\d{10}$/) @IsOptional()
  mobile?: string;
  @IsIn(['B2B', 'B2C']) @IsOptional()
  customerType?: 'B2B' | 'B2C';
  @IsEmail() @IsOptional() @MaxLength(255)
  email?: string | null;
  @IsString() @IsOptional()
  address?: string | null;
  @Matches(/^[0-9A-Z]{15}$/) @IsOptional()
  gstin?: string | null;
  @IsBoolean() @IsOptional()
  creditEnabled?: boolean;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @IsOptional()
  creditLimit?: number;
}
