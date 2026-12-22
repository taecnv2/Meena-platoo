import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsMongoId,
  IsNumber,
  Min,
  ValidateNested,
} from 'class-validator';

export class ZoneMinimumItemDto {
  @IsMongoId()
  ingredientId!: string;

  /** Base unit; 0 takes the minimum away. */
  @Type(() => Number)
  @IsNumber({}, { message: 'ขั้นต่ำต้องเป็นตัวเลข' })
  @Min(0, { message: 'ขั้นต่ำต้องไม่ติดลบ' })
  minimumStock!: number;
}

export class ZoneMinimumsDto {
  @IsMongoId({ message: 'กรุณาเลือกโซน' })
  zoneId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(1000)
  @ArrayUnique((item: ZoneMinimumItemDto) => item.ingredientId)
  @ValidateNested({ each: true })
  @Type(() => ZoneMinimumItemDto)
  items!: ZoneMinimumItemDto[];
}
