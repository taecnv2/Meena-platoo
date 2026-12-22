import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { IngredientsModule } from '../ingredients/ingredients.module';
import { InventoryModule } from '../inventory/inventory.module';
import { RecipesModule } from '../recipes/recipes.module';
import { PrepBatchesService } from './prep-batches.service';
import { PrepRecipesController } from './prep-recipes.controller';
import { PrepRecipesService } from './prep-recipes.service';
import { ProductionController } from './production.controller';
import { ProductionService } from './production.service';
import { PrepRecipe, PrepRecipeSchema } from './schemas/prep-recipe.schema';
import {
  ProductionBatch,
  ProductionBatchSchema,
} from './schemas/production-batch.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ProductionBatch.name, schema: ProductionBatchSchema },
      { name: PrepRecipe.name, schema: PrepRecipeSchema },
    ]),
    IngredientsModule,
    InventoryModule,
    AuditLogsModule,
    RecipesModule,
  ],
  controllers: [ProductionController, PrepRecipesController],
  providers: [ProductionService, PrepRecipesService, PrepBatchesService],
})
export class ProductionModule {}
