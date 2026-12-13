import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { InventoryService } from './inventory.service';
import { assertPermission } from '../common/permissions.guard';
import { JwtPayload } from '../auth/auth.types';
import { StockAdjustmentDto } from './inventory.dto';
@Controller('inventory') export class InventoryController { constructor(private readonly inventory:InventoryService){} @Get() async list(@Query() q:any,@Req() r:Request&{user:JwtPayload}){assertPermission(r.user,'inventory.view');return {success:true,data:await this.inventory.list(q)}} @Get('movements') async movements(@Query() q:any,@Req() r:Request&{user:JwtPayload}){assertPermission(r.user,'inventory.view');return {success:true,data:await this.inventory.movements(q)}} @Post('adjust') async adjust(@Body() b:StockAdjustmentDto,@Req() r:Request&{user:JwtPayload}){assertPermission(r.user,'inventory.adjust');return {success:true,data:await this.inventory.adjust(b,r.user)}} }
