import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsMongoId,
  IsNumber,
  IsOptional,
  Min,
  ValidateNested,
} from 'class-validator';

export class BulkPricingItemDto {
  @IsMongoId()
  ingredientId!: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: 'ราคาต้องเป็นตัวเลข' })
  @Min(0, { message: 'ราคาต้องไม่ติดลบ' })
  defaultCost?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: 'ขั้นต่ำต้องเป็นตัวเลข' })
  @Min(0, { message: 'ขั้นต่ำต้องไม่ติดลบ' })
  minimumStock?: number;
}

export class BulkPricingDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(1000)
  @ArrayUnique((item: BulkPricingItemDto) => item.ingredientId)
  @ValidateNested({ each: true })
  @Type(() => BulkPricingItemDto)
  items!: BulkPricingItemDto[];
}
