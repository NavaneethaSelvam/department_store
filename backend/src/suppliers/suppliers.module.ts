import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SupplierPaymentsController } from './supplier-payments.controller';
import { SupplierPaymentsService } from './supplier-payments.service';
import { SupplierEntity, SupplierPaymentEntity } from './supplier.entities';
import { SuppliersController } from './suppliers.controller';
import { SuppliersService } from './suppliers.service';

@Module({
  imports: [TypeOrmModule.forFeature([SupplierEntity, SupplierPaymentEntity])],
  controllers: [SupplierPaymentsController, SuppliersController],
  providers: [SuppliersService, SupplierPaymentsService],
  exports: [SuppliersService, SupplierPaymentsService],
})
export class SuppliersModule {}
