import type { DataSource } from 'typeorm';
import type { AuditService } from '../audit/audit.service';
import type { InventoryService } from '../inventory/inventory.service';
import { CatalogService } from './catalog.service';

describe('CatalogService.resolveBarcode', () => {
  it('resolves an active variant barcode with its own price and shared GST', async () => {
    const query = jest.fn().mockResolvedValue([
      {
        product_id: 'P-1',
        variant_id: 'V-1',
        name: 'Rice',
        hsn_code: '1006',
        unit: 'kg',
        gst_rate: '18',
        v_gst_rate: '5',
        p_status: 'ACTIVE',
        v_status: 'ACTIVE',
        category_id: 'CAT-1',
        category_name: 'Grains',
        v_sku: 'RICE-001-V1',
        v_barcode: '8901234567890',
        v_unit: 'kg',
        v_weight_unit: 'kg',
        v_individual_weight: '1',
        v_selling: '120',
        v_purchase: '100',
        v_mrp: '130',
        stock: '8',
      },
    ]);
    const service = new CatalogService(
      { query } as unknown as DataSource,
      {} as InventoryService,
      {} as AuditService,
    );

    const item = await service.resolveBarcode(' 8901234567890 ');

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('AND p.has_variants = true'),
      ['8901234567890'],
    );
    expect(item).toMatchObject({
      sellableKey: 'VARIANT:V-1',
      productId: 'P-1',
      variantId: 'V-1',
      sku: 'RICE-001-V1',
      barcode: '8901234567890',
      sellingPrice: 120,
      gstRate: 5,
      isActive: true,
    });
  });

  it('only resolves a parent barcode for products without variants', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          product_id: 'P-2',
          variant_id: null,
          name: 'Soap',
          hsn_code: '3401',
          unit: 'Piece',
          gst_rate: '18',
          p_status: 'ACTIVE',
          category_id: 'CAT-2',
          category_name: 'Bath',
          p_individual_weight: '0.5',
          p_weight_unit: 'g',
          p_sku: 'SOAP-001',
          p_barcode: 'DZ10045001',
          p_selling: '36',
          p_purchase: '28',
          p_mrp: '40',
          stock: '10',
        },
      ]);
    const service = new CatalogService(
      { query } as unknown as DataSource,
      {} as InventoryService,
      {} as AuditService,
    );

    const item = await service.resolveBarcode('DZ10045001');

    expect(query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('AND p.has_variants = false'),
      ['DZ10045001'],
    );
    expect(item).toMatchObject({
      sellableKey: 'PRODUCT:P-2',
      sellingPrice: 36,
      gstRate: 18,
      unit: 'Piece',
      weightUnit: 'g',
      individualWeight: 0.5,
      variantLabel: '0.5g',
      isActive: true,
    });
  });
});
