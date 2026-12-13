import { Body, Controller, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ForbiddenException } from '@nestjs/common';
import { CustomersService } from './customers.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { CustomerStatusDto } from './dto/customer-status.dto';
import { CustomerQueryDto } from './dto/customer-query.dto';
import { JwtPayload } from '../auth/auth.types';
import { extractCorrelationId } from '../common/permissions.guard';

@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}
  @Get()
  async list(@Query() query: CustomerQueryDto, @Req() req: Request & { user: JwtPayload }) { this.require(req, 'customers.view'); return { success: true, data: await this.customers.list(query) }; }
  @Get(':id/history')
  async history(@Param('id') id: string, @Req() req: Request & { user: JwtPayload }) { this.require(req, 'customers.view'); return { success: true, data: await this.customers.history(id) }; }
  @Get(':id')
  async findOne(@Param('id') id: string, @Req() req: Request & { user: JwtPayload }) { this.require(req, 'customers.view'); return { success: true, data: await this.customers.findOne(id) }; }
  @Post()
  async create(@Body() dto: CreateCustomerDto, @Req() req: Request & { user: JwtPayload }) { this.require(req, 'customers.manage'); return { success: true, data: await this.customers.create(dto, req.user, extractCorrelationId(req)) }; }
  @Patch(':id')
  async update(@Param('id') id: string, @Body() dto: UpdateCustomerDto, @Req() req: Request & { user: JwtPayload }) { this.require(req, 'customers.manage'); return { success: true, data: await this.customers.update(id, dto, req.user, extractCorrelationId(req)) }; }
  @Patch(':id/status')
  async status(@Param('id') id: string, @Body() dto: CustomerStatusDto, @Req() req: Request & { user: JwtPayload }) { this.require(req, 'customers.manage'); return { success: true, data: await this.customers.setStatus(id, dto.status, req.user, extractCorrelationId(req)) }; }
  private require(req: Request & { user: { permissions: string[] } }, permission: string) { if (!req.user?.permissions?.includes(permission)) throw new ForbiddenException('Insufficient permission'); }
}
