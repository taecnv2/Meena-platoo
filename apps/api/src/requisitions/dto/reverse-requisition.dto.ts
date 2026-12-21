import { IsString, MaxLength, MinLength } from 'class-validator';

export class ReverseRequisitionDto {
  @IsString()
  @MinLength(1, { message: 'กรุณาระบุเหตุผลที่ยกเลิก' })
  @MaxLength(200)
  reason!: string;
}
