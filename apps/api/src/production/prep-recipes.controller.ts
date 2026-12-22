import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { PERMISSION_CODES } from '../common/constants/permissions';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { RequestUser } from '../common/types/authenticated-request';
import { SavePrepRecipeDto } from './dto/prep-recipe.dto';
import {
  PrepRecipesService,
  type PrepRecipeView,
} from './prep-recipes.service';

/** One definition for the whole restaurant, so these routes carry no zone scope. */
@Controller('prep-recipes')
export class PrepRecipesController {
  constructor(private readonly prepRecipesService: PrepRecipesService) {}

  @RequirePermission(PERMISSION_CODES.RECIPES_READ)
  @Get()
  findAll(): Promise<PrepRecipeView[]> {
    return this.prepRecipesService.findAll();
  }

  @RequirePermission(PERMISSION_CODES.RECIPES_UPDATE)
  @Post()
  create(
    @Body() dto: SavePrepRecipeDto,
    @CurrentUser() user: RequestUser,
  ): Promise<PrepRecipeView> {
    return this.prepRecipesService.create(dto, user.id);
  }

  @RequirePermission(PERMISSION_CODES.RECIPES_UPDATE)
  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: SavePrepRecipeDto,
    @CurrentUser() user: RequestUser,
  ): Promise<PrepRecipeView> {
    return this.prepRecipesService.update(id, dto, user.id);
  }
}
