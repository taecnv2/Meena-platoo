import { Controller, Get, Query, StreamableFile } from '@nestjs/common';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PERMISSION_CODES } from '../common/constants/permissions';
import { CostBreakdownService } from './cost-breakdown.service';
import { MenuProfitService } from './menu-profit.service';
import { OperationalReportsService } from './operational-reports.service';
import { UsageVarianceService } from './usage-variance.service';
import { ZoneScope } from '../common/decorators/zone-scope.decorator';
import type { RequestUser } from '../common/types/authenticated-request';
import { ExportService } from '../export/export.service';
import { formatExportCurrency } from '../export/format.util';
import {
  COMPARISON_REPORT_EXPORT_COLUMNS,
  COST_REPORT_EXPORT_COLUMNS,
  INVENTORY_REPORT_EXPORT_COLUMNS,
  PURCHASE_REPORT_EXPORT_COLUMNS,
  REQUISITION_REPORT_EXPORT_COLUMNS,
  WASTE_REPORT_EXPORT_COLUMNS,
  ZONE_REPORT_EXPORT_COLUMNS,
} from './report-export.columns';
import { ReportQueryDto } from './dto/report-query.dto';
import { ZoneReportService } from './services/zone-report.service';
import { RequisitionReportService } from './services/requisition-report.service';
import { InventoryReportService } from './services/inventory-report.service';
import { PurchaseReportService } from './services/purchase-report.service';
import { WasteReportService } from './services/waste-report.service';
import { CostReportService } from './services/cost-report.service';
import { ComparisonReportService } from './services/comparison-report.service';

import type { ExportColumn } from '../export/export-column.interface';
import { resolveZoneIds } from '../common/utils/zone-access.util';

/** Lets a request leave the zone out, but refuses one the user does not have. */
const ZoneFilter = () =>
  ZoneScope({ source: 'query', field: 'zoneId', optional: true });

@Controller('reports')
export class ReportsController {
  constructor(
    private readonly zoneReport: ZoneReportService,
    private readonly requisitionReport: RequisitionReportService,
    private readonly inventoryReport: InventoryReportService,
    private readonly purchaseReport: PurchaseReportService,
    private readonly wasteReport: WasteReportService,
    private readonly costReport: CostReportService,
    private readonly comparisonReport: ComparisonReportService,
    private readonly operationalReportsService: OperationalReportsService,
    private readonly exportService: ExportService,
    private readonly menuProfitService: MenuProfitService,
    private readonly usageVarianceService: UsageVarianceService,
    private readonly costBreakdownService: CostBreakdownService,
  ) {}

  /** Cost, margin and profit per dish from its recipe and the recorded sales. */
  @RequirePermission(PERMISSION_CODES.REPORTS_READ)
  @Get('menu-profit')
  getMenuProfit(@Query() query: ReportQueryDto) {
    return this.menuProfitService.getReport(query.dateFrom, query.dateTo);
  }

  /** What the recipes say was used against what the stock counts say really went. */
  @RequirePermission(PERMISSION_CODES.REPORTS_READ)
  @ZoneFilter()
  @Get('usage-variance')
  getUsageVariance(
    @Query() { dateFrom, dateTo, zoneId }: ReportQueryDto,
    @CurrentUser() user: RequestUser,
  ) {
    const zoneIds = resolveZoneIds(user, zoneId);
    return this.usageVarianceService.getReport({ dateFrom, dateTo, zoneIds });
  }

  /** Spreadsheet-style daily ledger: opening / in / out / closing per ingredient per day. */
  @RequirePermission(PERMISSION_CODES.REPORTS_READ)
  @ZoneFilter()
  @Get('ledger')
  getLedger(
    @Query() { dateFrom, dateTo, zoneId, categoryId }: ReportQueryDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.operationalReportsService.getLedger({
      dateFrom,
      dateTo,
      zoneId,
      zoneIds: resolveZoneIds(user, zoneId),
      categoryId,
    });
  }

  /** Supplier billing statement (ใบวางบิล): every delivery received from one supplier in a period. */
  @RequirePermission(PERMISSION_CODES.REPORTS_READ)
  @Get('supplier-statement')
  getSupplierStatement(
    @Query() { supplierId, dateFrom, dateTo }: ReportQueryDto,
  ) {
    return this.operationalReportsService.getSupplierStatement({
      supplierId,
      dateFrom,
      dateTo,
    });
  }

  /** Consignment stock (ฝากขาย) received / sold / remaining per owner. */
  @RequirePermission(PERMISSION_CODES.REPORTS_READ)
  @Get('consignment')
  getConsignmentReport(@Query() { dateFrom, dateTo, owner }: ReportQueryDto) {
    return this.operationalReportsService.getConsignmentReport({
      dateFrom,
      dateTo,
      owner,
    });
  }

