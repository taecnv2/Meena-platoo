import type { QueryClient } from '@tanstack/react-query'

/** What to load again after something changed: the first part of each query key. */
const AFFECTED = {
  /** Receiving, issuing, adjusting, transferring, producing: anything that moved goods. */
  stockChanged: [
    'inventory',
    'stock-movements',
    'transfers',
    'production',
    'dashboard',
    'insights',
    'procurement',
    'reports',
    'sales',
    // A receipt re-averages the cost kept on the ingredient.
    'ingredients',
    'prep-recipes',
    // Goods received wait there for a bill.
    'supplier-bills',
  ],
  requisitionChanged: ['requisitions', 'dashboard', 'insights'],
  purchaseChanged: ['purchasing', 'procurement', 'dashboard', 'insights'],
  // Reported lots are marked in the expiry list.
  wasteChanged: ['waste', 'inventory', 'dashboard', 'insights'],
  countChanged: ['stock-counts', 'dashboard', 'insights'],
  salesChanged: ['sales', 'reports', 'dashboard', 'insights'],
  recipesChanged: ['recipes', 'reports', 'sales'],
  // A first recipe also prices the ingredient it makes.
  prepRecipesChanged: ['prep-recipes', 'ingredients', 'recipes', 'inventory', 'reports'],
  ingredientsChanged: ['ingredients', 'inventory', 'procurement', 'dashboard', 'insights', 'reports', 'recipes', 'prep-recipes'],
  barcodesChanged: ['barcodes'],
  categoriesChanged: ['categories'],
  unitsChanged: ['units'],
  zonesChanged: ['zones'],
  // Credit days decide whose deliveries wait for a bill.
  suppliersChanged: ['suppliers', 'supplier-bills'],
  billsChanged: ['supplier-bills', 'insights'],
  usersChanged: ['users'],
  rolesChanged: ['roles', 'users'],
  lineChanged: ['line'],
} as const

export type DataEvent = keyof typeof AFFECTED

/** Refreshes what is on screen and marks the rest stale; resolves once the screen is up to date. */
export async function invalidateAfter(client: QueryClient, ...events: DataEvent[]): Promise<void> {
  const keys = new Set(events.flatMap((event) => [...AFFECTED[event]]))
  await Promise.all([...keys].map((key) => client.invalidateQueries({ queryKey: [key] })))
}
