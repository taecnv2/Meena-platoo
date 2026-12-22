import { Type } from 'class-transformer';
import {
  IsMongoId,
  IsNumber,
  IsPositive,
  IsString,
  MinLength,
} from 'class-validator';
import { IsCalendarDate } from '../../common/decorators/is-calendar-date.decorator';

/** Dates part of the stock that has no expiry date yet. */
export class DateStockDto {
  @IsMongoId()
  ingredientId!: string;

  @IsMongoId()
  zoneId!: string;

  /** In the ingredient's base unit. */
  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  quantity!: number;

  @IsCalendarDate()
  expiresOn!: string;
}

export class SetLotExpiryDto {
  @IsCalendarDate()
  expiresOn!: string;

  @IsString()
  @MinLength(1, { message: 'กรุณาใส่เหตุผลที่แก้วันหมดอายุ' })
  reason!: string;
}
