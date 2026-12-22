import { ArrayMaxSize, ArrayMinSize, IsArray, Matches } from 'class-validator';

export class MarkAnnouncementsReadDto {
  @IsArray({ message: 'รายการประกาศไม่ถูกต้อง' })
  @ArrayMinSize(1, { message: 'กรุณาระบุประกาศอย่างน้อย 1 เรื่อง' })
  @ArrayMaxSize(50, { message: 'รับทราบได้ครั้งละไม่เกิน 50 เรื่อง' })
  @Matches(/^\d{4}-\d{2}-\d{2}-[a-z0-9-]{1,60}$/, {
    each: true,
    message: 'รหัสประกาศไม่ถูกต้อง',
  })
  ids!: string[];
}
