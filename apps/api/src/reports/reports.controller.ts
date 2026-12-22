import {
  BadRequestException,
  Controller,
  Get,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PERMISSION_CODES } from '../common/constants/permissions';
import { CostBreakdownService } from './cost-breakdown.service';
import { MenuProfitService } from './menu-profit.service';
import { OperationalReportsService } from './operational-reports.service';
import { UsageVarianceService } from './usage-variance.service';
import { ZoneScope } from '../common/decorators/zone-scope.decorator';
import type { RequestUser } from '../common/types/authenticated-request';
import { ExportService, type ExportFormat } from '../export/export.service';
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
import {
  COMPARISON_PERIOD_TYPES,
  type ComparisonPeriodType,
} from './report-period.util';
import { ZoneReportService } from './services/zone-report.service';
import { RequisitionReportService } from './services/requisition-report.service';
import { InventoryReportService } from './services/inventory-report.service';
import { PurchaseReportService } from './services/purchase-report.service';
import { WasteReportService } from './services/waste-report.service';
import { CostReportService } from './services/cost-report.service';
import { ComparisonReportService } from './services/comparison-report.service';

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
  getMenuProfit(
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    return this.menuProfitService.getReport(dateFrom, dateTo);
  }

  /** What the recipes say was used against what the stock counts say really went. */
  @RequirePermission(PERMISSION_CODES.REPORTS_READ)
  @ZoneScope({ source: 'query', field: 'zoneId', optional: true })
  @Get('usage-variance')
  getUsageVariance(
    @CurrentUser() user: RequestUser,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('zoneId') zoneId?: string,
  ) {
    return this.usageVarianceService.getReport({
      dateFrom,
      dateTo,
      zoneIds: zoneId ? [zoneId] : user.isSuperScope ? undefined : user.zoneIds,
    });
  }

  /** Spreadsheet-style daily ledger: opening / in / out / closing per ingredient per day. */
  @RequirePermission(PERMISSION_CODES.REPORTS_READ)
  @Get('ledger')
  getLedger(
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('zoneId') zoneId?: string,
    @Query('categoryId') categoryId?: string,
  ) {
    return this.operationalReportsService.getLedger({
      dateFrom,
      dateTo,
      zoneId: zoneId || undefined,
      categoryId: categoryId || undefined,
    });
  }

  /** Supplier billing statement (ใบวางบิล): every delivery received from one supplier in a period. */
  @RequirePermission(PERMISSION_CODES.REPORTS_READ)
  @Get('supplier-statement')
  getSupplierStatement(
    @Query('supplierId') supplierId?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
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
  getConsignmentReport(
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('owner') owner?: string,
  ) {
    return this.operationalReportsService.getConsignmentReport({
      dateFrom,
      dateTo,
      owner,
    });
  }

  @RequirePermission(PERMISSION_CODES.REPORTS_READ)
  @Get('inventory')
  getInventoryReport(
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('zoneId') zoneId?: string,
  ) {
    return this.inventoryReport.getReport(dateFrom, dateTo, zoneId);
  }

  @RequirePermission(PERMISSION_CODES.REPORTS_EXPORT)
  @Get('inventory/export')
  async exportInventoryReport(
    @Query('format') format: ExportFormat,
    @CurrentUser() user: RequestUser,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('zoneId') zoneId?: string,
  ): Promise<StreamableFile> {
    const rows = await this.inventoryReport.getReport(dateFrom, dateTo, zoneId);
    const buffer = await this.exportService.toFile(
      format,
      rows,
      INVENTORY_REPORT_EXPORT_COLUMNS,
      {
        title: 'รายงานสต๊อก',
        generatedAt: new Date(),
        generatedBy: user.username,
      },
    );
    return this.exportService.streamableFile(
      buffer,
      'report-inventory',
      format,
    );
  }

  @RequirePermission(PERMISSION_CODES.REPORTS_READ)
  @Get('purchase')
  getPurchaseReport(
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('supplierId') supplierId?: string,
  ) {
    return this.purchaseReport.getReport(dateFrom, dateTo, supplierId);
  }

  @RequirePermission(PERMISSION_CODES.REPORTS_EXPORT)
  @Get('purchase/export')
  async exportPurchaseReport(
    @Query('format') format: ExportFormat,
    @CurrentUser() user: RequestUser,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('supplierId') supplierId?: string,
  ): Promise<StreamableFile> {
    const report = await this.purchaseReport.getReport(
      dateFrom,
      dateTo,
      supplierId,
    );
    const buffer = await this.exportService.toFile(
      format,
      report.byIngredient,
      PURCHASE_REPORT_EXPORT_COLUMNS,
      {
        title: 'รายงานการจัดซื้อ (แยกตามวัตถุดิบ)',
        generatedAt: new Date(),
        generatedBy: user.username,
        filters: {
          จำนวนใบสั่งซื้อ: String(report.totals.numberOfOrders),
          มูลค่าสั่งซื้อรวม: formatExportCurrency(
            report.totals.totalOrderedValue,
          ),
          มูลค่ารับสินค้ารวม: formatExportCurrency(
            report.totals.totalReceivedValue,
          ),
        },
      },
    );
    return this.exportService.streamableFile(buffer, 'report-purchase', format);
  }

  @RequirePermission(PERMISSION_CODES.REPORTS_READ)
  @Get('waste')
  getWasteReport(
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('zoneId') zoneId?: string,
  ) {
    return this.wasteReport.getReport(dateFrom, dateTo, zoneId);
  }

  @RequirePermission(PERMISSION_CODES.REPORTS_EXPORT)
  @Get('waste/export')
  async exportWasteReport(
    @Query('format') format: ExportFormat,
    @CurrentUser() user: RequestUser,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('zoneId') zoneId?: string,
  ): Promise<StreamableFile> {
    const report = await this.wasteReport.getReport(dateFrom, dateTo, zoneId);
    const buffer = await this.exportService.toFile(
      format,
      report.byIngredient,
      WASTE_REPORT_EXPORT_COLUMNS,
      {
        title: 'รายงานของเสีย (แยกตามวัตถุดิบ)',
        generatedAt: new Date(),
        generatedBy: user.username,
        filters: {
          จำนวนรายการ: String(report.totals.numberOfRecords),
          มูลค่ารวม: formatExportCurrency(report.totals.totalValue),
          รออนุมัติ: String(report.totals.pendingCount),
        },
      },
    );
    return this.exportService.streamableFile(buffer, 'report-waste', format);
  }

  /** Where the money went: used, staff meals, waste, shortages -- against the period before. */
  @RequirePermission(PERMISSION_CODES.REPORTS_READ)
  @Get('cost-breakdown')
  getCostBreakdown(
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('zoneId') zoneId?: string,
  ) {
    return this.costBreakdownService.getBreakdown({ dateFrom, dateTo, zoneId });
  }

  @RequirePermission(PERMISSION_CODES.REPORTS_READ)
  @Get('cost')
  getCostReport(
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('zoneId') zoneId?: string,
  ) {
    return this.costReport.getReport(dateFrom, dateTo, zoneId);
  }

  @RequirePermission(PERMISSION_CODES.REPORTS_EXPORT)
  @Get('cost/export')
  async exportCostReport(
    @Query('format') format: ExportFormat,
    @CurrentUser() user: RequestUser,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('zoneId') zoneId?: string,
  ): Promise<StreamableFile> {
    const report = await this.costReport.getReport(dateFrom, dateTo, zoneId);
    const buffer = await this.exportService.toFile(
      format,
      report.byIngredient,
      COST_REPORT_EXPORT_COLUMNS,
      {
        title: 'รายงานต้นทุน (แยกตามวัตถุดิบ)',
        generatedAt: new Date(),
        generatedBy: user.username,
        filters: { ต้นทุนรวม: formatExportCurrency(report.totalCost) },
      },
    );
    return this.exportService.streamableFile(buffer, 'report-cost', format);
  }

  @RequirePermission(PERMISSION_CODES.REPORTS_READ)
  @Get('zone')
  getZoneReport(
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('zoneId') zoneId?: string,
  ) {
    return this.zoneReport.getReport(dateFrom, dateTo, zoneId);
  }

  @RequirePermission(PERMISSION_CODES.REPORTS_EXPORT)
  @Get('zone/export')
  async exportZoneReport(
    @Query('format') format: ExportFormat,
    @CurrentUser() user: RequestUser,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('zoneId') zoneId?: string,
  ): Promise<StreamableFile> {
    const rows = await this.zoneReport.getReport(dateFrom, dateTo, zoneId);
    const buffer = await this.exportService.toFile(
      format,
      rows,
      ZONE_REPORT_EXPORT_COLUMNS,
      {
        title: 'รายงานตามโซน',
        generatedAt: new Date(),
        generatedBy: user.username,
      },
    );
    return this.exportService.streamableFile(buffer, 'report-zone', format);
  }

  @RequirePermission(PERMISSION_CODES.REPORTS_READ)
  @Get('requisition')
  getRequisitionReport(
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('zoneId') zoneId?: string,
  ) {
    return this.requisitionReport.getReport(dateFrom, dateTo, zoneId);
  }

  @RequirePermission(PERMISSION_CODES.REPORTS_EXPORT)
  @Get('requisition/export')
  async exportRequisitionReport(
    @Query('format') format: ExportFormat,
    @CurrentUser() user: RequestUser,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('zoneId') zoneId?: string,
  ): Promise<StreamableFile> {
    const report = await this.requisitionReport.getReport(
      dateFrom,
      dateTo,
      zoneId,
    );
    const buffer = await this.exportService.toFile(
      format,
      report.topRequestedIngredients,
      REQUISITION_REPORT_EXPORT_COLUMNS,
      {
        title: 'รายงานใบเบิกสินค้า (10 วัตถุดิบยอดนิยม)',
        generatedAt: new Date(),
        generatedBy: user.username,
        filters: {
          จำนวนใบเบิก: String(report.numberOfRequests),
          มูลค่ารวม: formatExportCurrency(report.totalRequestedValue),
        },
      },
    );
    return this.exportService.streamableFile(
      buffer,
      'report-requisition',
      format,
    );
  }

  @RequirePermission(PERMISSION_CODES.REPORTS_READ)
  @Get('comparison')
  getComparisonReport(
    @Query('periodType') periodType: string = 'THIS_MONTH_VS_LAST_MONTH',
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    if (!(COMPARISON_PERIOD_TYPES as readonly string[]).includes(periodType)) {
      throw new BadRequestException('periodType ไม่ถูกต้อง');
    }
    return this.comparisonReport.getReport(
      periodType as ComparisonPeriodType,
      dateFrom,
      dateTo,
    );
  }

  @RequirePermission(PERMISSION_CODES.REPORTS_EXPORT)
  @Get('comparison/export')
  async exportComparisonReport(
    @Query('format') format: ExportFormat,
    @CurrentUser() user: RequestUser,
    @Query('periodType') periodType: string = 'THIS_MONTH_VS_LAST_MONTH',
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ): Promise<StreamableFile> {
    if (!(COMPARISON_PERIOD_TYPES as readonly string[]).includes(periodType)) {
      throw new BadRequestException('periodType ไม่ถูกต้อง');
    }
    const report = await this.comparisonReport.getReport(
      periodType as ComparisonPeriodType,
      dateFrom,
      dateTo,
    );
    const buffer = await this.exportService.toFile(
      format,
      report.metrics,
      COMPARISON_REPORT_EXPORT_COLUMNS,
      {
        title: 'รายงานเปรียบเทียบ',
        generatedAt: new Date(),
        generatedBy: user.username,
      },
    );
    return this.exportService.streamableFile(
      buffer,
      'report-comparison',
      format,
    );
  }
}
