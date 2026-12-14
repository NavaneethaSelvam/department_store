import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { InventoryService } from './inventory.service';
import {
  assertPermission,
  extractCorrelationId,
} from '../common/permissions.guard';
import type { AuthenticatedRequest } from '../common/permissions.guard';
import { InventoryQueryDto, MovementQueryDto, StockAdjustmentDto } from './inventory.dto';

@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Get()
  async list(@Query() q: InventoryQueryDto, @Req() r: AuthenticatedRequest) {
    assertPermission(r.user, 'inventory.view');
    return { success: true, data: await this.inventory.list(q) };
  }

  @Get('movements')
  async movements(@Query() q: MovementQueryDto, @Req() r: AuthenticatedRequest) {
    assertPermission(r.user, 'inventory.view');
    return { success: true, data: await this.inventory.movements(q) };
  }

  @Post('adjust')
  async adjust(@Body() b: StockAdjustmentDto, @Req() r: AuthenticatedRequest) {
    assertPermission(r.user, 'inventory.adjust');
    return {
      success: true,
      data: await this.inventory.adjust(b, r.user, extractCorrelationId(r)),
    };
  }
}
