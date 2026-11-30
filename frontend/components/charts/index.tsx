'use client'

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { fmt, shortDate, signed } from '../../lib/format'
import { RANKS, rankColor, rankFor } from '../../lib/ranks'

/** Container width in px, so the SVG renders 1:1 and labels stay 10.5px. */
function useWidth(fallback = 720) {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(fallback)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => setW(Math.max(280, Math.round(el.clientWidth)))
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

type Tip = { x: number; y: number; title: ReactNode; body?: ReactNode } | null

function Tooltip({ tip }: { tip: Tip }) {
  if (!tip) return null
  return (
    <div className="chart-tooltip" style={{ left: tip.x, top: tip.y }}>
      <strong>{tip.title}</strong>
      {tip.body && <span>{tip.body}</span>}
    </div>
  )
}

function niceTicks(min: number, max: number, count = 4) {
  const span = Math.max(1, max - min)
  const step0 = span / count
  const mag = 10 ** Math.floor(Math.log10(step0))
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= step0) ?? step0
  const lo = Math.floor(min / step) * step
  const hi = Math.ceil(max / step) * step
  const ticks: number[] = []
  for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(Math.round(v))
  return ticks
}

export function TableView({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <details className="chart-table">
      <summary>View as table</summary>
      <div className="table-wrap" style={{ maxHeight: 260, overflowY: 'auto', marginTop: 8 }}>
        <table className="data">
          <thead><tr>{head.map((h, i) => <th key={h} className={i > 0 ? 'num' : ''}>{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={j > 0 ? 'num' : ''}>{c}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </details>
  )
}

// ---------------------------------------------------------------------------
// Rating history: single series line over Codeforces rank bands
// ---------------------------------------------------------------------------
export function RatingChart({ points, target }: {
  points: { date: string; rating: number; delta: number; contest_name: string }[]
  target?: number | null
}) {
  const [wrap, W] = useWidth()
  const H = 240, L = 40, R = 12, T = 12, B = 24
  const [hover, setHover] = useState<number | null>(null)

  const { x, y, yTicks, min, max } = useMemo(() => {
    const ratings = points.map(p => p.rating).concat(target ? [target] : [])
    const min = Math.max(0, Math.floor((Math.min(...ratings) - 100) / 100) * 100)
    const max = Math.ceil((Math.max(...ratings) + 100) / 100) * 100
    const t0 = new Date(points[0].date).getTime()
    const t1 = Math.max(t0 + 1, new Date(points[points.length - 1].date).getTime())
    return {
      x: (d: string) => L + ((new Date(d).getTime() - t0) / (t1 - t0)) * (W - L - R),
      y: (r: number) => T + (1 - (r - min) / (max - min)) * (H - T - B),
      yTicks: niceTicks(min, max, 4).filter(v => v >= min && v <= max),
      min, max,
    }
  }, [points, target, W])

  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p.rating).toFixed(1)}`).join('')
  const area = `${path}L${x(points[points.length - 1].date)},${H - B}L${x(points[0].date)},${H - B}Z`

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - box.left) / box.width) * W
    let best = 0
    points.forEach((p, i) => { if (Math.abs(x(p.date) - px) < Math.abs(x(points[best].date) - px)) best = i })
    setHover(best)
  }

  const hp = hover != null ? points[hover] : null
  const scale = 1
  const tip: Tip = hp ? {
    x: x(hp.date) * scale, y: y(hp.rating) * scale,
    title: <>{hp.rating} <small style={{ color: hp.delta >= 0 ? 'var(--good)' : 'var(--bad)' }}>{signed(hp.delta)}</small></>,
    body: <>{hp.contest_name.length > 42 ? hp.contest_name.slice(0, 40) + '…' : hp.contest_name} · {shortDate(hp.date, { month: 'short', day: 'numeric', year: 'numeric' })}</>,
  } : null

  return (
    <div className="chart" ref={wrap}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Contest rating history, ${points.length} contests, latest ${points[points.length - 1].rating}`}
        onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        {RANKS.map((r, i) => {
          const lo = Math.max(r.min, min), hi = Math.min(RANKS[i + 1]?.min ?? 5000, max)
          if (hi <= lo) return null
          return <rect key={r.key} x={L} width={W - L - R} y={y(hi)} height={y(lo) - y(hi)} fill={`var(--rank-${r.key})`} opacity={0.06} />
        })}
        {yTicks.map(v => (
          <g key={v}>
            <line className="grid-line" x1={L} x2={W - R} y1={y(v)} y2={y(v)} />
            <text x={L - 8} y={y(v) + 3.5} textAnchor="end" className="tnum">{v}</text>
          </g>
        ))}
        {target && target >= min && target <= max && (
          <g>
            <line x1={L} x2={W - R} y1={y(target)} y2={y(target)} stroke="var(--accent)" strokeWidth={1} strokeDasharray="4 4" opacity={0.7} />
            <text x={W - R} y={y(target) - 5} textAnchor="end" style={{ fill: 'var(--accent-strong)' }}>Goal {target}</text>
          </g>
        )}
        <path className="series-area" d={area} />
        <path className="series-line" d={path} />
        {hp && <line className="crosshair" x1={x(hp.date)} x2={x(hp.date)} y1={T} y2={H - B} />}
        {(hp ? [hp] : [points[points.length - 1]]).map(p => (
          <circle key={p.date + p.rating} className="dot-mark" cx={x(p.date)} cy={y(p.rating)} r={4.5} style={{ fill: rankColor(p.rating) }} />
        ))}
        <text x={L} y={H - 6}>{shortDate(points[0].date, { month: 'short', year: 'numeric' })}</text>
        <text x={W - R} y={H - 6} textAnchor="end">{shortDate(points[points.length - 1].date, { month: 'short', year: 'numeric' })}</text>
      </svg>
      <Tooltip tip={tip} />
      <TableView head={['Contest', 'Date', 'Rating', 'Change']}
        rows={[...points].reverse().map(p => [p.contest_name, p.date, p.rating, signed(p.delta)])} />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Column chart (single series; optional per-bar colour for semantic encodings)
// ---------------------------------------------------------------------------
export function ColumnChart({ data, label, valueLabel, height = 180, colorFor, highlightLast }: {
  data: { key: string; label: string; value: number; detail?: string }[]
  label: string
  valueLabel: string
  height?: number
  colorFor?: (i: number) => string | undefined
  highlightLast?: boolean
}) {
  const [wrap, W] = useWidth()
  const H = height, L = 32, R = 4, T = 10, B = 22
  const [hover, setHover] = useState<number | null>(null)
  const max = Math.max(1, ...data.map(d => d.value))
  const ticks = niceTicks(0, max, 3)
  const top = ticks[ticks.length - 1]
  const slot = (W - L - R) / data.length
  const bw = Math.min(24, slot * 0.7)
  const y = (v: number) => T + (1 - v / top) * (H - T - B)
  const every = Math.ceil(data.length / Math.max(2, Math.floor(W / 70)))
  const scale = 1
  const hd = hover != null ? data[hover] : null

  return (
    <div className="chart" ref={wrap}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        {ticks.map(v => (
          <g key={v}>
            <line className={v === 0 ? 'axis-line' : 'grid-line'} x1={L} x2={W - R} y1={y(v)} y2={y(v)} />
            <text x={L - 8} y={y(v) + 3.5} textAnchor="end" className="tnum">{v}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = L + slot * i + slot / 2
          const h = Math.max(0, y(0) - y(d.value))
          const r = Math.min(4, h)
          const color = colorFor?.(i)
          const dim = highlightLast && i !== data.length - 1
          return (
            <g key={d.key} className="bar-group" tabIndex={0} aria-label={`${d.label}: ${d.value} ${valueLabel}`}
              onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}>
              <rect className="bar-hit" x={L + slot * i} width={slot} y={T} height={H - T - B} />
              {h > 0 && (
                <path className="bar" style={{ ...(color ? { fill: color } : {}), opacity: dim ? 0.55 : undefined }}
                  d={`M${cx - bw / 2},${y(0)}V${y(d.value) + r}Q${cx - bw / 2},${y(d.value)} ${cx - bw / 2 + r},${y(d.value)}H${cx + bw / 2 - r}Q${cx + bw / 2},${y(d.value)} ${cx + bw / 2},${y(d.value) + r}V${y(0)}Z`} />
              )}
              {i % every === 0 && <text x={cx} y={H - 6} textAnchor="middle">{d.label}</text>}
            </g>
          )
        })}
      </svg>
      {hd && hover != null && (
        <Tooltip tip={{ x: (L + slot * hover + slot / 2) * scale, y: y(hd.value) * scale, title: `${fmt(hd.value)} ${valueLabel}`, body: hd.detail ?? hd.label }} />
      )}
      <TableView head={['Bucket', valueLabel]} rows={data.map(d => [d.detail ?? d.label, d.value])} />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Contribution heatmap (sequential, one hue)
// ---------------------------------------------------------------------------
export function Heatmap({ days }: { days: { date: string; solved: number; submissions: number }[] }) {
  const wrap = useRef<HTMLDivElement>(null)
  const [tip, setTip] = useState<Tip>(null)
  const first = new Date(days[0].date + 'T00:00:00Z')
  const pad = (first.getUTCDay() + 6) % 7 // Monday-first rows
  const cells: ({ date: string; solved: number; submissions: number } | null)[] = [...Array(pad).fill(null), ...days]
  const cols: typeof cells[] = []
  for (let i = 0; i < cells.length; i += 7) cols.push(cells.slice(i, i + 7))
  const max = Math.max(1, ...days.map(d => d.solved))
  const level = (n: number) => (n === 0 ? 0 : Math.min(4, Math.ceil((n / max) * 4)))
  const total = days.reduce((s, d) => s + d.solved, 0)
  const active = days.filter(d => d.solved > 0).length

  function show(e: React.SyntheticEvent<HTMLElement>, d: { date: string; solved: number; submissions: number }) {
    const box = wrap.current!.getBoundingClientRect()
    const r = e.currentTarget.getBoundingClientRect()
    setTip({
      x: r.left - box.left + r.width / 2, y: r.top - box.top,
      title: `${d.solved} solved`, body: `${shortDate(d.date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })} · ${d.submissions} submissions`,
    })
  }

  return (
    <div className="chart" ref={wrap}>
      <div className="heatmap" role="img" aria-label={`${total} problems solved on ${active} days in the last year`}>
        {cols.map((col, ci) => (
          <div className="heat-col" key={ci}>
            {col.map((d, ri) => d
              ? <span key={d.date} className="heat-cell" data-l={level(d.solved)} tabIndex={-1}
                  onPointerEnter={e => show(e, d)} onPointerLeave={() => setTip(null)} />
              : <span key={`pad-${ri}`} className="heat-cell future" />)}
          </div>
        ))}
      </div>
      <Tooltip tip={tip} />
      <div className="row-between" style={{ marginTop: 8 }}>
        <span className="faint" style={{ fontSize: 12 }}>{fmt(total)} solved · {active} active days</span>
        <div className="heat-legend">Less {[0, 1, 2, 3, 4].map(l => <span key={l} className="heat-cell" data-l={l} />)} More</div>
      </div>
      <TableView head={['Date', 'Solved', 'Submissions']}
        rows={days.filter(d => d.submissions > 0).reverse().map(d => [d.date, d.solved, d.submissions])} />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Horizontal bars (topic mastery etc.)
// ---------------------------------------------------------------------------
export function HBars({ rows, max = 100, format = (v: number) => `${v}` }: {
  rows: { key: string; label: ReactNode; value: number; note?: ReactNode; color?: string }[]
  max?: number
  format?: (v: number) => string
}) {
  return (
    <div role="list">
      {rows.map(r => (
        <div className="hbar-row" key={r.key} role="listitem">
          <span className="hbar-label">{r.label}</span>
          <div className="hbar-track"><span className="hbar-fill" style={{ width: `${Math.min(100, (r.value / max) * 100)}%`, ...(r.color ? { background: r.color } : {}) }} /></div>
          <span className="hbar-value">{r.note ?? format(r.value)}</span>
        </div>
      ))}
    </div>
  )
}

export function difficultyColor(rating: number | null) {
  return rating == null ? 'var(--text-3)' : `var(--rank-${rankFor(rating).key})`
}
