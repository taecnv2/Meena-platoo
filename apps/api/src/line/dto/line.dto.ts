import { Transform } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  LINE_AUDIENCES,
  type LineAudience,
} from '../schemas/line-recipient.schema';
import {
  LINE_SEND_TIMES,
  LINE_TOPICS,
  type LineSendTime,
  type LineTopic,
} from '../schemas/line-settings.schema';

export class UpdateLineSettingsDto {
  @IsBoolean()
  isEnabled!: boolean;

  @IsIn(LINE_SEND_TIMES)
  sendTime!: LineSendTime;

  @IsArray()
  @ArrayUnique()
  @IsIn(LINE_TOPICS, { each: true })
  topics!: LineTopic[];
}

export class CreateLineRecipientDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1, { message: 'กรุณาตั้งชื่อผู้รับ' })
  @MaxLength(60)
  name!: string;

  @IsIn(LINE_AUDIENCES)
  audience!: LineAudience;
}
