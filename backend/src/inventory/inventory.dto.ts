import { IsIn, IsNumber, IsString, Min } from 'class-validator'; import { Type } from 'class-transformer';
export class StockAdjustmentDto { @IsString() sellableKey!:string; @IsIn(['ADD','REDUCE','DAMAGED','EXPIRED']) adjustmentType!:string; @Type(()=>Number) @IsNumber() @Min(0.001) quantity!:number; @IsString() reason!:string; }
