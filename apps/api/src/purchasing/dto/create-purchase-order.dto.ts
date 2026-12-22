import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { IsCalendarDate } from '../../common/decorators/is-calendar-date.decorator';

export class CreatePurchaseOrderItemDto {
  @IsMongoId()
  ingredientId!: string;

  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  orderedQuantity!: number;

  /** Unit the line is ordered in (e.g. ลัง). Defaults to the ingredient's base unit. */
  @IsOptional()
  @IsMongoId()
  unitId?: string;

  /** Cost per ordered unit. */
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  unitCost!: number;
}

export class CreatePurchaseOrderDto {
  @IsMongoId()
  supplierId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique((item: CreatePurchaseOrderItemDto) => item.ingredientId)
  @ValidateNested({ each: true })
  @Type(() => CreatePurchaseOrderItemDto)
  items!: CreatePurchaseOrderItemDto[];

  /** 'YYYY-MM-DD' the supplier should deliver by. */
  @IsOptional()
  @IsCalendarDate()
  expectedOn?: string;

  @IsOptional()
  @IsString()
  remark?: string;
}
