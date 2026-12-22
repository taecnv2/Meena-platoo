import {
  BadRequestException,
  Controller,
  Get,
  Injectable,
  Param,
  type PipeTransform,
} from '@nestjs/common';
import { isValidObjectId } from 'mongoose';
import { PERMISSION_CODES } from '../common/constants/permissions';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { RequestUser } from '../common/types/authenticated-request';
import { HomeInsightService, type HomeInsight } from './home-insight.service';
import {
  IngredientInsightService,
  type IngredientInsight,
} from './ingredient-insight.service';
import {
  MoneyInsightService,
  type MoneyInsight,
} from './money-insight.service';
import {
  SupplierInsightService,
  type SupplierInsight,
} from './supplier-insight.service';

@Injectable()
class ObjectIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!isValidObjectId(value)) {
      throw new BadRequestException('รหัสอ้างอิงไม่ถูกต้อง');
    }
    return value;
  }
}

/**
 * Read-only pages that gather what is known about one thing. Zones are narrowed inside the
 * services (one answer can cover several), and parts a role may not read come back as null.
 */
@Controller('insights')
export class InsightsController {
  constructor(
    private readonly homeInsightService: HomeInsightService,
    private readonly moneyInsightService: MoneyInsightService,
    private readonly ingredientInsightService: IngredientInsightService,
    private readonly supplierInsightService: SupplierInsightService,
  ) {}

  /** No permission of its own: every section checks what the caller may read. */
  @Get('home')
  getHome(@CurrentUser() user: RequestUser): Promise<HomeInsight> {
    return this.homeInsightService.get(user);
  }

  @RequirePermission(PERMISSION_CODES.DASHBOARD_READ)
  @Get('money')
  getMoney(): Promise<MoneyInsight> {
    return this.moneyInsightService.get();
  }

  @RequirePermission(PERMISSION_CODES.INVENTORY_READ)
  @Get('ingredients/:id')
  getIngredient(
    @Param('id', ObjectIdPipe) id: string,
    @CurrentUser() user: RequestUser,
  ): Promise<IngredientInsight> {
    return this.ingredientInsightService.get(id, user);
  }

  @RequirePermission(PERMISSION_CODES.SUPPLIERS_READ)
  @Get('suppliers/:id')
  getSupplier(@Param('id', ObjectIdPipe) id: string): Promise<SupplierInsight> {
    return this.supplierInsightService.get(id);
  }
}
