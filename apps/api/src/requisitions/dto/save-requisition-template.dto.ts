import { IsString, MaxLength, MinLength } from 'class-validator';
import { CreateRequisitionDto } from './create-requisition.dto';

export class SaveRequisitionTemplateDto extends CreateRequisitionDto {
  @IsString()
  @MinLength(1, { message: 'กรุณาตั้งชื่อชุดเบิก' })
  @MaxLength(60, { message: 'ชื่อชุดเบิกยาวเกินไป' })
  name!: string;
}
