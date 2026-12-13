import { Body, Controller, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { CatalogService } from './catalog.service';
import { assertPermission } from '../common/permissions.guard';
import { JwtPayload } from '../auth/auth.types';
import { CategoryDto, BrandDto, ProductDto, UpdateCategoryDto, UpdateProductDto } from './catalog.dto';

@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}
  @Get('products') async products(@Query() q: any, @Req() r: Request & {user: JwtPayload}) { assertPermission(r.user,'products.view'); return { success:true, data: await this.catalog.list('products', q) }; }
  @Post('products') async createProduct(@Body() b: ProductDto, @Req() r: Request & {user: JwtPayload}) { assertPermission(r.user,'products.create'); return {success:true,data:await this.catalog.create('products',b)}; }
  @Patch('products/:id') async updateProduct(@Param('id') id:string,@Body() b:UpdateProductDto,@Req() r: Request & {user: JwtPayload}) { assertPermission(r.user,'products.edit'); return {success:true,data:await this.catalog.update('products',id,b)}; }
  @Get('categories') async categories(@Query() q:any,@Req() r: Request & {user: JwtPayload}) { assertPermission(r.user,'products.view'); return {success:true,data:await this.catalog.list('categories',q)}; }
  @Post('categories') async createCategory(@Body() b:CategoryDto,@Req() r: Request & {user: JwtPayload}) { assertPermission(r.user,'categories.manage'); return {success:true,data:await this.catalog.create('categories',b)}; }
  @Patch('categories/:id') async updateCategory(@Param('id') id:string,@Body() b:UpdateCategoryDto,@Req() r: Request & {user: JwtPayload}) { assertPermission(r.user,'categories.manage'); return {success:true,data:await this.catalog.update('categories',id,b)}; }
  @Get('brands') async brands(@Query() q:any,@Req() r: Request & {user: JwtPayload}) { assertPermission(r.user,'products.view'); return {success:true,data:await this.catalog.list('brands',q)}; }
  @Post('brands') async createBrand(@Body() b:BrandDto,@Req() r: Request & {user: JwtPayload}) { assertPermission(r.user,'brands.manage'); return {success:true,data:await this.catalog.create('brands',b)}; }
  @Patch('brands/:id') async updateBrand(@Param('id') id:string,@Body() b:UpdateCategoryDto,@Req() r: Request & {user: JwtPayload}) { assertPermission(r.user,'brands.manage'); return {success:true,data:await this.catalog.update('brands',id,b)}; }
  @Get('barcodes/lookup/:barcode') async lookup(@Param('barcode') barcode:string,@Req() r: Request & {user: JwtPayload}) { assertPermission(r.user,'products.view'); const item=await this.catalog.resolveBarcode(barcode); return {success:true,data:item}; }
}
