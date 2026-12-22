import { Type } from 'class-transformer';
import {
  IsEnum,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
} from 'class-validator';
import { WASTE_REASONS, type WasteReason } from '../schemas/waste.schema';

export class CreateWasteDto {
  @IsMongoId()
  zoneId!: string;

  @IsMongoId()
  ingredientId!: string;

  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  quantity!: number;

  /** Unit `quantity` is entered in; converted to the base unit on create. */
  @IsOptional()
  @IsMongoId()
  unitId?: string;

  @IsEnum(WASTE_REASONS)
  reason!: WasteReason;

  /** The dated lot being thrown away, when reported from the expiry page. */
  @IsOptional()
  @IsMongoId()
  stockLotId?: string;

  @IsOptional()
  @IsString()
  remark?: string;

  /** The picture as a data URL; parseWastePhoto checks its size and content. */
  @IsOptional()
  @IsString()
  photo?: string;
}