  /** Where the money went: used, staff meals, waste, shortages -- against the period before. */
  @RequirePermission(PERMISSION_CODES.REPORTS_READ)
  @ZoneFilter()
  @Get('cost-breakdown')
  getCostBreakdown(
    @Query() { dateFrom, dateTo, zoneId }: ReportQueryDto,
    @CurrentUser() user: RequestUser,
  ) {
    const zoneIds = resolveZoneIds(user, zoneId);
    return this.costBreakdownService.getBreakdown({
      dateFrom,
      dateTo,
      zoneIds,
    });
  }

  @RequirePermission(PERMISSION_CODES.REPORTS_READ)
  @ZoneFilter()
  @Get('inventory')
  getInventoryReport(
    @Query() query: ReportQueryDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.inventoryReport.getReport(
      query.dateFrom,
      query.dateTo,
      resolveZoneIds(user, query.zoneId),
    );
  }

  @RequirePermission(PERMISSION_CODES.REPORTS_EXPORT)
  @ZoneFilter()
  @Get('inventory/export')
  async exportInventoryReport(
    @Query() query: ReportQueryDto,
    @CurrentUser() user: RequestUser,
  ): Promise<StreamableFile> {
    const report = await this.inventoryReport.getReport(
      query.dateFrom,
      query.dateTo,
      resolveZoneIds(user, query.zoneId),
    );
    return this.toFile(query, user, {
      slug: 'inventory',
      title: 'รายงานสต๊อก',
      rows: report,
      columns: INVENTORY_REPORT_EXPORT_COLUMNS,
    });
  }

  @RequirePermission(PERMISSION_CODES.REPORTS_READ)
  @Get('purchase')
  getPurchaseReport(@Query() query: ReportQueryDto) {
    return this.purchaseReport.getReport(
      query.dateFrom,
      query.dateTo,
      query.supplierId,
    );
  }

  @RequirePermission(PERMISSION_CODES.REPORTS_EXPORT)
  @Get('purchase/export')
  async exportPurchaseReport(
    @Query() query: ReportQueryDto,
    @CurrentUser() user: RequestUser,
  ): Promise<StreamableFile> {
    const report = await this.purchaseReport.getReport(
      query.dateFrom,
      query.dateTo,
      query.supplierId,
    );
    return this.toFile(query, user, {
      slug: 'purchase',
      title: 'รายงานการจัดซื้อ (แยกตามวัตถุดิบ)',
      rows: report.byIngredient,
      columns: PURCHASE_REPORT_EXPORT_COLUMNS,
      filters: {
        จำนวนใบสั่งซื้อ: String(report.totals.numberOfOrders),
        มูลค่าสั่งซื้อรวม: formatExportCurrency(
          report.totals.totalOrderedValue,
        ),
        มูลค่ารับสินค้ารวม: formatExportCurrency(
          report.totals.totalReceivedValue,
        ),
      },
    });
  }

  @RequirePermission(PERMISSION_CODES.REPORTS_READ)
  @ZoneFilter()
  @Get('waste')
  getWasteReport(
    @Query() query: ReportQueryDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.wasteReport.getReport(
      query.dateFrom,
      query.dateTo,
      resolveZoneIds(user, query.zoneId),
    );
  }

  @RequirePermission(PERMISSION_CODES.REPORTS_EXPORT)
  @ZoneFilter()
  @Get('waste/export')
  async exportWasteReport(
    @Query() query: ReportQueryDto,
    @CurrentUser() user: RequestUser,
  ): Promise<StreamableFile> {
    const report = await this.wasteReport.getReport(
      query.dateFrom,
      query.dateTo,
      resolveZoneIds(user, query.zoneId),
    );
    return this.toFile(query, user, {
      slug: 'waste',
      title: 'รายงานของเสีย (แยกตามวัตถุดิบ)',
      rows: report.byIngredient,
      columns: WASTE_REPORT_EXPORT_COLUMNS,
      filters: {
        จำนวนรายการ: String(report.totals.numberOfRecords),
        มูลค่ารวม: formatExportCurrency(report.totals.totalValue),
        รออนุมัติ: String(report.totals.pendingCount),
      },
    });
  }

  @RequirePermission(PERMISSION_CODES.REPORTS_READ)
  @ZoneFilter()
  @Get('cost')
  getCostReport(
    @Query() query: ReportQueryDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.costReport.getReport(
      query.dateFrom,
      query.dateTo,
      resolveZoneIds(user, query.zoneId),
    );
  }

