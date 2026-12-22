import { ArrayMaxSize, ArrayUnique, IsArray, Matches } from 'class-validator';

/** Which pages exist is known to the web app only; a pin never grants access to one. */
export class PinNavDto {
  @IsArray({ message: 'รายการเมนูไม่ถูกต้อง' })
  @ArrayMaxSize(8, { message: 'ปักเมนูได้ไม่เกิน 8 อัน' })
  @ArrayUnique({ message: 'ปักเมนูเดียวกันซ้ำไม่ได้' })
  @Matches(/^(?=.{2,100}$)(\/[a-z0-9-]+)+$/, {
    each: true,
    message: 'รายการเมนูไม่ถูกต้อง',
  })
  paths!: string[];
}
