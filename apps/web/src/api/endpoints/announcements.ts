import type { AnnouncementState } from '@/features/announcements/pickAnnouncements'
import { axiosClient } from '../axiosClient'

/** The most ids the API takes in one request. */
const MAX_IDS = 50

export const announcementsApi = {
  state: () => axiosClient.get<AnnouncementState>('/announcements/state').then((r) => r.data),
  markRead: async (ids: string[]): Promise<void> => {
    for (let start = 0; start < ids.length; start += MAX_IDS) {
      await axiosClient.post('/announcements/read', { ids: ids.slice(start, start + MAX_IDS) })
    }
  },
}
