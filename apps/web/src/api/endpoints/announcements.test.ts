import { expect, it, vi } from 'vitest'
import { axiosClient } from '../axiosClient'
import { announcementsApi } from './announcements'

it('sends at most 50 ids at a time, the most the API takes', async () => {
  const post = vi.spyOn(axiosClient, 'post').mockResolvedValue({ data: { success: true } })
  const ids = Array.from({ length: 120 }, (_, i) => `2026-12-23-item-${i}`)
  await announcementsApi.markRead(ids)
  const sent = post.mock.calls.map(([, body]) => (body as { ids: string[] }).ids)
  expect(sent.map((slice) => slice.length)).toEqual([50, 50, 20])
  expect(sent.flat()).toEqual(ids)
})
