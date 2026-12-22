import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { IngredientsModule } from '../ingredients/ingredients.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { StockMovementsModule } from '../stock-movements/stock-movements.module';
import { UnitsModule } from '../units/units.module';
import { ZonesModule } from '../zones/zones.module';
import {
  PurchaseOrder,
  PurchaseOrderSchema,
} from '../purchasing/schemas/purchase-order.schema';
import {
  Requisition,
  RequisitionSchema,
} from '../requisitions/schemas/requisition.schema';
import {
  StockCount,
  StockCountSchema,
} from '../stock-counts/schemas/stock-count.schema';
import { Transfer, TransferSchema } from '../transfers/schemas/transfer.schema';
import { Unit, UnitSchema } from '../units/schemas/unit.schema';
import { Waste, WasteSchema } from '../waste/schemas/waste.schema';
import {
  StockMovement,
  StockMovementSchema,
} from '../stock-movements/schemas/stock-movement.schema';
import { StockOverviewService } from './stock-overview.service';
import { BaseUnitChangeService } from './base-unit-change.service';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';
import { ZoneStock, ZoneStockSchema } from './schemas/zone-stock.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ZoneStock.name, schema: ZoneStockSchema },
      // Read-only here: BaseUnitChangeService checks for open documents before converting.
      { name: Unit.name, schema: UnitSchema },
      { name: Requisition.name, schema: RequisitionSchema },
      { name: PurchaseOrder.name, schema: PurchaseOrderSchema },
      { name: StockCount.name, schema: StockCountSchema },
      { name: Transfer.name, schema: TransferSchema },
      { name: StockMovement.name, schema: StockMovementSchema },
      { name: Waste.name, schema: WasteSchema },
    ]),
    IngredientsModule,
    StockMovementsModule,
    UnitsModule,
    ZonesModule,
    AuditLogsModule,
    NotificationsModule,
  ],
  controllers: [InventoryController],
  providers: [InventoryService, BaseUnitChangeService, StockOverviewService],
  exports: [InventoryService],
})
export class InventoryModule {}
