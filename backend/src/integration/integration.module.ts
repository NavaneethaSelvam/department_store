import { Global, Module } from '@nestjs/common';
import {
  ACCOUNTING_LEDGER_PORT,
  INVENTORY_PORT,
  PRODUCT_CATALOG_PORT,
} from './member1/member1.ports';
import {
  UnavailableAccountingLedgerAdapter,
  UnavailableInventoryAdapter,
  UnavailableProductCatalogAdapter,
} from './member1/member1.adapters';
import { CatalogModule } from '../catalog/catalog.module';
import { CatalogService } from '../catalog/catalog.service';
import { InventoryModule } from '../inventory/inventory.module';
import { InventoryService } from '../inventory/inventory.service';
import { RealInventoryAdapter } from '../inventory/real-inventory.adapter';

@Global()
@Module({
  imports: [CatalogModule, InventoryModule],
  providers: [
    { provide: PRODUCT_CATALOG_PORT, useExisting: CatalogService },
    { provide: INVENTORY_PORT, useClass: RealInventoryAdapter },
    { provide: ACCOUNTING_LEDGER_PORT, useClass: UnavailableAccountingLedgerAdapter },
  ],
  exports: [PRODUCT_CATALOG_PORT, INVENTORY_PORT, ACCOUNTING_LEDGER_PORT],
})
export class IntegrationModule {}
