import { Controller, Get, Query, Req } from '@nestjs/common';
import { GstService } from './gst.service';
import { assertPermission } from '../common/permissions.guard';
import type { AuthenticatedRequest } from '../common/permissions.guard';

@Controller('gst')
export class GstController {
  constructor(private readonly gst: GstService) {}

  @Get('invoices')
  async invoices(
    @Query('search') search: string | undefined,
    @Query('status') status: string | undefined,
    @Query('fromDate') fromDate: string | undefined,
    @Query('toDate') toDate: string | undefined,
    @Query('page') page: string | undefined,
    @Query('limit') limit: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    assertPermission(req.user, 'invoices.view');
    return {
      success: true,
      data: await this.gst.listInvoices(
        {
          search,
          status,
          fromDate,
          toDate,
          page: page ? Number(page) : undefined,
          limit: limit ? Number(limit) : undefined,
        },
        req.user,
      ),
    };
  }

  @Get('summary')
  async summary(
    @Query('fromDate') fromDate: string | undefined,
    @Query('toDate') toDate: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!req.user?.permissions?.includes('invoices.view') && !req.user?.permissions?.includes('reports.gst')) {
      assertPermission(req.user, 'invoices.view');
    }
    return {
      success: true,
      data: await this.gst.getSummary({ fromDate, toDate }),
    };
  }
}
