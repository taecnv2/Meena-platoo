import { applyDecorators } from '@nestjs/common';
import { IsISO8601, Matches } from 'class-validator';

const MESSAGE = 'วันที่ไม่ถูกต้อง';

/** A real calendar date written 'YYYY-MM-DD'. */
export const IsCalendarDate = () =>
  applyDecorators(
    Matches(/^\d{4}-\d{2}-\d{2}$/, { message: MESSAGE }),
    IsISO8601({ strict: true }, { message: MESSAGE }),
  );
