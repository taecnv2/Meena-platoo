import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, X } from 'lucide-react'
import { Button } from './Button'

interface ModalProps {
  isOpen: boolean
  onClose: () => void
  title: string
  children: ReactNode
  footer?: ReactNode
  /**
   * The form inside has unsaved edits. Closing (Esc, ✕ or a tap outside) then asks first,
   * so a stray tap on the backdrop never throws away what the user typed.
   */
  isDirty?: boolean
  /**
   * False: no ✕, and Esc or a tap outside does nothing. Only a button inside closes it, and none has
   * the focus at first, so an Enter meant for the page (a barcode scanner sends one) does not press it.
   */
  isDismissable?: boolean
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function Modal({ isOpen, onClose, title, children, footer, isDirty = false, isDismissable = true }: ModalProps) {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const [isConfirmingDiscard, setIsConfirmingDiscard] = useState(false)

  const requestClose = useCallback(() => {
    if (!isDismissable) {
      return
    }
    if (isDirty) {
      setIsConfirmingDiscard(true)
    } else {
      onClose()
    }
  }, [isDirty, isDismissable, onClose])

  // Move focus into the dialog on open and give it back to whatever opened it on close.
  useEffect(() => {
    if (!isOpen) {
      return
    }
    setIsConfirmingDiscard(false)
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const panel = panelRef.current
    const candidates = panel ? [...panel.querySelectorAll<HTMLElement>(`[data-autofocus], ${FOCUSABLE}`)] : []
    const firstControl = candidates.find((element) => !element.hasAttribute('data-modal-close'))
    const target = (isDismissable && firstControl) || panel
    target?.focus({ preventScroll: true })
    return () => opener?.focus({ preventScroll: true })
  }, [isOpen, isDismissable])

  // Put focus on "กลับไปแก้ไข" when the discard question appears, so Enter keeps the edits.
  useEffect(() => {
    if (isConfirmingDiscard) {
      panelRef.current?.querySelector<HTMLElement>('[role="alertdialog"] [data-autofocus]')?.focus()
    }
  }, [isConfirmingDiscard])

  if (!isOpen) {
    return null
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      if (isConfirmingDiscard) {
        setIsConfirmingDiscard(false)
      } else {
        requestClose()
      }
      return
    }
    if (event.key !== 'Tab' || !panelRef.current) {
      return
    }
    // Keep Tab / Shift+Tab inside the dialog.
    const focusable = [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (element) => element.offsetParent !== null || element === document.activeElement,
    )
    if (focusable.length === 0) {
      event.preventDefault()
      return
    }
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (event.shiftKey && (document.activeElement === first || document.activeElement === panelRef.current)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={requestClose}
      onKeyDown={handleKeyDown}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="glass-strong animate-rise flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl pb-[env(safe-area-inset-bottom)] outline-none sm:max-w-lg sm:rounded-3xl sm:pb-0"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200/70 px-5 py-4">
          <h2 id={titleId} className="text-lg font-semibold text-text-primary">
            {title}
          </h2>
          {isDismissable ? (
            <button
              type="button"
              data-modal-close
              onClick={requestClose}
              aria-label="ปิด"
              className="flex size-10 items-center justify-center rounded-xl text-text-secondary hover:bg-slate-100"
            >
              <X className="size-5" />
            </button>
          ) : null}
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer ? <div className="flex justify-end gap-2 border-t border-slate-200/70 px-5 py-4">{footer}</div> : null}
        {isConfirmingDiscard ? (
          <div
            role="alertdialog"
            aria-label="ยืนยันการปิดโดยไม่บันทึก"
            className="flex flex-col gap-3 border-t border-warning-border bg-warning-light px-5 py-4 sm:flex-row sm:items-center"
          >
            <p className="flex flex-1 items-start gap-2 text-sm font-medium text-amber-900">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              มีข้อมูลที่ยังไม่ได้บันทึก ปิดแล้วข้อมูลที่กรอกจะหายไป
            </p>
            <div className="flex gap-2">
              <Button type="button" variant="secondary" data-autofocus onClick={() => setIsConfirmingDiscard(false)}>
                กลับไปแก้ไข
              </Button>
              <Button type="button" variant="danger" onClick={onClose}>
                ทิ้งข้อมูล
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  )
}
