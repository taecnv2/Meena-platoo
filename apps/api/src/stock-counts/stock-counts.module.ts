import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { IngredientsModule } from '../ingredients/ingredients.module';
import { InventoryModule } from '../inventory/inventory.module';
import { ZonesModule } from '../zones/zones.module';
import {
  StockMovement,
  StockMovementSchema,
} from '../stock-movements/schemas/stock-movement.schema';
import { StockSettingsModule } from '../stock-settings/stock-settings.module';
import { CountRoundsService } from './count-rounds.service';
import { StockCount, StockCountSchema } from './schemas/stock-count.schema';
import { StockCountsController } from './stock-counts.controller';
import { StockCountsService } from './stock-counts.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: StockCount.name, schema: StockCountSchema },
      { name: StockMovement.name, schema: StockMovementSchema },
    ]),
    IngredientsModule,
    InventoryModule,
    ZonesModule,
    AuditLogsModule,
    NotificationsModule,
    StockSettingsModule,
  ],
  controllers: [StockCountsController],
  providers: [StockCountsService, CountRoundsService],
  exports: [StockCountsService, CountRoundsService],
})
export class StockCountsModule {}
