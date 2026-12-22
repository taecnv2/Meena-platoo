import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { ZoneScope } from '../common/decorators/zone-scope.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PERMISSION_CODES } from '../common/constants/permissions';
import type { RequestUser } from '../common/types/authenticated-request';
import { CreatePurchaseOrderDto } from './dto/create-purchase-order.dto';
import { ReceivePurchaseOrderDto } from './dto/receive-purchase-order.dto';
import { RejectPurchaseOrderDto } from './dto/reject-purchase-order.dto';
import { ReschedulePurchaseOrderDto } from './dto/reschedule-purchase-order.dto';
import { PurchaseOrderDocumentService } from './purchase-order-document.service';
import {
  PURCHASE_ORDER_VIEWS,
  PurchasingService,
  type PurchaseOrderView,
  type PurchasingSummary,
} from './purchasing.service';
import {
  PURCHASE_ORDER_STATUSES,
  PurchaseOrder,
  PurchaseOrderStatus,
} from './schemas/purchase-order.schema';

@Controller('purchasing')
export class PurchasingController {
  constructor(
    private readonly purchasingService: PurchasingService,
    private readonly documentService: PurchaseOrderDocumentService,
  ) {}

  @RequirePermission(PERMISSION_CODES.PURCHASING_READ)
  @Get()
  findAll(
    @Query('status') status?: string,
    @Query('supplierId') supplierId?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('view') view?: string,
  ): Promise<PurchaseOrder[]> {
    const resolvedStatus = (
      PURCHASE_ORDER_STATUSES as readonly string[]
    ).includes(status ?? '')
      ? (status as PurchaseOrderStatus)
      : undefined;
    return this.purchasingService.findAll({
      status: resolvedStatus,
      view: (PURCHASE_ORDER_VIEWS as readonly string[]).includes(view ?? '')
        ? (view as PurchaseOrderView)
        : undefined,
      supplierId,
      dateFrom,
      dateTo,
    });
  }

  @RequirePermission(PERMISSION_CODES.PURCHASING_READ)
  @Get('summary')
  getSummary(): Promise<PurchasingSummary> {
    return this.purchasingService.getSummary();
  }

  @RequirePermission(PERMISSION_CODES.PURCHASING_READ)
  @Get(':id')
  findById(@Param('id') id: string): Promise<PurchaseOrder> {
    return this.purchasingService.findById(id);
  }

  /** The order as a PDF for the supplier; it carries the supplier's contact details. */
  @RequirePermission(PERMISSION_CODES.PURCHASING_CREATE)
  @Get(':id/document')
  async getDocument(@Param('id') id: string): Promise<StreamableFile> {
    const { code, file } = await this.documentService.create(id);
    return new StreamableFile(file, {
      type: 'application/pdf',
      disposition: `attachment; filename="${code}.pdf"`,
    });
  }

  @RequirePermission(PERMISSION_CODES.PURCHASING_CREATE)
  @Post()
  create(
    @Body() dto: CreatePurchaseOrderDto,
    @CurrentUser() user: RequestUser,
  ): Promise<PurchaseOrder> {
    return this.purchasingService.create(dto, user.id);
  }

  @RequirePermission(PERMISSION_CODES.PURCHASING_CREATE)
  @Patch(':id/submit')
  submit(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
  ): Promise<PurchaseOrder> {
    return this.purchasingService.submit(id, user.id);
  }

  @RequirePermission(PERMISSION_CODES.PURCHASING_APPROVE)
  @Patch(':id/approve')
  approve(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
  ): Promise<PurchaseOrder> {
    return this.purchasingService.approve(id, user.id);
  }

  @RequirePermission(PERMISSION_CODES.PURCHASING_APPROVE)
  @Patch(':id/reject')
  reject(
    @Param('id') id: string,
    @Body() dto: RejectPurchaseOrderDto,
    @CurrentUser() user: RequestUser,
  ): Promise<PurchaseOrder> {
    return this.purchasingService.reject(id, dto, user.id);
  }

  @RequirePermission(PERMISSION_CODES.PURCHASING_RECEIVE)
  @ZoneScope({ source: 'body', field: 'zoneId', optional: true })
  @Patch(':id/receive')
  receive(
    @Param('id') id: string,
    @Body() dto: ReceivePurchaseOrderDto,
    @CurrentUser() user: RequestUser,
  ): Promise<PurchaseOrder> {
    return this.purchasingService.receive(id, dto, user.id, user);
  }

  @RequirePermission(PERMISSION_CODES.PURCHASING_RECEIVE)
  @Patch(':id/close-shortage')
  closeShortage(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
  ): Promise<PurchaseOrder> {
    return this.purchasingService.closeShortage(id, user.id);
  }

  @RequirePermission(PERMISSION_CODES.PURCHASING_CREATE)
  @Patch(':id/expected-date')
  reschedule(
    @Param('id') id: string,
    @Body() dto: ReschedulePurchaseOrderDto,
    @CurrentUser() user: RequestUser,
  ): Promise<PurchaseOrder> {
    return this.purchasingService.reschedule(id, dto, user.id);
  }

  @RequirePermission(PERMISSION_CODES.PURCHASING_CREATE)
  @Patch(':id/cancel')
  cancel(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
  ): Promise<PurchaseOrder> {
    return this.purchasingService.cancel(id, user.id);
  }
}
