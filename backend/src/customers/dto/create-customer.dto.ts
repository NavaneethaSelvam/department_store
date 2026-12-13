import { IsBoolean, IsEmail, IsIn, IsNotEmpty, IsNumber, IsOptional, IsString, Matches, MaxLength, Min, MinLength } from 'class-validator';

export class CreateCustomerDto {
  @IsString() @IsNotEmpty() @MinLength(2) @MaxLength(120)
  name!: string;

  @Matches(/^\d{10}$/)
  mobile!: string;

  @IsIn(['B2B', 'B2C']) @IsOptional()
  customerType?: 'B2B' | 'B2C';

  @IsEmail() @IsOptional() @MaxLength(255)
  email?: string;

  @IsString() @IsOptional()
  address?: string;

  @Matches(/^[0-9A-Z]{15}$/) @IsOptional()
  gstin?: string;

  @IsBoolean() @IsOptional()
  creditEnabled?: boolean;

  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @IsOptional()
  creditLimit?: number;
}
