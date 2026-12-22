import { getVisibleNavItems, type NavItem, type NavUser } from '@/constants/nav'

/** Longer than this and the favourites need searching too. The API refuses more. */
export const MAX_PINS = 8

/** How many pins the phone tab bar has room for. */
export const BAR_SLOTS = 2

/** What the phone tab bar holds until enough is pinned. */
const BAR_DEFAULTS = ['/inventory/balances', '/requisitions']

/** The pinned pages this person can open, in their order; the rest are skipped. */
export function openPins(paths: string[] | undefined, user: NavUser | null): NavItem[] {
  const byPath = new Map(getVisibleNavItems(user).map((item) => [item.path, item]))
  return (paths ?? []).flatMap((path) => byPath.get(path) ?? [])
}

export function togglePin(paths: string[], path: string): string[] {
  if (paths.includes(path)) {
    return paths.filter((pinned) => pinned !== path)
  }
  return paths.length >= MAX_PINS ? paths : [...paths, path]
}

export function movePin(paths: string[], path: string, step: -1 | 1): string[] {
  const from = paths.indexOf(path)
  const to = from + step
  if (from < 0 || to < 0 || to >= paths.length) {
    return paths
  }
  const next = [...paths]
  next[from] = paths[to]
  next[to] = path
  return next
}

/** The first pins, topped up with the usual pages. */
export function bottomBarItems(pins: NavItem[], user: NavUser | null): NavItem[] {
  const usual = openPins(BAR_DEFAULTS, user).filter((item) => !pins.some((pin) => pin.path === item.path))
  return [...pins, ...usual].slice(0, BAR_SLOTS)
}
