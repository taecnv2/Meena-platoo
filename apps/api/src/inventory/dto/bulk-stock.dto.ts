import { OmitType } from '@nestjs/mapped-types';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsMongoId,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import {
  STOCK_OUT_REASONS,
  type StockOutReason,
} from '../../stock-movements/schemas/stock-movement.schema';
import { StockInDto } from './stock-in.dto';
import { StockOutDto } from './stock-out.dto';

const MAX_LINES = 200;

export class BulkStockInItemDto extends OmitType(StockInDto, [
  'zoneId',
  'supplierId',
  'invoiceNo',
] as const) {}

/** One delivery: many lines sharing a zone, supplier and bill. Saved all together or not at all. */
export class BulkStockInDto {
  @IsMongoId()
  zoneId!: string;

  @IsOptional()
  @IsMongoId()
  supplierId?: string;

  @IsOptional()
  @IsString()
  invoiceNo?: string;

  @IsArray()
  @ArrayMinSize(1, { message: 'กรุณาเพิ่มอย่างน้อย 1 รายการ' })
  @ArrayMaxSize(MAX_LINES)
  @ValidateNested({ each: true })
  @Type(() => BulkStockInItemDto)
  items!: BulkStockInItemDto[];
}

export class BulkStockOutItemDto extends OmitType(StockOutDto, [
  'zoneId',
  'reason',
] as const) {}

/** One issue: many lines leaving a zone for the same reason. Saved all together or not at all. */
export class BulkStockOutDto {
  @IsMongoId()
  zoneId!: string;

  @IsOptional()
  @IsIn(STOCK_OUT_REASONS)
  reason?: StockOutReason;

  @IsArray()
  @ArrayMinSize(1, { message: 'กรุณาเพิ่มอย่างน้อย 1 รายการ' })
  @ArrayMaxSize(MAX_LINES)
  @ValidateNested({ each: true })
  @Type(() => BulkStockOutItemDto)
  items!: BulkStockOutItemDto[];
}
