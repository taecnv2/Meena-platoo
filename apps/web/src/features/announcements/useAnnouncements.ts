import { useQuery, useQueryClient } from '@tanstack/react-query'
import { announcementsApi } from '@/api/endpoints/announcements'
import { useAuth } from '@/features/auth/AuthContext'
import { ANNOUNCEMENTS } from './announcements'
import { present, unreadFor, type AnnouncementState, type Presentation } from './pickAnnouncements'

/** `isSnoozed`: the user went to work from the dialog, so the rest waits for the next load. */
type Session = AnnouncementState & { isSnoozed: boolean }

/**
 * What to announce, decided once per load or login so nothing pops up in the middle of the work.
 * Kept in the query cache, which outlives the layout and is cleared on login and logout.
 */
export function useAnnouncements() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const queryKey = ['announcements', user?.id]
  const { data } = useQuery({
    queryKey,
    // A page may refresh every query: what was read or put off here must not come back.
    queryFn: async (): Promise<Session> => {
      const fresh = await announcementsApi.state().catch(() => null)
      const known = queryClient.getQueryData<Session>(queryKey)
      if (!fresh) {
        // Offline, or an older API: stay quiet until the next load, even if a later refetch works.
        return known ?? { readIds: [], accountCreatedAt: new Date().toISOString(), isSnoozed: true }
      }
      return {
        ...fresh,
        readIds: [...new Set([...fresh.readIds, ...(known?.readIds ?? [])])],
        isSnoozed: known?.isSnoozed ?? false,
      }
    },
    enabled: Boolean(user),
    staleTime: Infinity,
    gcTime: Infinity,
    // Offline must fail at once: a query waiting for the connection would open the dialog mid-work.
    networkMode: 'always',
    retry: false,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
  })

  const presentation: Presentation =
    user && data && !data.isSnoozed ? present(unreadFor(user, data, ANNOUNCEMENTS)) : { kind: 'none' }

  /** Hides at once; if saving fails, the announcement simply shows again after the next load. */
  const acknowledge = (ids: string[], { snoozeRest = false } = {}) => {
    queryClient.setQueryData<Session>(
      queryKey,
      (known) => known && { ...known, readIds: [...known.readIds, ...ids], isSnoozed: known.isSnoozed || snoozeRest },
    )
    announcementsApi.markRead(ids).catch(() => {})
  }

  return { presentation, acknowledge }
}
