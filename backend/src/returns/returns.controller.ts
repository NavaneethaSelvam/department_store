import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ReturnsService } from './returns.service';
import { CreateReturnDto, RefundReturnDto, ReturnQueryDto } from './dto/return.dto';
import {
  assertPermission,
  extractCorrelationId,
} from '../common/permissions.guard';
import type { AuthenticatedRequest } from '../common/permissions.guard';

@Controller('returns')
export class ReturnsController {
  constructor(private readonly returns: ReturnsService) {}

  @Post()
  async create(@Body() dto: CreateReturnDto, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'returns.process');
    return {
      success: true,
      data: await this.returns.createReturn(dto, req.user, extractCorrelationId(req)),
    };
  }

  @Get()
  async list(@Query() query: ReturnQueryDto, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'returns.view');
    return { success: true, data: await this.returns.list(query) };
  }

  @Get(':id')
  async findOne(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'returns.view');
    return { success: true, data: await this.returns.findOne(id) };
  }

  @Post(':id/approve')
  async approve(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'returns.process');
    return {
      success: true,
      data: await this.returns.approveReturn(id, req.user, extractCorrelationId(req)),
    };
  }

  @Post(':id/refund')
  async refund(
    @Param('id') id: string,
    @Body() dto: RefundReturnDto,
    @Req() req: AuthenticatedRequest,
  ) {
    assertPermission(req.user, 'returns.process');
    return {
      success: true,
      data: await this.returns.refundReturn(id, dto, req.user, extractCorrelationId(req)),
    };
  }
}
