/** Menu names from the till differ in spacing and case; this is what they are compared by. */
export function nameKey(name: string): string {
  return name.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
}
