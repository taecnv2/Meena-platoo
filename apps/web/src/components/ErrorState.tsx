import { AxiosError } from 'axios'
import { FileQuestion, RefreshCw, WifiOff } from 'lucide-react'
import { Link } from 'react-router-dom'
import { getErrorMessage } from '@/api/errors'
import { Button } from './Button'

interface ErrorStateProps {
  error: unknown
  onRetry?: () => void
  /** Where "ไม่พบ" pages send the user back to, e.g. the list page. */
  backTo?: { path: string; label: string }
  /** Noun for the not-found message, e.g. "ใบเบิก". */
  itemLabel?: string
}

function isNotFound(error: unknown): boolean {
  return error instanceof AxiosError && (error.response?.status === 404 || error.response?.status === 400)
}

/**
 * Shown instead of a spinner or an empty table when a query fails, so an API outage never
 * looks like "no data". A 404 (or a malformed id) reads as "not found" with a way back.
 */
export function ErrorState({ error, onRetry, backTo, itemLabel = 'ข้อมูล' }: ErrorStateProps) {
  const notFound = isNotFound(error)
  const Icon = notFound ? FileQuestion : WifiOff
  return (
    <div role="alert" className="flex flex-col items-center justify-center gap-3 px-4 py-12 text-center">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-danger-light text-danger">
        <Icon className="size-7" />
      </span>
      <p className="text-base font-semibold text-text-primary">
        {notFound ? `ไม่พบ${itemLabel}นี้` : 'โหลดข้อมูลไม่สำเร็จ'}
      </p>
      <p className="max-w-md text-sm text-text-secondary">
        {notFound
          ? `${itemLabel}อาจถูกลบไปแล้ว หรือลิงก์ไม่ถูกต้อง`
          : `${getErrorMessage(error, 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้')} ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่อีกครั้ง`}
      </p>
      <div className="mt-1 flex flex-wrap justify-center gap-2">
        {!notFound && onRetry ? (
          <Button type="button" onClick={onRetry}>
            <RefreshCw className="size-4" />
            ลองใหม่
          </Button>
        ) : null}
        {backTo ? (
          <Link
            to={backTo.path}
            className="inline-flex h-11 items-center rounded-xl border border-slate-200 bg-white/80 px-4 text-sm font-medium text-text-primary hover:bg-white"
          >
            {backTo.label}
          </Link>
        ) : null}
      </div>
    </div>
  )
}
