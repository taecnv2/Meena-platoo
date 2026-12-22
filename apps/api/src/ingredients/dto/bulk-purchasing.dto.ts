import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsMongoId,
  IsOptional,
  Max,
  Min,
} from 'class-validator';

export class BulkPurchasingItemDto {
  @IsMongoId()
  ingredientId!: string;

  /** null = no regular supplier. */
  @IsOptional()
  @IsMongoId()
  preferredSupplierId?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'วันรอของต้องเป็นจำนวนเต็ม' })
  @Min(0, { message: 'วันรอของต้องไม่ติดลบ' })
  @Max(60, { message: 'วันรอของต้องไม่เกิน 60 วัน' })
  leadTimeDays?: number;

  @IsOptional()
  @IsBoolean()
  trackExpiry?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'วันที่เก็บได้ต้องเป็นจำนวนเต็ม' })
  @Min(1, { message: 'วันที่เก็บได้ต้องอย่างน้อย 1 วัน' })
  @Max(1095, { message: 'วันที่เก็บได้ต้องไม่เกิน 3 ปี' })
  shelfLifeDays?: number | null;
}
