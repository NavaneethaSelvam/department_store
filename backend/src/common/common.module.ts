import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IdempotencyRecordEntity } from './idempotency-record.entity';
import { IdempotencyService } from './idempotency.service';
import { GstCalculatorService } from './gst-calculator.service';
import { InvoiceNumberService } from './invoice-number.service';
import { PermissionsGuard } from './permissions.guard';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([IdempotencyRecordEntity])],
  providers: [
    IdempotencyService,
    GstCalculatorService,
    InvoiceNumberService,
    PermissionsGuard,
  ],
  exports: [
    IdempotencyService,
    GstCalculatorService,
    InvoiceNumberService,
    PermissionsGuard,
  ],
})
export class CommonModule {}
