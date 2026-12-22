import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsMongoId,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { COUNT_ROUND_SCOPES, type CountRoundScope } from '../count-rounds.util';

export class CountRoundDto {
  /** Missing on a new round. */
  @IsOptional()
  @IsMongoId()
  id?: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1, { message: 'กรุณาตั้งชื่อรอบ' })
  @MaxLength(60)
  name!: string;

  @IsInt()
  @Min(1, { message: 'ต้องนับทุก 1 วันขึ้นไป' })
  @Max(90, { message: 'ต้องนับอย่างน้อยทุก 90 วัน' })
  everyDays!: number;

  @IsIn(COUNT_ROUND_SCOPES)
  scope!: CountRoundScope;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  topCount?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsMongoId({ each: true })
  categoryIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsMongoId({ each: true })
  zoneIds?: string[];
}

/** All rounds are saved at once; an empty list turns the reminders off. */
export class SaveCountRoundsDto {
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => CountRoundDto)
  rounds!: CountRoundDto[];
}
