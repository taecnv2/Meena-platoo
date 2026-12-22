import { Fragment, type ReactNode } from 'react'

/** Renders **bold** spans inside one line. */
function renderInline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) =>
    part.startsWith('**') && part.endsWith('**') && part.length > 4 ? (
      <strong key={index} className="font-semibold">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <Fragment key={index}>{part}</Fragment>
    ),
  )
}

/**
 * Tiny renderer for help answers: **bold**, "1. " numbered lines, "- " bullets
 * and blank-line paragraphs. Text is rendered as React text, never as HTML.
 */
export function HelpText({ text }: { text: string }) {
  const lines = text.split('\n')
  return (
    <div className="flex flex-col gap-1">
      {lines.map((line, index) => {
        const trimmed = line.trim()
        if (!trimmed) {
          return <div key={index} className="h-1" />
        }
        const numbered = /^(\d+)\.\s+(.*)$/.exec(trimmed)
        if (numbered) {
          return (
            <div key={index} className="flex gap-2">
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary-light text-[11px] font-semibold text-primary">
                {numbered[1]}
              </span>
              <span className="min-w-0 flex-1">{renderInline(numbered[2])}</span>
            </div>
          )
        }
        const bullet = /^[-•]\s+(.*)$/.exec(trimmed)
        if (bullet) {
          return (
            <div key={index} className="flex gap-2 pl-1">
              <span className="text-text-secondary">•</span>
              <span className="min-w-0 flex-1">{renderInline(bullet[1])}</span>
            </div>
          )
        }
        return <p key={index}>{renderInline(trimmed)}</p>
      })}
    </div>
  )
}
