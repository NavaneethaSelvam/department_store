import { Module } from '@nestjs/common';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import { VariantsController } from './variants.controller';

@Module({ controllers: [CatalogController, VariantsController], providers: [CatalogService], exports: [CatalogService] })
export class CatalogModule {}
