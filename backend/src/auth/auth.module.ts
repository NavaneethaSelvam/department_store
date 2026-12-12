import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './auth.guard';
import { JwtTokenService } from './jwt.service';
import { PasswordService } from './password.service';

@Module({ controllers: [AuthController], providers: [AuthService, JwtAuthGuard, JwtTokenService, PasswordService], exports: [AuthService, JwtTokenService, PasswordService, JwtAuthGuard] })
export class AuthModule {}
