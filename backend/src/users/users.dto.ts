import {
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateUserDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsEmail()
  @MaxLength(255)
  email!: string;

  @Matches(/^\d{10}$/)
  mobile!: string;

  @IsIn(['SUPER_ADMIN', 'STORE_MANAGER', 'CASHIER', 'INVENTORY_STAFF'])
  roleId!: 'SUPER_ADMIN' | 'STORE_MANAGER' | 'CASHIER' | 'INVENTORY_STAFF';

  @IsIn(['ACTIVE', 'INACTIVE'])
  @IsOptional()
  status?: 'ACTIVE' | 'INACTIVE';

  @IsString()
  @MinLength(6)
  @MaxLength(128)
  password!: string;

  @Matches(/^\d{4}$/)
  @IsOptional()
  pinCode?: string;
}

export class UpdateUserDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  @IsOptional()
  name?: string;

  @IsEmail()
  @MaxLength(255)
  @IsOptional()
  email?: string;

  @Matches(/^\d{10}$/)
  @IsOptional()
  mobile?: string;

  @IsIn(['SUPER_ADMIN', 'STORE_MANAGER', 'CASHIER', 'INVENTORY_STAFF'])
  @IsOptional()
  roleId?: 'SUPER_ADMIN' | 'STORE_MANAGER' | 'CASHIER' | 'INVENTORY_STAFF';

  @IsIn(['ACTIVE', 'INACTIVE'])
  @IsOptional()
  status?: 'ACTIVE' | 'INACTIVE';

  @IsString()
  @MinLength(6)
  @MaxLength(128)
  @IsOptional()
  password?: string;

  @Matches(/^\d{4}$/)
  @IsOptional()
  pinCode?: string | null;
}

export class UpdateUserStatusDto {
  @IsIn(['ACTIVE', 'INACTIVE'])
  status!: 'ACTIVE' | 'INACTIVE';
}

export class UpdateRolePermissionsDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  permissions!: string[];
}
