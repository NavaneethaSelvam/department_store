import { Controller, Get, Query, Req } from '@nestjs/common';
import { DashboardService } from './dashboard.service';
import { assertPermission } from '../common/permissions.guard';
import type { AuthenticatedRequest } from '../common/permissions.guard';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get('summary')
  async summary(@Query('range') range: string | undefined, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'dashboard.view');
    return { success: true, data: await this.dashboard.getSummary(range || '7D') };
  }

  @Get('sales-trend')
  async salesTrend(@Query('days') days: string | undefined, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'dashboard.view');
    return {
      success: true,
      data: await this.dashboard.getSalesTrend(days ? Number(days) : 7),
    };
  }

  @Get('payment-summary')
  async paymentSummary(@Query('range') range: string | undefined, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'dashboard.view');
    return { success: true, data: await this.dashboard.getPaymentSummary(range || '7D') };
  }

  @Get('recent-sales')
  async recentSales(@Query('limit') limit: string | undefined, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'dashboard.view');
    return {
      success: true,
      data: await this.dashboard.getRecentSales(limit ? Number(limit) : 6),
    };
  }
}
