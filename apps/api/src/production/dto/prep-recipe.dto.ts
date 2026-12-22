import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class PrepLineDto {
  @IsMongoId()
  ingredientId!: string;

  @IsNumber()
  @IsPositive({ message: 'จำนวนที่ใช้ต้องมากกว่า 0' })
  quantity!: number;

  @IsMongoId()
  unitId!: string;
}

/** The whole recipe is saved at once, both when creating and when editing. */
export class SavePrepRecipeDto {
  @IsMongoId({ message: 'กรุณาเลือกของที่ทำได้' })
  ingredientId!: string;

  @IsNumber()
  @IsPositive({ message: 'จำนวนที่ได้ต้องมากกว่า 0' })
  yieldQuantity!: number;

  @IsMongoId()
  yieldUnitId!: string;

  @IsArray()
  @ArrayMinSize(1, { message: 'กรุณาใส่วัตถุดิบอย่างน้อย 1 รายการ' })
  @ArrayMaxSize(80)
  @ArrayUnique((line: PrepLineDto) => line.ingredientId, {
    message: 'มีวัตถุดิบซ้ำกันในสูตร',
  })
  @ValidateNested({ each: true })
  @Type(() => PrepLineDto)
  lines!: PrepLineDto[];

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(2000)
  method?: string;

  @IsOptional()
  @IsIn(['ACTIVE', 'INACTIVE'])
  status?: 'ACTIVE' | 'INACTIVE';
}

/** Making a prep recipe: what really went in and what really came out. */
export class CreatePrepBatchDto {
  @IsMongoId()
  zoneId!: string;

  @IsMongoId()
  prepRecipeId!: string;

  /** How many times the recipe was made (0.5 = half); what the recipe says is worked out from it. */
  @IsNumber()
  @IsPositive({ message: 'จำนวนรอบที่ทำต้องมากกว่า 0' })
  batches!: number;

  @IsArray()
  @ArrayMinSize(1, { message: 'กรุณาใส่วัตถุดิบที่ใช้อย่างน้อย 1 รายการ' })
  @ArrayMaxSize(80)
  @ArrayUnique((line: PrepLineDto) => line.ingredientId, {
    message: 'มีวัตถุดิบซ้ำกันในรายการ',
  })
  @ValidateNested({ each: true })
  @Type(() => PrepLineDto)
  lines!: PrepLineDto[];

  @IsNumber()
  @IsPositive({ message: 'จำนวนที่ได้ต้องมากกว่า 0' })
  outputQuantity!: number;

  @IsMongoId()
  outputUnitId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  remark?: string;
}
