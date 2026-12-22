/** Answers IngredientsService's list lookups from a spec's own one-at-a-time mocks. */
export function withBatchLookups<T extends object>(mock: T) {
  const single = mock as unknown as {
    resolveQuantity: (
      id: string,
      quantity: number,
      unitId?: string | null,
    ) => Promise<unknown>;
    findByIdWithUnit: (id: string) => Promise<unknown>;
  };
  return Object.assign(mock, {
    resolveQuantities: (
      items: Array<{
        ingredientId: string;
        quantity: number;
        unitId?: string | null;
      }>,
    ) =>
      Promise.all(
        items.map((item) =>
          single.resolveQuantity(item.ingredientId, item.quantity, item.unitId),
        ),
      ),
    findManyWithUnit: async (ids: string[]) =>
      new Map(
        await Promise.all(
          ids.map(
            async (id) => [id, await single.findByIdWithUnit(id)] as const,
          ),
        ),
      ),
  });
}
