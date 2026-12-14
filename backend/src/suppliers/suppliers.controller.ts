import { Body, Controller, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import {
  assertPermission,
  extractCorrelationId,
} from '../common/permissions.guard';
import type { AuthenticatedRequest } from '../common/permissions.guard';
import { SupplierDto, SupplierStatusDto, UpdateSupplierDto } from './supplier.dto';
import { SuppliersService } from './suppliers.service';

@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly service: SuppliersService) {}

  @Get()
  async list(@Query() q: Record<string, string | undefined>, @Req() r: AuthenticatedRequest) {
    assertPermission(r.user, 'suppliers.view');
    return { success: true, data: await this.service.list(q) };
  }

  @Get(':id/history')
  async history(@Param('id') id: string, @Req() r: AuthenticatedRequest) {
    assertPermission(r.user, 'suppliers.view');
    return { success: true, data: await this.service.history(id) };
  }

  @Get(':id')
  async find(@Param('id') id: string, @Req() r: AuthenticatedRequest) {
    assertPermission(r.user, 'suppliers.view');
    return { success: true, data: await this.service.find(id) };
  }

  @Post()
  async create(@Body() b: SupplierDto, @Req() r: AuthenticatedRequest) {
    assertPermission(r.user, 'suppliers.manage');
    return {
      success: true,
      data: await this.service.create(b, r.user, extractCorrelationId(r)),
    };
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() b: UpdateSupplierDto,
    @Req() r: AuthenticatedRequest,
  ) {
    assertPermission(r.user, 'suppliers.manage');
    return {
      success: true,
      data: await this.service.update(id, b, r.user, extractCorrelationId(r)),
    };
  }

  @Patch(':id/status')
  async status(
    @Param('id') id: string,
    @Body() b: SupplierStatusDto,
    @Req() r: AuthenticatedRequest,
  ) {
    assertPermission(r.user, 'suppliers.manage');
    return {
      success: true,
      data: await this.service.update(id, { status: b.status }, r.user, extractCorrelationId(r)),
    };
  }
}
