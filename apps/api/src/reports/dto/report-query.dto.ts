import { Transform } from 'class-transformer';
import { IsIn, IsMongoId, IsOptional, IsString } from 'class-validator';
import type { ExportFormat } from '../../export/export.service';
import { IsCalendarDate } from '../../common/decorators/is-calendar-date.decorator';
import {
  COMPARISON_PERIOD_TYPES,
  type ComparisonPeriodType,
} from '../report-period.util';

/** An empty filter (`?zoneId=`) means no filter. */
const Optional =
  () =>
  (target: object, key: string): void => {
    IsOptional()(target, key);
    Transform(({ value }: { value: unknown }) =>
      value === '' ? undefined : value,
    )(target, key);
  };

/** The filters of every report; each one uses those that apply to it. */
export class ReportQueryDto {
  @Optional()
  @IsCalendarDate()
  dateFrom?: string;

  @Optional()
  @IsCalendarDate()
  dateTo?: string;

  @Optional()
  @IsMongoId({ message: 'โซนไม่ถูกต้อง' })
  zoneId?: string;

  @Optional()
  @IsMongoId({ message: 'Supplier ไม่ถูกต้อง' })
  supplierId?: string;

  @Optional()
  @IsMongoId({ message: 'หมวดหมู่ไม่ถูกต้อง' })
  categoryId?: string;

  /** Consignment owner's name. */
  @Optional()
  @IsString()
  owner?: string;

  @Optional()
  @IsIn(COMPARISON_PERIOD_TYPES, { message: 'periodType ไม่ถูกต้อง' })
  periodType?: ComparisonPeriodType;

  /** Of an exported file. */
  @Optional()
  @IsIn(['csv', 'pdf'], { message: 'รูปแบบไฟล์ไม่ถูกต้อง' })
  format: ExportFormat = 'csv';
}
