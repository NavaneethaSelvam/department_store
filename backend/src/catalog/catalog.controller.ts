import { Body, Controller, Get, NotFoundException, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { CatalogService } from './catalog.service';
import {
  assertPermission,
  extractCorrelationId,
} from '../common/permissions.guard';
import type { AuthenticatedRequest } from '../common/permissions.guard';
import {
  AssignBarcodeDto,
  BrandDto,
  BulkGenerateBarcodesDto,
  BulkPriceUpdateDto,
  CategoryDto,
  CreateBarcodePrintJobDto,
  ImportProductsDto,
  ProductDto,
  UpdateCategoryDto,
  UpdateProductDto,
} from './catalog.dto';

@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('products')
  async products(@Query() q: Record<string, string | undefined>, @Req() r: AuthenticatedRequest) {
    assertPermission(r.user, 'products.view');
    return { success: true, data: await this.catalog.listProducts(q) };
  }

  @Post('products')
  async createProduct(@Body() b: ProductDto, @Req() r: AuthenticatedRequest) {
    assertPermission(r.user, 'products.create');
    return {
      success: true,
      data: await this.catalog.createProduct(b, r.user, extractCorrelationId(r)),
    };
  }

  @Post('products/bulk-prices')
  async bulkPrices(@Body() b: BulkPriceUpdateDto, @Req() r: AuthenticatedRequest) {
    assertPermission(r.user, 'products.bulk_price');
    return {
      success: true,
      data: await this.catalog.bulkUpdatePrices(b, r.user, extractCorrelationId(r)),
    };
  }

  @Post('products/import')
  async importProducts(@Body() b: ImportProductsDto, @Req() r: AuthenticatedRequest) {
    assertPermission(r.user, 'products.create');
    return {
      success: true,
      data: await this.catalog.importProducts(b, r.user, extractCorrelationId(r)),
    };
  }

  @Patch('products/:id')
  async updateProduct(
    @Param('id') id: string,
    @Body() b: UpdateProductDto,
    @Req() r: AuthenticatedRequest,
  ) {
    assertPermission(r.user, 'products.edit');
    return {
      success: true,
      data: await this.catalog.updateProduct(id, b, r.user, extractCorrelationId(r)),
    };
  }

  @Patch('products/:id/status')
  async toggleProductStatus(
    @Param('id') id: string,
    @Body() b: { status: 'ACTIVE' | 'INACTIVE' },
    @Req() r: AuthenticatedRequest,
  ) {
    assertPermission(r.user, 'products.delete');
    return {
      success: true,
      data: await this.catalog.updateProduct(id, { status: b.status }, r.user, extractCorrelationId(r)),
    };
  }

  @Get('categories')
  async categories(@Query() q: Record<string, string | undefined>, @Req() r: AuthenticatedRequest) {
    assertPermission(r.user, 'products.view');
    return { success: true, data: await this.catalog.listCategories(q) };
  }

  @Post('categories')
  async createCategory(@Body() b: CategoryDto, @Req() r: AuthenticatedRequest) {
    assertPermission(r.user, 'categories.manage');
    return {
      success: true,
      data: await this.catalog.createCategory(b, r.user, extractCorrelationId(r)),
    };
  }

  @Patch('categories/:id')
  async updateCategory(
    @Param('id') id: string,
    @Body() b: UpdateCategoryDto,
    @Req() r: AuthenticatedRequest,
  ) {
    assertPermission(r.user, 'categories.manage');
    return {
      success: true,
      data: await this.catalog.updateCategory(id, b, r.user, extractCorrelationId(r)),
    };
  }

  @Get('brands')
  async brands(@Query() q: Record<string, string | undefined>, @Req() r: AuthenticatedRequest) {
    assertPermission(r.user, 'products.view');
    return { success: true, data: await this.catalog.listBrands(q) };
  }

  @Post('brands')
  async createBrand(@Body() b: BrandDto, @Req() r: AuthenticatedRequest) {
    assertPermission(r.user, 'brands.manage');
    return {
      success: true,
      data: await this.catalog.createBrand(b, r.user, extractCorrelationId(r)),
    };
  }

  @Patch('brands/:id')
  async updateBrand(
    @Param('id') id: string,
    @Body() b: UpdateCategoryDto,
    @Req() r: AuthenticatedRequest,
  ) {
    assertPermission(r.user, 'brands.manage');
    return {
      success: true,
      data: await this.catalog.updateBrand(id, b, r.user, extractCorrelationId(r)),
    };
  }

  @Get('barcodes/lookup/:barcode')
  async lookup(@Param('barcode') barcode: string, @Req() r: AuthenticatedRequest) {
    assertPermission(r.user, 'products.view');
    const item = await this.catalog.resolveBarcode(barcode);
    if (!item) throw new NotFoundException(`No product found for barcode "${barcode}"`);
    return { success: true, data: item };
  }

  @Post('barcodes/assign')
  async assignBarcode(@Body() b: AssignBarcodeDto, @Req() r: AuthenticatedRequest) {
    assertPermission(r.user, b.isRegeneration ? 'barcode.regenerate' : 'barcode.generate');
    return {
      success: true,
      data: await this.catalog.assignBarcode(b, r.user, extractCorrelationId(r)),
    };
  }

  @Post('barcodes/bulk-generate')
  async bulkGenerate(@Body() b: BulkGenerateBarcodesDto, @Req() r: AuthenticatedRequest) {
    assertPermission(r.user, 'barcode.generate');
    return {
      success: true,
      data: await this.catalog.bulkGenerateBarcodes(b.sellableKeys, r.user, extractCorrelationId(r)),
    };
  }

  @Get('barcodes/print-jobs')
  async listPrintJobs(@Req() r: AuthenticatedRequest) {
    assertPermission(r.user, 'barcode.print');
    return { success: true, data: await this.catalog.listPrintJobs() };
  }

  @Post('barcodes/print-jobs')
  async createPrintJob(@Body() b: CreateBarcodePrintJobDto, @Req() r: AuthenticatedRequest) {
    assertPermission(r.user, 'barcode.print');
    return {
      success: true,
      data: await this.catalog.createPrintJob(b, r.user, extractCorrelationId(r)),
    };
  }
}
