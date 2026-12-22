import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { PERMISSION_CODES } from '../common/constants/permissions';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { RequestUser } from '../common/types/authenticated-request';
import { BarcodesService } from './barcodes.service';
import { CreateBarcodeDto } from './dto/create-barcode.dto';
import type { IngredientBarcode } from './schemas/ingredient-barcode.schema';

@Controller('barcodes')
export class BarcodesController {
  constructor(private readonly barcodesService: BarcodesService) {}

  @RequirePermission(PERMISSION_CODES.INGREDIENTS_READ)
  @Get()
  findAll(): Promise<IngredientBarcode[]> {
    return this.barcodesService.findAll();
  }

  @RequirePermission(PERMISSION_CODES.INGREDIENTS_BARCODE)
  @Post()
  create(
    @Body() dto: CreateBarcodeDto,
    @CurrentUser() user: RequestUser,
  ): Promise<IngredientBarcode> {
    return this.barcodesService.create(dto, user.id);
  }

  @RequirePermission(PERMISSION_CODES.INGREDIENTS_BARCODE)
  @Delete(':id')
  remove(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
  ): Promise<{ deleted: true }> {
    return this.barcodesService.remove(id, user.id);
  }
}
