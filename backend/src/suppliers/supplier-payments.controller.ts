import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { SupplierPaymentsService } from './supplier-payments.service';
import { assertPermission } from '../common/permissions.guard';
import { JwtPayload } from '../auth/auth.types';
import { SupplierPaymentDto } from './supplier.dto';

@Controller('suppliers')
export class SupplierPaymentsController { constructor(private readonly payments: SupplierPaymentsService) {} @Get(':id/payments') async list(@Param('id') id: string, @Req() req: Request & { user: JwtPayload }) { assertPermission(req.user, 'suppliers.view'); return { success: true, data: await this.payments.list(id) }; } @Post('payments') async create(@Body() body: SupplierPaymentDto, @Req() req: Request & { user: JwtPayload }) { assertPermission(req.user, 'purchases.payment'); return { success: true, data: await this.payments.create(body, req.user) }; } }
