import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsMongoId,
  IsNumber,
  IsOptional,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { CreatePurchaseOrderItemDto } from '../../purchasing/dto/create-purchase-order.dto';
import { BulkPurchasingItemDto } from '../../ingredients/dto/bulk-purchasing.dto';

export class ReorderQueryDto {
  /** How many days the order should last. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(60)
  days?: number;
}

export class ReorderLineDto extends CreatePurchaseOrderItemDto {
  @IsMongoId({ message: 'กรุณาเลือก Supplier ให้ครบทุกรายการ' })
  supplierId!: string;
}

/** Many lines for many suppliers; the server writes one purchase order per supplier. */
export class CreateReorderDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'กรุณาเลือกอย่างน้อย 1 รายการ' })
  @ArrayMaxSize(300)
  @ArrayUnique((item: ReorderLineDto) => item.ingredientId)
  @ValidateNested({ each: true })
  @Type(() => ReorderLineDto)
  items!: ReorderLineDto[];
}

export class UpdateProcurementSettingsDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: 'เกณฑ์เตือนราคาต้องเป็นตัวเลข' })
  @Min(1, { message: 'เกณฑ์เตือนราคาต้องอย่างน้อย 1%' })
  @Max(500, { message: 'เกณฑ์เตือนราคาต้องไม่เกิน 500%' })
  priceAlertPercent?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'วันเตือนก่อนหมดอายุต้องเป็นจำนวนเต็ม' })
  @Min(0, { message: 'วันเตือนก่อนหมดอายุต้องไม่ติดลบ' })
  @Max(60, { message: 'วันเตือนก่อนหมดอายุต้องไม่เกิน 60 วัน' })
  expiryWarningDays?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  @ArrayUnique((item: BulkPurchasingItemDto) => item.ingredientId)
  @ValidateNested({ each: true })
  @Type(() => BulkPurchasingItemDto)
  items?: BulkPurchasingItemDto[];
}
