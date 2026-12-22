import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsMongoId,
  IsNumber,
  IsOptional,
  Min,
  ValidateNested,
} from 'class-validator';

export class StockCountItemInputDto {
  @IsMongoId()
  ingredientId!: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  actualQuantity!: number;
}

export class CreateStockCountDto {
  @IsMongoId()
  zoneId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique((item: StockCountItemInputDto) => item.ingredientId, {
    message: 'มีวัตถุดิบซ้ำกันในรายการตรวจนับ',
  })
  @ValidateNested({ each: true })
  @Type(() => StockCountItemInputDto)
  items!: StockCountItemInputDto[];

  /** Set when repeating a count that was sent back. */
  @IsOptional()
  @IsMongoId()
  recountOf?: string;

  /** The count round this was done for. */
  @IsOptional()
  @IsMongoId()
  roundId?: string;
}
