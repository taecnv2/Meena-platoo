import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { IngredientsModule } from '../ingredients/ingredients.module';
import { InventoryModule } from '../inventory/inventory.module';
import { NotificationsModule } from '../notifications/notifications.module';
import {
  ZoneStock,
  ZoneStockSchema,
} from '../inventory/schemas/zone-stock.schema';
import {
  StockMovement,
  StockMovementSchema,
} from '../stock-movements/schemas/stock-movement.schema';
import { WastePhoto, WastePhotoSchema } from './schemas/waste-photo.schema';
import { Waste, WasteSchema } from './schemas/waste.schema';
import { WasteController } from './waste.controller';
import { WastePhotosService } from './waste-photos.service';
import { WasteReviewService } from './waste-review.service';
import { WasteService } from './waste.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Waste.name, schema: WasteSchema },
      { name: WastePhoto.name, schema: WastePhotoSchema },
      { name: ZoneStock.name, schema: ZoneStockSchema },
      { name: StockMovement.name, schema: StockMovementSchema },
    ]),
    IngredientsModule,
    InventoryModule,
    AuditLogsModule,
    NotificationsModule,
  ],
  controllers: [WasteController],
  providers: [WasteService, WasteReviewService, WastePhotosService],
  exports: [WasteService],
})
export class WasteModule {}
