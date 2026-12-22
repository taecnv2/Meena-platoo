export interface RoleSeedInput {
  /** The role's permissions in the database now; null when the role doesn't exist yet. */
  current: string[] | null;
  /** The role's permissions in the code. */
  defaults: readonly string[];
  /** Permission codes the database has never seen: the ones this release adds. */
  newCodes: ReadonlySet<string>;
  /** The owner always gets everything, so nobody can be locked out of a new feature. */
  isOwner: boolean;
  /** SEED_RESET_ROLES=true: back to the defaults on purpose. */
  reset: boolean;
}

/**
 * Permissions a default role should have after seeding. The restaurant edits these roles, so a
 * default that is missing was taken away on purpose unless this release introduced it.
 */
export function planRolePermissions({
  current,
  defaults,
  newCodes,
  isOwner,
  reset,
}: RoleSeedInput): string[] {
  if (!current || reset) {
    return [...defaults];
  }
  const added = defaults.filter((code) => isOwner || newCodes.has(code));
  return [...new Set([...current, ...added])];
}
