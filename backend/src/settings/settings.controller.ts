import { Body, Controller, Get, Patch, Req } from '@nestjs/common';
import { SettingsService } from './settings.service';
import {
  UpdateDiscountSettingsDto,
  UpdateGstConfigDto,
  UpdateStoreSettingsDto,
} from './dto/update-settings.dto';
import { Public } from '../auth/public.decorator';
import {
  assertPermission,
  extractCorrelationId,
} from '../common/permissions.guard';
import type { AuthenticatedRequest } from '../common/permissions.guard';

@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Public()
  @Get('public')
  async getPublicBranding() {
    return { success: true, data: await this.settings.getPublicBranding() };
  }

  @Get()
  async getSettings() {
    return { success: true, data: await this.settings.getSettings() };
  }

  @Get('discounts')
  async getDiscountSettings(@Req() req: AuthenticatedRequest) {
    return { success: true, data: await this.settings.getDiscountSettingsAccess(req.user) };
  }

  @Patch('discounts')
  async updateDiscountSettings(
    @Body() dto: UpdateDiscountSettingsDto,
    @Req() req: AuthenticatedRequest,
  ) {
    assertPermission(req.user, 'settings.manage');
    return {
      success: true,
      data: await this.settings.updateDiscountSettings(dto, req.user, extractCorrelationId(req)),
    };
  }

  @Patch()
  async updateSettings(@Body() dto: UpdateStoreSettingsDto, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'settings.manage');
    return {
      success: true,
      data: await this.settings.updateSettings(dto, req.user, extractCorrelationId(req)),
    };
  }

  @Get('gst')
  async getGstConfig() {
    return { success: true, data: await this.settings.getGstConfig() };
  }

  @Patch('gst')
  async updateGstConfig(@Body() dto: UpdateGstConfigDto, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'settings.manage');
    return {
      success: true,
      data: await this.settings.updateGstConfig(dto, req.user, extractCorrelationId(req)),
    };
  }
}
