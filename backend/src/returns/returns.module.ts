import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SalesReturnEntity } from './sales-return.entity';
import { SalesReturnItemEntity } from './sales-return-item.entity';
import { ReturnRefundEntity } from './return-refund.entity';
import { ReturnsService } from './returns.service';
import { ReturnsController } from './returns.controller';
import { CustomersModule } from '../customers/customers.module';
import { PaymentsModule } from '../payments/payments.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([SalesReturnEntity, SalesReturnItemEntity, ReturnRefundEntity]),
    CustomersModule,
    PaymentsModule,
  ],
  controllers: [ReturnsController],
  providers: [ReturnsService],
  exports: [ReturnsService],
})
export class ReturnsModule {}
