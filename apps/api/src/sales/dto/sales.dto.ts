import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  SALES_LINE_KINDS,
  type SalesLineKind,
} from '../schemas/sales-day.schema';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** What the person said a name means; without it the system works it out. */
export class SalesChoiceDto {
  @IsIn(SALES_LINE_KINDS)
  kind!: SalesLineKind;

  @ValidateIf((choice: SalesChoiceDto) => choice.kind === 'RECIPE')
  @IsMongoId()
  recipeId?: string;

  @ValidateIf((choice: SalesChoiceDto) => choice.kind === 'INGREDIENT')
  @IsMongoId()
  ingredientId?: string;

  @IsOptional()
  @IsMongoId()
  unitId?: string;

  @IsOptional()
  @IsMongoId()
  zoneId?: string;
}

export class SalesLineDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;

  @IsNumber()
  @IsPositive()
  quantity!: number;

  /** Baht for the whole line; without it the recipe's price is used. */
  @IsOptional()
  @IsNumber()
  @Min(0)
  amount?: number;

  @IsOptional()
  @ValidateNested()
  @Type(() => SalesChoiceDto)
  choice?: SalesChoiceDto;
}

export class SalesDto {
  @Matches(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, {
    message: 'วันที่ขายไม่ถูกต้อง',
  })
  date!: string;

  @IsIn(['FILE', 'MANUAL'])
  source!: 'FILE' | 'MANUAL';

  @IsOptional()
  @IsString()
  @MaxLength(200)
  fileName?: string;

  @IsArray()
  @ArrayMinSize(1, { message: 'ยังไม่มีรายการขาย' })
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => SalesLineDto)
  lines!: SalesLineDto[];
}

export class CancelSalesDto {
  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'กรุณาระบุเหตุผล' })
  @MaxLength(300)
  reason!: string;
}
