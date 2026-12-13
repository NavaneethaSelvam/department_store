import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import {
  AccountingLedgerPort,
  CatalogProductItem,
  DashboardInventorySummary,
  InventoryMutationResult,
  InventoryPort,
  ProductCatalogPort,
} from './member1.ports';

/**
 * Default adapter when Member 1 (Products, Barcodes, Categories) is not yet implemented.
 * Refuses to invent fake catalog records and surfaces explicit integration-pending errors.
 */
@Injectable()
export class UnavailableProductCatalogAdapter implements ProductCatalogPort {
  isAvailable(): boolean {
    return false;
  }

  private throwUnavailable(): never {
    throw new ServiceUnavailableException({
      code: 'MEMBER1_PRODUCT_CATALOG_UNAVAILABLE',
      message:
        'Product catalog integration (Member 1: Products & Barcodes) is not available yet. Real products cannot be resolved without Member 1 APIs.',
    });
  }

  async searchProducts(): Promise<CatalogProductItem[]> {
    this.throwUnavailable();
  }

  async resolveBarcode(): Promise<CatalogProductItem | null> {
    this.throwUnavailable();
  }

  async getSellableItem(): Promise<CatalogProductItem | null> {
    this.throwUnavailable();
  }

  async getSellableItems(): Promise<Map<string, CatalogProductItem>> {
    this.throwUnavailable();
  }
}

/**
 * Default adapter when Member 1 (Inventory & Stock Movements) is not yet implemented.
 * Never claims stock was deducted or restored when no inventory backend exists.
 */
@Injectable()
export class UnavailableInventoryAdapter implements InventoryPort {
  isAvailable(): boolean {
    return false;
  }

  async deductSaleStock(): Promise<InventoryMutationResult> {
    return {
      applied: false,
      status: 'PENDING_INTEGRATION',
      reason: 'Member 1 inventory integration unavailable; stock deduction deferred until Inventory module is connected.',
    };
  }

  async restoreCancelledSaleStock(): Promise<InventoryMutationResult> {
    return {
      applied: false,
      status: 'PENDING_INTEGRATION',
      reason: 'Member 1 inventory integration unavailable; stock restoration deferred until Inventory module is connected.',
    };
  }

  async processReturnStock(): Promise<InventoryMutationResult> {
    return {
      applied: false,
      status: 'PENDING_INTEGRATION',
      reason: 'Member 1 inventory integration unavailable; return stock routing (sellable vs damaged) deferred until Inventory module is connected.',
    };
  }

  async getDashboardInventorySummary(): Promise<DashboardInventorySummary> {
    return {
      available: false,
      reason: 'Member 1 Inventory & Product modules are not yet integrated.',
      totalProducts: null,
      totalStockQty: null,
      lowStockCount: null,
      outOfStockCount: null,
      lowStockItems: [],
    };
  }
}

@Injectable()
export class UnavailableAccountingLedgerAdapter implements AccountingLedgerPort {
  isAvailable(): boolean {
    return false;
  }

  async postExpense(): Promise<{ posted: boolean; status: 'POSTED' | 'NOT_INTEGRATED'; reason?: string }> {
    return {
      posted: false,
      status: 'NOT_INTEGRATED',
      reason: 'External accounting ledger integration is not configured.',
    };
  }
}
