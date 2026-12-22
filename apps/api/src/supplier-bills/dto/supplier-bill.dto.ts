import { OmitType } from '@nestjs/mapped-types';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { IsCalendarDate } from '../../common/decorators/is-calendar-date.decorator';
import {
  PAYMENT_METHODS,
  type PaymentMethod,
} from '../schemas/supplier-bill.schema';

const MAX_AMOUNT = 10_000_000;

export class PaymentDetailsDto {
  @IsCalendarDate()
  paidOn!: string;

  @IsIn(PAYMENT_METHODS)
  method!: PaymentMethod;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  reference?: string;
}

export class CreateSupplierBillDto {
  @IsMongoId()
  supplierId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  invoiceNo?: string;

  @IsCalendarDate()
  billedOn!: string;

  @IsCalendarDate()
  dueOn!: string;

  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'ยอดบิลไม่ถูกต้อง' })
  @Min(0.01, { message: 'ยอดบิลต้องมากกว่า 0' })
  @Max(MAX_AMOUNT)
  amount!: number;

  @IsArray()
  @ArrayMaxSize(1000)
  @IsMongoId({ each: true })
  receiptIds!: string[];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  remark?: string;

  /** The bill was already paid in full when it was recorded. Needs the right to record payments. */
  @IsOptional()
  @ValidateNested()
  @Type(() => PaymentDetailsDto)
  paid?: PaymentDetailsDto;
}

/** Receipts stay as they are: cancel the bill to choose others. */
export class UpdateSupplierBillDto extends OmitType(CreateSupplierBillDto, [
  'supplierId',
  'receiptIds',
  'paid',
] as const) {}

export class BillAmountDto {
  @IsMongoId()
  billId!: string;

  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'ยอดจ่ายไม่ถูกต้อง' })
  @Min(0.01, { message: 'ยอดจ่ายต้องมากกว่า 0' })
  @Max(MAX_AMOUNT)
  amount!: number;
}

/** One payment that covers one or more bills of the same supplier. */
export class PayBillsDto extends PaymentDetailsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => BillAmountDto)
  bills!: BillAmountDto[];
}

export class AddCreditNoteDto {
  @IsCalendarDate()
  issuedOn!: string;

  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'ยอดลดหนี้ไม่ถูกต้อง' })
  @Min(0.01, { message: 'ยอดลดหนี้ต้องมากกว่า 0' })
  @Max(MAX_AMOUNT)
  amount!: number;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  creditNoteNo?: string;

  @IsString()
  @MinLength(1, { message: 'กรุณาใส่เหตุผลที่ลดหนี้' })
  @MaxLength(300)
  reason!: string;
}

export class CancelReasonDto {
  @IsString()
  @MinLength(1, { message: 'กรุณาใส่เหตุผล' })
  @MaxLength(300)
  reason!: string;
}
