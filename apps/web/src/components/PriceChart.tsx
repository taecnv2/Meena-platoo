import { useCallback, useState, type PointerEvent } from 'react'
import { formatShortDate } from '@/utils/calendarDate'
import { formatCurrency } from '@/utils/format'

export interface PriceSeries {
  id: string
  name: string
  color: string
  points: Array<{ at: string; unitCost: number }>
}

const DEFAULT_WIDTH = 720
const HEIGHT = 240
const MARGIN = { top: 16, right: 16, bottom: 28, left: 64 }

/** Round gridline distance (1, 2, 5, 10, 20 ...) at least as large as `rough`. */
function niceStep(rough: number): number {
  const power = 10 ** Math.floor(Math.log10(rough))
  return ([1, 2, 5].find((factor) => factor * power >= rough) ?? 10) * power
}

/** Purchase prices over time, one line per supplier. The table below the chart carries the same numbers. */
export function PriceChart({ series, label }: { series: PriceSeries[]; label: string }) {
  const [hovered, setHovered] = useState<{ x: number; y: number; name: string; at: string; unitCost: number } | null>(null)
  // Drawn at the real pixel width, so labels keep their size on a phone.
  const [width, setWidth] = useState(DEFAULT_WIDTH)
  const measure = useCallback((element: HTMLDivElement | null) => {
    if (!element) {
      return undefined
    }
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(240, Math.round(entry.contentRect.width))))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const all = series.flatMap((line) => line.points)
  if (all.length < 2) {
    return null
  }
  const times = all.map((point) => Date.parse(point.at))
  const prices = all.map((point) => point.unitCost)
  const [minTime, maxTime] = [Math.min(...times), Math.max(...times)]
  const spread = Math.max(...prices) - Math.min(...prices) || Math.max(...prices) * 0.2
  const step = niceStep(spread / 3)
  const minPrice = Math.max(0, Math.floor((Math.min(...prices) - spread * 0.1) / step) * step)
  const maxPrice = Math.ceil((Math.max(...prices) + spread * 0.1) / step) * step
  const x = (at: string) =>
    MARGIN.left + ((Date.parse(at) - minTime) / (maxTime - minTime || 1)) * (width - MARGIN.left - MARGIN.right)
  const y = (price: number) =>
    HEIGHT - MARGIN.bottom - ((price - minPrice) / (maxPrice - minPrice)) * (HEIGHT - MARGIN.top - MARGIN.bottom)
  const ticks = Array.from({ length: Math.round((maxPrice - minPrice) / step) + 1 }, (_, index) => minPrice + step * index)
  const dots = series.flatMap((line) =>
    line.points.map((point) => ({ ...point, x: x(point.at), y: y(point.unitCost), name: line.name, color: line.color, id: line.id })),
  )

  const handleMove = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const px = ((event.clientX - box.left) / box.width) * width
    const py = ((event.clientY - box.top) / box.height) * HEIGHT
    setHovered(dots.reduce((best, dot) => (Math.hypot(dot.x - px, dot.y - py) < Math.hypot(best.x - px, best.y - py) ? dot : best)))
  }

  return (
    <figure className="flex flex-col gap-3">
      <figcaption className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {series.map((line) => (
          <span key={line.id} className="flex items-center gap-2 text-text-primary">
            <span className="h-0.5 w-5 rounded" style={{ backgroundColor: line.color }} aria-hidden />
            {line.name}
          </span>
        ))}
      </figcaption>
      <div ref={measure} className="relative">
        <svg
          viewBox={`0 0 ${width} ${HEIGHT}`}
          className="h-auto w-full touch-pan-y"
          role="img"
          aria-label={label}
          onPointerMove={handleMove}
          onPointerDown={handleMove}
          onPointerLeave={() => setHovered(null)}
        >
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={MARGIN.left} x2={width - MARGIN.right} y1={y(tick)} y2={y(tick)} stroke="#e2e8f0" />
              <text x={MARGIN.left - 8} y={y(tick) + 4} textAnchor="end" fontSize="12" fill="#64748b">
                {formatCurrency(Math.round(tick * 100) / 100)}
              </text>
            </g>
          ))}
          {[minTime, maxTime].map((time, index) => (
            <text
              key={index}
              x={index === 0 ? MARGIN.left : width - MARGIN.right}
              y={HEIGHT - 6}
              textAnchor={index === 0 ? 'start' : 'end'}
              fontSize="12"
              fill="#64748b"
            >
              {formatShortDate(new Date(time))}
            </text>
          ))}
          {hovered ? (
            <line x1={hovered.x} x2={hovered.x} y1={MARGIN.top} y2={HEIGHT - MARGIN.bottom} stroke="#94a3b8" strokeDasharray="3 3" />
          ) : null}
          {series.map((line) => (
            <polyline
              key={line.id}
              points={line.points.map((point) => `${x(point.at)},${y(point.unitCost)}`).join(' ')}
              fill="none"
              stroke={line.color}
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
          {dots.map((dot, index) => (
            <circle key={`${dot.id}-${index}`} cx={dot.x} cy={dot.y} r="4" fill={dot.color} stroke="#fff" strokeWidth="2" />
          ))}
        </svg>
        {hovered ? (
          <div
            className="pointer-events-none absolute top-0 rounded-xl border border-border bg-white px-3 py-2 text-sm shadow-lg"
            style={
              hovered.x > width / 2
                ? { right: `${100 - (hovered.x / width) * 100 + 2}%` }
                : { left: `${(hovered.x / width) * 100 + 2}%` }
            }
          >
            <p className="num font-semibold text-text-primary">{formatCurrency(hovered.unitCost)}</p>
            <p className="text-text-secondary">
              {hovered.name} · {formatShortDate(hovered.at)}
            </p>
          </div>
        ) : null}
      </div>
    </figure>
  )
}
