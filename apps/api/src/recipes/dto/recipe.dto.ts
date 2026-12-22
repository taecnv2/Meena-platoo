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
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class RecipeLineDto {
  @IsMongoId()
  ingredientId!: string;

  @IsNumber()
  @IsPositive({ message: 'จำนวนที่ใช้ต่อจานต้องมากกว่า 0' })
  quantity!: number;

  @IsMongoId()
  unitId!: string;
}

/** The whole recipe is saved at once, both when creating and when editing. */
export class SaveRecipeDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1, { message: 'กรุณาใส่ชื่อเมนู' })
  @MaxLength(120)
  name!: string;

  @IsNumber()
  @Min(0)
  sellingPrice!: number;

  @IsOptional()
  @IsMongoId()
  zoneId?: string | null;

  @IsArray()
  @ArrayMinSize(1, { message: 'กรุณาใส่วัตถุดิบอย่างน้อย 1 รายการ' })
  @ArrayMaxSize(80)
  @ArrayUnique((line: RecipeLineDto) => line.ingredientId, {
    message: 'มีวัตถุดิบซ้ำกันในสูตร',
  })
  @ValidateNested({ each: true })
  @Type(() => RecipeLineDto)
  lines!: RecipeLineDto[];

  @IsOptional()
  @IsIn(['ACTIVE', 'INACTIVE'])
  status?: 'ACTIVE' | 'INACTIVE';
}

export class UpdateCostTargetDto {
  @IsNumber()
  @Min(1)
  @Max(100)
  foodCostTargetPercent!: number;
}
