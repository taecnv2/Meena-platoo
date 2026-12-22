import { Transfer, TransferSchema } from '../transfers/schemas/transfer.schema';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  Category,
  CategorySchema,
} from '../categories/schemas/category.schema';
import {
  Ingredient,
  IngredientSchema,
} from '../ingredients/schemas/ingredient.schema';
import {
  PurchaseOrder,
  PurchaseOrderSchema,
} from '../purchasing/schemas/purchase-order.schema';
import {
  Requisition,
  RequisitionSchema,
} from '../requisitions/schemas/requisition.schema';
import {
  StockMovement,
  StockMovementSchema,
} from '../stock-movements/schemas/stock-movement.schema';
import { Supplier, SupplierSchema } from '../suppliers/schemas/supplier.schema';
import {
  ZoneStock,
  ZoneStockSchema,
} from '../inventory/schemas/zone-stock.schema';
import { User, UserSchema } from '../users/schemas/user.schema';
import { Waste, WasteSchema } from '../waste/schemas/waste.schema';
import { Zone, ZoneSchema } from '../zones/schemas/zone.schema';
import { RecipesModule } from '../recipes/recipes.module';
import { SalesDay, SalesDaySchema } from '../sales/schemas/sales-day.schema';
import {
  StockCount,
  StockCountSchema,
} from '../stock-counts/schemas/stock-count.schema';
import { CostBreakdownService } from './cost-breakdown.service';
import { MenuProfitService } from './menu-profit.service';
import { UsageVarianceService } from './usage-variance.service';
import { ReportsController } from './reports.controller';
import { OperationalReportsService } from './operational-reports.service';
import { ZoneReportService } from './services/zone-report.service';
import { RequisitionReportService } from './services/requisition-report.service';
import { InventoryReportService } from './services/inventory-report.service';
import { PurchaseReportService } from './services/purchase-report.service';
import { WasteReportService } from './services/waste-report.service';
import { CostReportService } from './services/cost-report.service';
import { ComparisonReportService } from './services/comparison-report.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ZoneStock.name, schema: ZoneStockSchema },
      { name: Ingredient.name, schema: IngredientSchema },
      { name: Zone.name, schema: ZoneSchema },
      { name: Requisition.name, schema: RequisitionSchema },
      { name: StockMovement.name, schema: StockMovementSchema },
      { name: User.name, schema: UserSchema },
      { name: Transfer.name, schema: TransferSchema },
      { name: PurchaseOrder.name, schema: PurchaseOrderSchema },
      { name: Supplier.name, schema: SupplierSchema },
      { name: Waste.name, schema: WasteSchema },
      { name: Category.name, schema: CategorySchema },
      { name: SalesDay.name, schema: SalesDaySchema },
      { name: StockCount.name, schema: StockCountSchema },
    ]),
    RecipesModule,
  ],
  controllers: [ReportsController],
  providers: [
    ZoneReportService,
    RequisitionReportService,
    InventoryReportService,
    PurchaseReportService,
    WasteReportService,
    CostReportService,
    ComparisonReportService,
    OperationalReportsService,
    MenuProfitService,
    UsageVarianceService,
    CostBreakdownService,
  ],
  exports: [MenuProfitService, UsageVarianceService],
})
export class ReportsModule {}
