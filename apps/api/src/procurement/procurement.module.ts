import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { DailyJobsModule } from '../daily-jobs/daily-jobs.module';
import { IngredientsModule } from '../ingredients/ingredients.module';
import { InventoryModule } from '../inventory/inventory.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PurchasingModule } from '../purchasing/purchasing.module';
import {
  PurchaseOrder,
  PurchaseOrderSchema,
} from '../purchasing/schemas/purchase-order.schema';
import {
  StockMovement,
  StockMovementSchema,
} from '../stock-movements/schemas/stock-movement.schema';
import { StockCountsModule } from '../stock-counts/stock-counts.module';
import { StockSettingsModule } from '../stock-settings/stock-settings.module';
import { SupplierBillsModule } from '../supplier-bills/supplier-bills.module';
import { SuppliersModule } from '../suppliers/suppliers.module';
import { UnitsModule } from '../units/units.module';
import { DailyDigestService } from './daily-digest.service';
import { ProcurementController } from './procurement.controller';
import { ProcurementService } from './procurement.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: StockMovement.name, schema: StockMovementSchema },
      { name: PurchaseOrder.name, schema: PurchaseOrderSchema },
    ]),
    DailyJobsModule,
    IngredientsModule,
    InventoryModule,
    PurchasingModule,
    SuppliersModule,
    SupplierBillsModule,
    UnitsModule,
    StockSettingsModule,
    StockCountsModule,
    AuditLogsModule,
    NotificationsModule,
  ],
  controllers: [ProcurementController],
  providers: [ProcurementService, DailyDigestService],
  exports: [ProcurementService],
})
export class ProcurementModule {}
