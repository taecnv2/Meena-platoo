import {
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
} from 'class-validator';

export class CreateSupplierDto {
  @IsString()
  @MinLength(1)
  code!: string;

  @IsString()
  @MinLength(1)
  name!: string;

  @IsOptional()
  @IsString()
  contactName?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  address?: string;

  /** null = paid on delivery. */
  @IsOptional()
  @IsInt({ message: 'จำนวนวันเครดิตต้องเป็นจำนวนเต็ม' })
  @Min(0, { message: 'จำนวนวันเครดิตต้องไม่ติดลบ' })
  @Max(365, { message: 'จำนวนวันเครดิตต้องไม่เกิน 365 วัน' })
  creditDays?: number | null;

  @IsOptional()
  @IsIn(['ACTIVE', 'INACTIVE'])
  status?: 'ACTIVE' | 'INACTIVE';
}
