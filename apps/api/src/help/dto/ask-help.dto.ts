import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class HelpHistoryItemDto {
  @IsIn(['user', 'assistant'])
  role!: 'user' | 'assistant';

  @IsString()
  @MaxLength(4000)
  content!: string;
}

export class AskHelpDto {
  @IsOptional()
  @IsString()
  @MaxLength(500, { message: 'คำถามยาวเกินไป (ไม่เกิน 500 ตัวอักษร)' })
  question?: string;

  /** Set when the user taps a suggestion chip: answer that article directly. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  articleId?: string;

  /** Earlier turns of this chat, oldest first (used only by the AI answerer). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => HelpHistoryItemDto)
  history?: HelpHistoryItemDto[];
}