  @RequirePermission(PERMISSION_CODES.REPORTS_EXPORT)
  @ZoneFilter()
  @Get('cost/export')
  async exportCostReport(
    @Query() query: ReportQueryDto,
    @CurrentUser() user: RequestUser,
  ): Promise<StreamableFile> {
    const report = await this.costReport.getReport(
      query.dateFrom,
      query.dateTo,
      resolveZoneIds(user, query.zoneId),
    );
    return this.toFile(query, user, {
      slug: 'cost',
      title: 'รายงานต้นทุน (แยกตามวัตถุดิบ)',
      rows: report.byIngredient,
      columns: COST_REPORT_EXPORT_COLUMNS,
      filters: { ต้นทุนรวม: formatExportCurrency(report.totalCost) },
    });
  }

  @RequirePermission(PERMISSION_CODES.REPORTS_READ)
  @ZoneFilter()
  @Get('zone')
  getZoneReport(
    @Query() query: ReportQueryDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.zoneReport.getReport(
      query.dateFrom,
      query.dateTo,
      resolveZoneIds(user, query.zoneId),
    );
  }

  @RequirePermission(PERMISSION_CODES.REPORTS_EXPORT)
  @ZoneFilter()
  @Get('zone/export')
  async exportZoneReport(
    @Query() query: ReportQueryDto,
    @CurrentUser() user: RequestUser,
  ): Promise<StreamableFile> {
    const report = await this.zoneReport.getReport(
      query.dateFrom,
      query.dateTo,
      resolveZoneIds(user, query.zoneId),
    );
    return this.toFile(query, user, {
      slug: 'zone',
      title: 'รายงานตามโซน',
      rows: report,
      columns: ZONE_REPORT_EXPORT_COLUMNS,
    });
  }

  @RequirePermission(PERMISSION_CODES.REPORTS_READ)
  @ZoneFilter()
  @Get('requisition')
  getRequisitionReport(
    @Query() query: ReportQueryDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.requisitionReport.getReport(
      query.dateFrom,
      query.dateTo,
      resolveZoneIds(user, query.zoneId),
    );
  }

  @RequirePermission(PERMISSION_CODES.REPORTS_EXPORT)
  @ZoneFilter()
  @Get('requisition/export')
  async exportRequisitionReport(
    @Query() query: ReportQueryDto,
    @CurrentUser() user: RequestUser,
  ): Promise<StreamableFile> {
    const report = await this.requisitionReport.getReport(
      query.dateFrom,
      query.dateTo,
      resolveZoneIds(user, query.zoneId),
    );
    return this.toFile(query, user, {
      slug: 'requisition',
      title: 'รายงานใบเบิกสินค้า (10 วัตถุดิบยอดนิยม)',
      rows: report.topRequestedIngredients,
      columns: REQUISITION_REPORT_EXPORT_COLUMNS,
      filters: {
        จำนวนใบเบิก: String(report.numberOfRequests),
        มูลค่ารวม: formatExportCurrency(report.totalRequestedValue),
      },
    });
  }

  @RequirePermission(PERMISSION_CODES.REPORTS_READ)
  @Get('comparison')
  getComparisonReport(@Query() query: ReportQueryDto) {
    return this.comparisonReport.getReport(
      query.periodType ?? 'THIS_MONTH_VS_LAST_MONTH',
      query.dateFrom,
      query.dateTo,
    );
  }

  @RequirePermission(PERMISSION_CODES.REPORTS_EXPORT)
  @Get('comparison/export')
  async exportComparisonReport(
    @Query() query: ReportQueryDto,
    @CurrentUser() user: RequestUser,
  ): Promise<StreamableFile> {
    const report = await this.getComparisonReport(query);
    return this.toFile(query, user, {
      slug: 'comparison',
      title: 'รายงานเปรียบเทียบ',
      rows: report.metrics,
      columns: COMPARISON_REPORT_EXPORT_COLUMNS,
    });
  }

  private async toFile<T>(
    { format }: ReportQueryDto,
    user: RequestUser,
    report: {
      slug: string;
      title: string;
      rows: T[];
      columns: Array<ExportColumn<T>>;
      filters?: Record<string, string>;
    },
  ): Promise<StreamableFile> {
    const { slug, title, rows, columns, filters } = report;
    const buffer = await this.exportService.toFile(format, rows, columns, {
      title,
      generatedAt: new Date(),
      generatedBy: user.username,
      filters,
    });
    return this.exportService.streamableFile(buffer, `report-${slug}`, format);
  }
}
