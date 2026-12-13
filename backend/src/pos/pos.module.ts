import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HeldBillEntity } from './held-bill.entity';
import { PosService } from './pos.service';
import { PosController } from './pos.controller';
import { SalesModule } from '../sales/sales.module';

@Module({
  imports: [TypeOrmModule.forFeature([HeldBillEntity]), SalesModule],
  controllers: [PosController],
  providers: [PosService],
})
export class PosModule {}
