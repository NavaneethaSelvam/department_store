import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { JwtPayload } from './auth.types';
import { Public } from './public.decorator';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  async login(@Body() dto: LoginDto) {
    const result = await this.auth.login(dto);
    return { success: true, data: result };
  }

  @Post('logout')
  logout() {
    return { success: true, data: null };
  }

  @Get('me')
  async me(@Req() request: Request & { user: JwtPayload }) {
    return { success: true, data: await this.auth.me(request.user) };
  }
}
