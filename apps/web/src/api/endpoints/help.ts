import { axiosClient } from '../axiosClient'

export interface HelpArticleLink {
  id: string
  title: string
  menu?: string
  path?: string
  /** Whether the user's role can do this task (UX hint only). */
  allowed: boolean
}

export interface HelpSuggestion {
  id: string
  title: string
}

export interface HelpAnswer {
  answer: string
  source: 'ai' | 'guide' | 'none'
  articles: HelpArticleLink[]
  suggestions: HelpSuggestion[]
}

export interface HelpHistoryItem {
  role: 'user' | 'assistant'
  content: string
}

export interface AskHelpPayload {
  question?: string
  articleId?: string
  history?: HelpHistoryItem[]
}

export const helpApi = {
  topics: () => axiosClient.get<HelpSuggestion[]>('/help/topics').then((response) => response.data),
  ask: (payload: AskHelpPayload) => axiosClient.post<HelpAnswer>('/help/ask', payload).then((response) => response.data),
}
