import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { DailyJobsModule } from '../daily-jobs/daily-jobs.module';
import { IngredientsModule } from '../ingredients/ingredients.module';
import { InventoryModule } from '../inventory/inventory.module';
import { ProcurementModule } from '../procurement/procurement.module';
import {
  PurchaseOrder,
  PurchaseOrderSchema,
} from '../purchasing/schemas/purchase-order.schema';
import { ReportsModule } from '../reports/reports.module';
import {
  Requisition,
  RequisitionSchema,
} from '../requisitions/schemas/requisition.schema';
import { SalesDay, SalesDaySchema } from '../sales/schemas/sales-day.schema';
import {
  StockCount,
  StockCountSchema,
} from '../stock-counts/schemas/stock-count.schema';
import { UnitsModule } from '../units/units.module';
import { Waste, WasteSchema } from '../waste/schemas/waste.schema';
import { LineClientService } from './line-client.service';
import { LineSummaryService } from './line-summary.service';
import { LineController } from './line.controller';
import { LineService } from './line.service';
import {
  LineRecipient,
  LineRecipientSchema,
} from './schemas/line-recipient.schema';
import {
  LineSettings,
  LineSettingsSchema,
} from './schemas/line-settings.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: LineSettings.name, schema: LineSettingsSchema },
      { name: LineRecipient.name, schema: LineRecipientSchema },
      // Read-only here: figures for the summary.
      { name: SalesDay.name, schema: SalesDaySchema },
      { name: Requisition.name, schema: RequisitionSchema },
      { name: PurchaseOrder.name, schema: PurchaseOrderSchema },
      { name: Waste.name, schema: WasteSchema },
      { name: StockCount.name, schema: StockCountSchema },
    ]),
    ProcurementModule,
    InventoryModule,
    ReportsModule,
    IngredientsModule,
    UnitsModule,
    DailyJobsModule,
    AuditLogsModule,
  ],
  controllers: [LineController],
  providers: [LineService, LineClientService, LineSummaryService],
})
export class LineModule {}
