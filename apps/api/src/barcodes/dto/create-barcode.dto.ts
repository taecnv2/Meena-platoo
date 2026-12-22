import { Transform } from 'class-transformer';
import { IsMongoId, IsString, Matches } from 'class-validator';
import { normalizeBarcode } from '../barcode.util';

export class CreateBarcodeDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeBarcode(value) : value,
  )
  @IsString()
  @Matches(/^[\x21-\x7E]{3,64}$/, { message: 'บาร์โค้ดไม่ถูกต้อง' })
  code!: string;

  @IsMongoId()
  ingredientId!: string;

  /** What the barcode is printed on: the bottle's unit or the case's. */
  @IsMongoId()
  unitId!: string;
}
