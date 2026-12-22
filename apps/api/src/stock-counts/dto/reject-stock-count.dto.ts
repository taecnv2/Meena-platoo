import { IsBoolean, IsOptional, IsString, MinLength } from 'class-validator';

export class RejectStockCountDto {
  @IsString()
  @MinLength(1, { message: 'กรุณาระบุเหตุผล' })
  reason!: string;

  /** true = send it back to be counted again instead of dropping it. */
  @IsOptional()
  @IsBoolean()
  recount?: boolean;
}
