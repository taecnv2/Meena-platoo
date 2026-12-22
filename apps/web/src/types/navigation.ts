/** Sent along by pages that know what is needed (the home page's low-stock list). */
export interface RequisitionPrefill {
  toZoneId?: string
  /** Quantities in the base unit; left out = to be filled in. */
  items: Array<{ ingredientId: string; quantity?: number | null }>
}
