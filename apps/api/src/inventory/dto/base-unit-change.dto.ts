import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsPositive,
} from 'class-validator';

export class BaseUnitChangeDto {
  @IsMongoId()
  ingredientId!: string;

  @IsMongoId()
  newBaseUnitId!: string;

  /** 1 current base unit = `factor` new base units (1 ลัง = 12 ขวด -> 12). Optional on a dry run. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: 'จำนวนแปลงหน่วยต้องเป็นตัวเลข' })
  @IsPositive({ message: 'จำนวนแปลงหน่วยต้องมากกว่า 0' })
  factor?: number;

  /** true = only return the plan (preview), nothing is written. */
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;
}
