import { IsMongoId } from 'class-validator';

export class ZoneUsageQueryDto {
  @IsMongoId({ message: 'กรุณาเลือกโซน' })
  zoneId!: string;
}
