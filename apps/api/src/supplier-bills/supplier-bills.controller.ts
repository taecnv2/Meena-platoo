import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { PERMISSION_CODES } from '../common/constants/permissions';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { RequestUser } from '../common/types/authenticated-request';
import type { UnbilledDelivery } from './bill-figures.util';
import {
  AddCreditNoteDto,
  CancelReasonDto,
  CreateSupplierBillDto,
  PayBillsDto,
  UpdateSupplierBillDto,
} from './dto/supplier-bill.dto';
import type { SupplierBill } from './schemas/supplier-bill.schema';
import {
  BILL_VIEWS,
  SupplierBillsService,
  type BillsSummary,
  type BillView,
  type SupplierBillDetail,
} from './supplier-bills.service';
import { UnbilledService } from './unbilled.service';

/**
 * Money owed is the restaurant's, not a zone's, so there is no zone scope. Whoever orders records
 * the bill; whoever approves orders records that it was paid.
 */
@Controller('supplier-bills')
export class SupplierBillsController {
  constructor(
    private readonly billsService: SupplierBillsService,
    private readonly unbilledService: UnbilledService,
  ) {}

  @RequirePermission(PERMISSION_CODES.PURCHASING_READ)
  @Get()
  findAll(
    @Query('view') view?: string,
    @Query('supplierId') supplierId?: string,
  ): Promise<SupplierBill[]> {
    return this.billsService.findAll({
      view: BILL_VIEWS.find((known): known is BillView => known === view),
      supplierId,
    });
  }

  @RequirePermission(PERMISSION_CODES.PURCHASING_READ)
  @Get('summary')
  getSummary(): Promise<BillsSummary> {
    return this.billsService.getSummary();
  }

  @RequirePermission(PERMISSION_CODES.PURCHASING_READ)
  @Get('unbilled')
  getUnbilled(
    @Query('supplierId') supplierId?: string,
  ): Promise<UnbilledDelivery[]> {
    return this.unbilledService.find(supplierId);
  }

  @RequirePermission(PERMISSION_CODES.PURCHASING_READ)
  @Get(':id')
  findOne(@Param('id') id: string): Promise<SupplierBillDetail> {
    return this.billsService.findOne(id);
  }

  @RequirePermission(PERMISSION_CODES.PURCHASING_CREATE)
  @Post()
  create(
    @Body() dto: CreateSupplierBillDto,
    @CurrentUser() user: RequestUser,
  ): Promise<SupplierBill> {
    return this.billsService.create(dto, {
      id: user.id,
      canPay: user.permissions.includes(PERMISSION_CODES.PURCHASING_APPROVE),
    });
  }

  @RequirePermission(PERMISSION_CODES.PURCHASING_APPROVE)
  @Post('payments')
  pay(
    @Body() dto: PayBillsDto,
    @CurrentUser() user: RequestUser,
  ): Promise<SupplierBill[]> {
    return this.billsService.pay(dto, user.id);
  }

  @RequirePermission(PERMISSION_CODES.PURCHASING_CREATE)
  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateSupplierBillDto,
    @CurrentUser() user: RequestUser,
  ): Promise<SupplierBill> {
    return this.billsService.update(id, dto, user.id);
  }

  @RequirePermission(PERMISSION_CODES.PURCHASING_CREATE)
  @Patch(':id/cancel')
  cancel(
    @Param('id') id: string,
    @Body() dto: CancelReasonDto,
    @CurrentUser() user: RequestUser,
  ): Promise<SupplierBill> {
    return this.billsService.cancel(id, dto.reason, user.id);
  }

  @RequirePermission(PERMISSION_CODES.PURCHASING_APPROVE)
  @Patch(':id/payments/:paymentId/cancel')
  cancelPayment(
    @Param('id') id: string,
    @Param('paymentId') paymentId: string,
    @Body() dto: CancelReasonDto,
    @CurrentUser() user: RequestUser,
  ): Promise<SupplierBill> {
    return this.billsService.cancelPayment(id, paymentId, dto.reason, user.id);
  }

  /** Lowering what is owed is as good as paying it, so it takes the same right. */
  @RequirePermission(PERMISSION_CODES.PURCHASING_APPROVE)
  @Post(':id/credit-notes')
  addCreditNote(
    @Param('id') id: string,
    @Body() dto: AddCreditNoteDto,
    @CurrentUser() user: RequestUser,
  ): Promise<SupplierBill> {
    return this.billsService.addCreditNote(id, dto, user.id);
  }

  @RequirePermission(PERMISSION_CODES.PURCHASING_APPROVE)
  @Patch(':id/credit-notes/:creditNoteId/cancel')
  cancelCreditNote(
    @Param('id') id: string,
    @Param('creditNoteId') creditNoteId: string,
    @Body() dto: CancelReasonDto,
    @CurrentUser() user: RequestUser,
  ): Promise<SupplierBill> {
    return this.billsService.cancelCreditNote(
      id,
      creditNoteId,
      dto.reason,
      user.id,
    );
  }
}
