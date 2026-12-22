import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Lock, MessageCircleQuestion, RotateCcw, SendHorizontal, X } from 'lucide-react'
import { helpApi, type HelpArticleLink, type HelpHistoryItem, type HelpSuggestion } from '@/api/endpoints/help'
import { getErrorMessage } from '@/api/errors'
import { cn } from '@/utils/cn'
import { HelpText } from './HelpText'
import { OPEN_HELP_EVENT } from './openHelpChat'

interface ChatMessage {
  id: number
  role: 'user' | 'assistant'
  text: string
  articles?: HelpArticleLink[]
  suggestions?: HelpSuggestion[]
  isError?: boolean
}

const WELCOME =
  'สวัสดีค่ะ 👋 ถามวิธีใช้งานระบบได้เลย เช่น **"เบิกสินค้าทำอย่างไร"** หรือ **"รับของเข้าห้องเย็น"** หรือแตะหัวข้อด้านล่าง'

/** Earlier turns sent with each question so follow-ups ("แล้วถ้ายกเลิกล่ะ") make sense. */
const HISTORY_TURNS = 6

let nextId = 1

export function HelpChat() {
  const navigate = useNavigate()
  const [isOpen, setIsOpen] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [isAsking, setIsAsking] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const { data: topics } = useQuery({
    queryKey: ['help', 'topics'],
    queryFn: helpApi.topics,
    enabled: isOpen,
    staleTime: Infinity,
  })

  useEffect(() => {
    const open = () => setIsOpen(true)
    window.addEventListener(OPEN_HELP_EVENT, open)
    return () => window.removeEventListener(OPEN_HELP_EVENT, open)
  }, [])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, isAsking])

  useEffect(() => {
    if (!isOpen) {
      return
    }
    inputRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen])

  const ask = async (payload: { question?: string; articleId?: string }, shownText: string) => {
    if (isAsking) {
      return
    }
    const history: HelpHistoryItem[] = messages
      .filter((message) => !message.isError)
      .slice(-HISTORY_TURNS)
      .map((message) => ({ role: message.role, content: message.text }))
    setMessages((prev) => [...prev, { id: nextId++, role: 'user', text: shownText }])
    setIsAsking(true)
    try {
      const result = await helpApi.ask({ ...payload, history })
      setMessages((prev) => [
        ...prev,
        {
          id: nextId++,
          role: 'assistant',
          text: result.answer,
          articles: result.articles,
          suggestions: result.suggestions,
        },
      ])
    } catch (error) {
      setMessages((prev) => [
        ...prev,
        {
          id: nextId++,
          role: 'assistant',
          text: getErrorMessage(error, 'ตอบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'),
          isError: true,
        },
      ])
    } finally {
      setIsAsking(false)
    }
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    const question = input.trim()
    if (!question) {
      return
    }
    setInput('')
    void ask({ question }, question)
  }

  const openPage = (path: string) => {
    navigate(path)
    // On phones the panel covers the page, so get out of the way.
    if (window.matchMedia('(max-width: 639px)').matches) {
      setIsOpen(false)
    }
  }

  const renderSuggestions = (suggestions: HelpSuggestion[] | undefined) =>
    suggestions && suggestions.length > 0 ? (
      <div className="flex flex-wrap gap-1.5">
        {suggestions.map((suggestion) => (
          <button
            key={suggestion.id}
            type="button"
            disabled={isAsking}
            onClick={() => void ask({ articleId: suggestion.id }, suggestion.title)}
            className="rounded-full border border-primary/30 bg-white px-3 py-1.5 text-left text-xs font-medium text-primary hover:bg-primary-light disabled:opacity-50"
          >
            {suggestion.title}
          </button>
        ))}
      </div>
    ) : null

  return (
    // Everything inside is position: fixed; `contents` keeps this wrapper from taking a gap in AppLayout's flex row.
    <div className="contents print:hidden">
      {!isOpen ? (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="fixed bottom-4 right-4 z-30 hidden items-center gap-2 rounded-full bg-gradient-to-br from-primary to-accent px-4 py-3 text-sm font-medium text-white shadow-lg shadow-accent/30 transition-all hover:brightness-110 active:scale-95 lg:flex print:hidden"
          aria-label="ถามวิธีใช้งาน"
        >
          <MessageCircleQuestion className="size-5" />
          <span>ถามวิธีใช้งาน</span>
        </button>
      ) : null}

      {isOpen ? (
        <div
          role="dialog"
          aria-label="ถามวิธีใช้งาน"
          className="fixed inset-0 z-50 flex flex-col bg-white sm:inset-auto sm:bottom-24 sm:right-4 lg:bottom-4 sm:h-[min(620px,calc(100vh-2rem))] sm:w-[400px] sm:rounded-2xl sm:border sm:border-border sm:shadow-2xl"
        >
          <div className="flex shrink-0 items-center gap-3 border-b border-border bg-gradient-to-r from-primary to-indigo-600 px-4 py-3 text-white sm:rounded-t-2xl">
            <MessageCircleQuestion className="size-5 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">ถามวิธีใช้งาน</p>
              <p className="text-xs text-white/80">ผู้ช่วยแนะนำขั้นตอนการใช้ระบบ</p>
            </div>
            {messages.length > 0 ? (
              <button
                type="button"
                onClick={() => setMessages([])}
                className="rounded-lg p-1.5 hover:bg-white/15"
                aria-label="เริ่มแชทใหม่"
                title="เริ่มแชทใหม่"
              >
                <RotateCcw className="size-4" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="rounded-lg p-1.5 hover:bg-white/15"
              aria-label="ปิดแชท"
            >
              <X className="size-5" />
            </button>
          </div>

          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-background px-3 py-4">
            <div className="flex flex-col gap-2">
              <div className="max-w-[90%] rounded-2xl rounded-tl-sm bg-white px-3.5 py-2.5 text-sm text-text-primary shadow-sm">
                <HelpText text={WELCOME} />
              </div>
              {renderSuggestions(topics)}
            </div>

            {messages.map((message) =>
              message.role === 'user' ? (
                <div key={message.id} className="flex justify-end">
                  <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-tr-sm bg-primary px-3.5 py-2.5 text-sm text-white">
                    {message.text}
                  </div>
                </div>
              ) : (
                <div key={message.id} className="flex flex-col gap-2">
                  <div
                    className={cn(
                      'max-w-[92%] rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-sm shadow-sm',
                      message.isError ? 'bg-danger-light text-danger' : 'bg-white text-text-primary',
                    )}
                  >
                    <HelpText text={message.text} />
                    {message.articles?.some((article) => article.path) ? (
                      <div className="mt-3 flex flex-col gap-1.5 border-t border-border pt-2.5">
                        {message.articles
                          .filter((article) => article.path)
                          .map((article) =>
                            article.allowed ? (
                              <button
                                key={article.id}
                                type="button"
                                onClick={() => openPage(article.path!)}
                                className="flex items-center justify-between gap-2 rounded-lg bg-primary-light px-3 py-2 text-left text-xs font-medium text-primary hover:bg-blue-200"
                              >
                                <span>ไปที่หน้า: {article.menu ?? article.title}</span>
                                <ArrowRight className="size-4 shrink-0" />
                              </button>
                            ) : (
                              <p
                                key={article.id}
                                className="flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-2 text-xs text-text-secondary"
                              >
                                <Lock className="size-3.5 shrink-0" />
                                {article.menu ?? article.title} (ต้องขอสิทธิ์ก่อน)
                              </p>
                            ),
                          )}
                      </div>
                    ) : null}
                  </div>
                  {message.suggestions && message.suggestions.length > 0 ? (
                    <div className="flex flex-col gap-1.5">
                      <p className="px-1 text-xs text-text-secondary">หัวข้อที่เกี่ยวข้อง</p>
                      {renderSuggestions(message.suggestions)}
                    </div>
                  ) : null}
                </div>
              ),
            )}

            {isAsking ? (
              <div className="flex w-fit items-center gap-1.5 rounded-2xl rounded-tl-sm bg-white px-4 py-3 shadow-sm" aria-label="กำลังหาคำตอบ">
                {[0, 150, 300].map((delay) => (
                  <span
                    key={delay}
                    className="size-2 animate-bounce rounded-full bg-primary/60"
                    style={{ animationDelay: `${delay}ms` }}
                  />
                ))}
              </div>
            ) : null}
          </div>

          <form onSubmit={handleSubmit} className="flex shrink-0 items-center gap-2 border-t border-border bg-white p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:rounded-b-2xl sm:pb-3">
            <input
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              maxLength={500}
              placeholder="พิมพ์คำถาม เช่น โอนของไปครัวยังไง"
              className="h-11 min-w-0 flex-1 rounded-full border border-border bg-background px-4 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
              aria-label="คำถาม"
            />
            <button
              type="submit"
              disabled={isAsking || !input.trim()}
              className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-white hover:bg-primary-hover disabled:opacity-40"
              aria-label="ส่งคำถาม"
            >
              <SendHorizontal className="size-5" />
            </button>
          </form>
        </div>
      ) : null}
    </div>
  )
}
