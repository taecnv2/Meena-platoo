import { hasNavPermission } from '@/constants/nav'
import { toCalendarDate } from '@/utils/calendarDate'
import type { Announcement } from './announcements'

export type Viewer = { isSuperScope: boolean; permissions: string[] }

export interface AnnouncementState {
  readIds: string[]
  accountCreatedAt: string
}

export type Presentation = { kind: 'none' } | { kind: 'bar' | 'dialog'; items: Announcement[] }

export function visibleTo(viewer: Viewer, all: Announcement[]): Announcement[] {
  return all.filter(({ permissions }) => !permissions || permissions.some((code) => hasNavPermission(viewer, code)))
}

/** Everything is new to a new account, so it is only told about what came out after the day it was made. */
export function unreadFor(viewer: Viewer, state: AnnouncementState, all: Announcement[]): Announcement[] {
  const accountDay = toCalendarDate(new Date(state.accountCreatedAt))
  return visibleTo(viewer, all).filter((item) => item.date > accountDay && !state.readIds.includes(item.id))
}

/** A changed way of working must be seen before the work starts, so it brings everything unread into a dialog. */
export function present(unread: Announcement[]): Presentation {
  if (unread.length === 0) {
    return { kind: 'none' }
  }
  const changed = unread.filter((item) => item.kind === 'changed')
  if (changed.length === 0) {
    return { kind: 'bar', items: unread }
  }
  return { kind: 'dialog', items: [...changed, ...unread.filter((item) => item.kind !== 'changed')] }
}
