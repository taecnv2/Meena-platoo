import {
  BadRequestException,
  Controller,
  DefaultValuePipe,
  Get,
  ParseIntPipe,
  Query,
} from '@nestjs/common';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import { PERMISSION_CODES } from '../common/constants/permissions';
import {
  DashboardInsights,
  DashboardService,
  DashboardSummary,
  PendingApprovals,
} from './dashboard.service';
import { INSIGHT_DAYS_DEFAULT } from './dashboard-insights.util';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @RequirePermission(PERMISSION_CODES.DASHBOARD_READ)
  @Get('owner')
  getOwnerSummary(
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ): Promise<DashboardSummary> {
    return this.dashboardService.getOwnerSummary(dateFrom, dateTo);
  }

  /** Only the counts the menu shows, so polling them stays cheap. */
  @RequirePermission(PERMISSION_CODES.DASHBOARD_READ)
  @Get('pending')
  getPending(): Promise<PendingApprovals> {
    return this.dashboardService.getPending();
  }

  /** Chart data for the dashboard (trend / zones / low stock / recent activity); `days` is clamped to 7-90. */
  @RequirePermission(PERMISSION_CODES.DASHBOARD_READ)
  @Get('insights')
  getInsights(
    @Query(
      'days',
      new DefaultValuePipe(INSIGHT_DAYS_DEFAULT),
      new ParseIntPipe({
        exceptionFactory: () =>
          new BadRequestException('จำนวนวันต้องเป็นตัวเลข'),
      }),
    )
    days: number,
  ): Promise<DashboardInsights> {
    return this.dashboardService.getInsights(days);
  }
}
