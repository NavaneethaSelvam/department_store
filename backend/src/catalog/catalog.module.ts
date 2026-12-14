import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { InventoryModule } from '../inventory/inventory.module';
import { CatalogController } from './catalog.controller';
import {
  BarcodePrintJobEntity,
  BrandEntity,
  CategoryEntity,
  ProductEntity,
  ProductVariantEntity,
} from './catalog.entities';
import { CatalogService } from './catalog.service';
import { VariantsController } from './variants.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      CategoryEntity,
      BrandEntity,
      ProductEntity,
      ProductVariantEntity,
      BarcodePrintJobEntity,
    ]),
    InventoryModule,
  ],
  controllers: [CatalogController, VariantsController],
  providers: [CatalogService],
  exports: [CatalogService],
})
export class CatalogModule {}
