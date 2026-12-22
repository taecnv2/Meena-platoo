import { axiosClient } from '../axiosClient'

export const LINE_TOPICS = ['SALES', 'REORDER', 'EXPIRY', 'OVERUSE', 'APPROVALS'] as const
export type LineTopic = (typeof LINE_TOPICS)[number]
export const LINE_SEND_TIMES = ['07:00', '09:00', '22:30'] as const
export type LineSendTime = (typeof LINE_SEND_TIMES)[number]
export type LineAudience = 'OWNER' | 'PURCHASING'

export interface LineSettings {
  isEnabled: boolean
  sendTime: LineSendTime
  topics: LineTopic[]
}

export interface LineRecipient {
  _id: string
  name: string
  audience: LineAudience
  isConnected: boolean
  /** To type in the LINE chat; null once connected or expired. */
  linkCode: string | null
  lastSentAt: string | null
  lastError: string | null
}

export interface LineOverview {
  isConfigured: boolean
  settings: LineSettings
  recipients: LineRecipient[]
}

export interface LineSummarySection {
  topic: LineTopic
  title: string
  detail: string | null
}

export const lineApi = {
  overview: () => axiosClient.get<LineOverview>('/line').then((response) => response.data),
  preview: (sendTime: LineSendTime) =>
    axiosClient.get<LineSummarySection[]>('/line/preview', { params: { sendTime } }).then((response) => response.data),
  updateSettings: (payload: LineSettings) =>
    axiosClient.patch<LineSettings>('/line/settings', payload).then((response) => response.data),
  addRecipient: (payload: { name: string; audience: LineAudience }) =>
    axiosClient.post<LineRecipient>('/line/recipients', payload).then((response) => response.data),
  renewCode: (id: string) => axiosClient.post<LineRecipient>(`/line/recipients/${id}/code`).then((response) => response.data),
  sendTest: (id: string) => axiosClient.post<LineRecipient>(`/line/recipients/${id}/test`).then((response) => response.data),
  removeRecipient: (id: string) => axiosClient.delete(`/line/recipients/${id}`).then(() => undefined),
}
