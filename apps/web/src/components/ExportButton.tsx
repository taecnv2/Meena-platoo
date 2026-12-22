import { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown, Download, FileSpreadsheet, FileText } from 'lucide-react'
import { Button } from './Button'
import { useToast } from './Toast'
import { getErrorMessage } from '@/api/errors'
import { cn } from '@/utils/cn'

type ExportFormat = 'csv' | 'pdf'

interface ExportButtonProps {
  onExport: (format: ExportFormat) => Promise<void>
}

const FORMATS: Array<{ format: ExportFormat; label: string; hint: string; icon: typeof FileText }> = [
  { format: 'csv', label: 'CSV', hint: 'เปิดใน Excel / Google Sheets', icon: FileSpreadsheet },
  { format: 'pdf', label: 'PDF', hint: 'สำหรับพิมพ์หรือส่งต่อ', icon: FileText },
]

/** w-60, in px. */
const MENU_WIDTH = 240

/** One "ส่งออก" button with a CSV / PDF menu, so page headers keep room on a phone. */
export function ExportButton({ onExport }: ExportButtonProps) {
  const toast = useToast()
  const menuId = useId()
  const wrapperRef = useRef<HTMLDivElement>(null)
  const [isOpen, setIsOpen] = useState(false)
  const [opensLeftward, setOpensLeftward] = useState(false)
  const [loading, setLoading] = useState<ExportFormat | null>(null)

  useEffect(() => {
    if (!isOpen) {
      return
    }
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    wrapperRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [isOpen])

  const handleExport = async (format: ExportFormat) => {
    setIsOpen(false)
    setLoading(format)
    try {
      await onExport(format)
    } catch (error) {
      toast.show('error', getErrorMessage(error))
    } finally {
      setLoading(null)
    }
  }

  return (
    <div
      ref={wrapperRef}
      className="relative"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && isOpen) {
          event.stopPropagation()
          setIsOpen(false)
          wrapperRef.current?.querySelector<HTMLElement>('button')?.focus()
        }
      }}
    >
      <Button
        variant="secondary"
        isLoading={loading !== null}
        disabled={loading !== null}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={menuId}
        onClick={() => {
          const left = wrapperRef.current?.getBoundingClientRect().left ?? 0
          setOpensLeftward(left + MENU_WIDTH > window.innerWidth - 12)
          setIsOpen((open) => !open)
        }}
      >
        {loading === null ? <Download className="size-4" /> : null}
        {loading ? `กำลังส่งออก ${loading.toUpperCase()}` : 'ส่งออก'}
        <ChevronDown className="size-4 text-text-secondary" />
      </Button>
      {isOpen ? (
        <div
          id={menuId}
          role="menu"
          className={cn(
            'glass-strong animate-rise absolute top-full z-40 mt-2 w-60 overflow-hidden rounded-2xl p-1.5 sm:left-auto sm:right-0',
            opensLeftward ? 'right-0' : 'left-0',
          )}
        >
          {FORMATS.map((item) => (
            <button
              key={item.format}
              type="button"
              role="menuitem"
              onClick={() => void handleExport(item.format)}
              className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left hover:bg-primary/8 focus-visible:bg-primary/8 focus-visible:outline-none"
            >
              <item.icon className="size-5 shrink-0 text-primary" />
              <span className="flex flex-col">
                <span className="text-sm font-semibold text-text-primary">{item.label}</span>
                <span className="text-xs text-text-secondary">{item.hint}</span>
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
