import { IsOptional, IsString, MaxLength } from 'class-validator';
import { IsCalendarDate } from '../../common/decorators/is-calendar-date.decorator';

export class ReschedulePurchaseOrderDto {
  /** 'YYYY-MM-DD' */
  @IsCalendarDate()
  expectedOn!: string;

  @IsOptional()
  @IsString()
  @MaxLength(300, { message: 'เหตุผลต้องไม่เกิน 300 ตัวอักษร' })
  reason?: string;
}
