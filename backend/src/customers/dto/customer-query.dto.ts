import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class CustomerQueryDto {
  @IsString() @IsOptional()
  search?: string;

  @IsIn(['B2B', 'B2C']) @IsOptional()
  customerType?: 'B2B' | 'B2C';

  @IsIn(['ACTIVE', 'INACTIVE']) @IsOptional()
  status?: 'ACTIVE' | 'INACTIVE';

  @Type(() => Number) @IsInt() @Min(1) @IsOptional()
  page?: number;

  @Type(() => Number) @IsInt() @Min(1) @Max(100) @IsOptional()
  limit?: number;
}
