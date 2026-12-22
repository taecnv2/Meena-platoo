import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { IsCalendarDate } from '../../common/decorators/is-calendar-date.decorator';

export class ReceivePurchaseOrderItemDto {
  @IsMongoId()
  ingredientId!: string;

  /** Omit to receive the full remaining (orderedQuantity - receivedQuantity) for this line. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  quantity?: number;

  /** Price actually billed per ordered unit. Defaults to the price on the order. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  unitCost?: number;

  /** 'YYYY-MM-DD', for ingredients that track expiry. Defaults to today + the shelf life. */
  @IsOptional()
  @IsCalendarDate()
  expiresOn?: string;
}

export class ReceivePurchaseOrderDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique((item: ReceivePurchaseOrderItemDto) => item.ingredientId)
  @ValidateNested({ each: true })
  @Type(() => ReceivePurchaseOrderItemDto)
  items!: ReceivePurchaseOrderItemDto[];

  /** Zone to receive into. Defaults to the PO's delivery zone (WAREHOUSE). */
  @IsOptional()
  @IsMongoId()
  zoneId?: string;

  /** Supplier's invoice / delivery-note number, carried onto the movements for the billing statement. */
  @IsOptional()
  @IsString()
  invoiceNo?: string;

  /** true = the rest will not be delivered: close the order after this receipt. */
  @IsOptional()
  @IsBoolean()
  closeShortage?: boolean;
}
