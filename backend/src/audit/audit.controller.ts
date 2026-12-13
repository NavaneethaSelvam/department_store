import { Controller, Get, Query, Req } from '@nestjs/common';
import { AuditService } from './audit.service';
import { assertPermission } from '../common/permissions.guard';
import type { AuthenticatedRequest } from '../common/permissions.guard';

@Controller('audit-logs')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  async list(
    @Query('module') module: string | undefined,
    @Query('entityType') entityType: string | undefined,
    @Query('fromDate') fromDate: string | undefined,
    @Query('toDate') toDate: string | undefined,
    @Query('search') search: string | undefined,
    @Query('page') page: string | undefined,
    @Query('limit') limit: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    assertPermission(req.user, 'audit.view');
    const data = await this.audit.list({
      module,
      entityType,
      fromDate,
      toDate,
      search,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
    return { success: true, data };
  }
}
