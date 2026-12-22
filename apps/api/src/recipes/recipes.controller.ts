import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { PERMISSION_CODES } from '../common/constants/permissions';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { RequestUser } from '../common/types/authenticated-request';
import { SaveRecipeDto, UpdateCostTargetDto } from './dto/recipe.dto';
import {
  RecipesService,
  type RecipeList,
  type RecipeView,
} from './recipes.service';

/** A recipe is one definition for the whole restaurant, so these routes carry no zone scope. */
@Controller('recipes')
export class RecipesController {
  constructor(private readonly recipesService: RecipesService) {}

  @RequirePermission(PERMISSION_CODES.RECIPES_READ)
  @Get()
  findAll(): Promise<RecipeList> {
    return this.recipesService.findAll();
  }

  @RequirePermission(PERMISSION_CODES.RECIPES_UPDATE)
  @Post()
  create(
    @Body() dto: SaveRecipeDto,
    @CurrentUser() user: RequestUser,
  ): Promise<RecipeView> {
    return this.recipesService.create(dto, user.id);
  }

  /** Declared before ':id' so "target" is not read as a recipe id. */
  @RequirePermission(PERMISSION_CODES.RECIPES_UPDATE)
  @Patch('target')
  setTarget(
    @Body() dto: UpdateCostTargetDto,
    @CurrentUser() user: RequestUser,
  ): Promise<{ foodCostTargetPercent: number }> {
    return this.recipesService.setTarget(dto.foodCostTargetPercent, user.id);
  }

  @RequirePermission(PERMISSION_CODES.RECIPES_UPDATE)
  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: SaveRecipeDto,
    @CurrentUser() user: RequestUser,
  ): Promise<RecipeView> {
    return this.recipesService.update(id, dto, user.id);
  }
}
