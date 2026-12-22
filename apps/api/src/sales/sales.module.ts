import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { InventoryModule } from '../inventory/inventory.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { RecipesModule } from '../recipes/recipes.module';
import {
  StockCount,
  StockCountSchema,
} from '../stock-counts/schemas/stock-count.schema';
import {
  StockMovement,
  StockMovementSchema,
} from '../stock-movements/schemas/stock-movement.schema';
import { ZonesModule } from '../zones/zones.module';
import { SalesController } from './sales.controller';
import { SalesService } from './sales.service';
import { SalesDay, SalesDaySchema } from './schemas/sales-day.schema';
import { SalesItem, SalesItemSchema } from './schemas/sales-item.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: SalesDay.name, schema: SalesDaySchema },
      { name: SalesItem.name, schema: SalesItemSchema },
      // Read-only here: counts made after the sales, and what a cancelled day had taken.
      { name: StockCount.name, schema: StockCountSchema },
      { name: StockMovement.name, schema: StockMovementSchema },
    ]),
    RecipesModule,
    InventoryModule,
    ZonesModule,
    NotificationsModule,
    AuditLogsModule,
  ],
  controllers: [SalesController],
  providers: [SalesService],
  exports: [SalesService],
})
export class SalesModule {}
