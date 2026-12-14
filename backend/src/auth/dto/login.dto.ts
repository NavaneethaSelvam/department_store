import { IsEmail, IsOptional, IsString, Matches, MinLength } from 'class-validator';

export class LoginDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(4)
  password!: string;
}

export class UpdateProfileDto {
  @IsString()
  @MinLength(2)
  @IsOptional()
  name?: string;

  @Matches(/^\d{10}$/)
  @IsOptional()
  mobile?: string;

  @IsString()
  @MinLength(4)
  @IsOptional()
  currentPassword?: string;

  @IsString()
  @MinLength(6)
  @IsOptional()
  newPassword?: string;
}

export class VerifyPinDto {
  @Matches(/^\d{4}$/)
  pin!: string;
}
