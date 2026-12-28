import { useEffect, useRef, useState, type ReactNode } from 'react'
import { formatDay, formatDayShort, formatMonth, formatMonthShort, type Day, type Month } from '../lib/dates'
import { formatMoney, formatRound } from '../lib/money'

function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(0)
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)))
    o.observe(ref.current!)
    return () => o.disconnect()
  }, [])
  return [ref, w] as const
}
/** Graduations rondes (1, 2, 2,5 ou 5 × 10ⁿ). */
function ticks(min: number, max: number, count = 4) {
  if (min === max) max = min + 10000
  const raw = (max - min) / count
  const p = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].find((m) => m * p >= raw)! * p
  const out: number[] = []
  for (let v = Math.floor(min / step) * step; v < max + step; v += step) out.push(v)
  return out
}
const H = 210, TOP = 12, BOTTOM = 26

function Tip({ x, w, children }: { x: number; w: number; children: ReactNode }) {
  const right = x > w / 2
  return (
    <div className="pointer-events-none absolute top-0 z-10 rounded-xl border border-line bg-surface px-3 py-2 text-xs whitespace-nowrap shadow-lg" style={right ? { right: w - x + 12 } : { left: x + 12 }}>
      {children}
    </div>
  )
}
function Figures({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <details className="mt-3 text-sm">
      <summary className="w-fit cursor-pointer rounded text-muted hover:text-ink">Voir les chiffres</summary>
      <div className="mt-2 max-h-56 overflow-auto">
        <table className="num w-full text-left">
          <thead><tr>{head.map((h, i) => <th key={h} className={`py-1 font-medium text-muted ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
          <tbody>{rows.map((r) => <tr key={r[0]} className="border-t border-line">{r.map((c, i) => <td key={i} className={`py-1 ${i ? 'text-right' : ''}`}>{c}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </details>
  )
}
const Grid = ({ ts, y, x0, w }: { ts: number[]; y: (v: number) => number; x0: number; w: number }) => (
  <>{ts.map((t) => (
    <g key={t}>
      <line x1={x0} x2={w} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'var(--muted)' : 'var(--line)'} strokeOpacity={t === 0 ? 0.6 : 1} />
      <text x={x0 - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--muted)" className="num">{formatRound(t)}</text>
    </g>
  ))}</>
)

export interface Point { key: Day | Month; cents: number }
const labelOf = (k: string, long = false) => (k.length === 7 ? (long ? formatMonth(k) : formatMonthShort(k)) : long ? formatDay(k) : formatDayShort(k))

/** Courbe unique ; la partie prévue est en pointillés, pour ne jamais la confondre avec le réel. */
export function LineChart({ points, projection = [], name }: { points: Point[]; projection?: Point[]; name: string }) {
  const [ref, w] = useWidth()
  const [hover, setHover] = useState<number | null>(null)
  const all = [...points, ...projection.slice(1)]
  const n = all.length
  const vals = all.map((p) => p.cents)
  const ts = ticks(Math.min(0, ...vals), Math.max(0, ...vals))
  const lo = ts[0], hi = ts[ts.length - 1]
  const x0 = 58, x1 = w - 8
  const x = (i: number) => (n === 1 ? (x0 + x1) / 2 : x0 + (i / (n - 1)) * (x1 - x0))
  const y = (v: number) => TOP + (1 - (v - lo) / (hi - lo)) * (H - TOP - BOTTOM)
  const path = (from: number, to: number) => all.slice(from, to).map((p, i) => `${i ? 'L' : 'M'}${x(from + i).toFixed(1)},${y(p.cents).toFixed(1)}`).join('')
  const last = points.length - 1
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor((x1 - x0) / 64))))
  const move = (cx: number) => { const r = ref.current!.getBoundingClientRect(); setHover(Math.max(0, Math.min(n - 1, Math.round(((cx - r.left - x0) / (x1 - x0)) * (n - 1))))) }
  return (
    <div>
      <div ref={ref} className="relative outline-offset-4" style={{ height: H }} tabIndex={0} role="img"
        aria-label={`${name}. Dernière valeur : ${formatMoney(points[last]?.cents ?? 0)}.${projection.length ? ` Prévision : ${formatMoney(projection.at(-1)!.cents)}.` : ''}`}
        onPointerMove={(e) => move(e.clientX)} onPointerDown={(e) => move(e.clientX)} onPointerLeave={() => setHover(null)} onBlur={() => setHover(null)}
        onKeyDown={(e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); setHover((h) => Math.max(0, Math.min(n - 1, (h ?? last) + d))) } }}>
        {w > 0 && n > 0 && (
          <svg width={w} height={H} className="block touch-pan-y">
            <Grid ts={ts} y={y} x0={x0} w={w} />
            {all.map((p, i) => i % every === 0 && x(i) < x1 - 14 || n === 1 ? <text key={p.key} x={x(i)} y={H - 6} fontSize="11" textAnchor={i === 0 && n > 1 ? 'start' : 'middle'} fill="var(--muted)">{labelOf(p.key)}</text> : null)}
            {points.length > 1 && <path d={`${path(0, points.length)}L${x(last)},${y(0)}L${x(0)},${y(0)}Z`} fill="var(--blue)" opacity=".09" />}
            <path d={path(0, points.length)} fill="none" stroke="var(--blue)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            {projection.length > 1 && <path d={path(last, n)} fill="none" stroke="var(--blue)" strokeWidth="2" strokeDasharray="2 6" strokeLinecap="round" />}
            {hover === null ? <circle cx={x(last)} cy={y(points[last].cents)} r="4.5" fill="var(--blue)" stroke="var(--surface)" strokeWidth="2" /> : (
              <><line x1={x(hover)} x2={x(hover)} y1={TOP} y2={H - BOTTOM} stroke="var(--muted)" strokeOpacity=".5" /><circle cx={x(hover)} cy={y(all[hover].cents)} r="4.5" fill="var(--blue)" stroke="var(--surface)" strokeWidth="2" /></>
            )}
          </svg>
        )}
        {hover !== null && all[hover] && <Tip x={x(hover)} w={w}><p className="num text-sm font-semibold">{formatMoney(all[hover].cents)}</p><p className="text-muted">{labelOf(all[hover].key, true)}{hover > last && ' (prévision)'}</p></Tip>}
      </div>
      <Figures head={['Date', 'Montant']} rows={all.map((p, i) => [labelOf(p.key, true) + (i > last ? ' (prévision)' : ''), formatMoney(p.cents)])} />
    </div>
  )
}

export function GroupedBars({ rows }: { rows: { month: Month; income: number; expense: number }[] }) {
  const [ref, w] = useWidth()
  const [hover, setHover] = useState<number | null>(null)
  const ts = ticks(0, Math.max(...rows.flatMap((r) => [r.income, r.expense]), 0))
  const hi = ts[ts.length - 1]
  const x0 = 58
  const band = (w - x0) / rows.length
  const bar = Math.min(22, band * 0.3)
  const y = (v: number) => TOP + (1 - v / hi) * (H - TOP - BOTTOM)
  const col = (x: number, v: number, fill: string) => {
    const h = H - BOTTOM - y(v), r = Math.min(4, h)
    return h > 0 && <path d={`M${x},${H - BOTTOM}v${-(h - r)}q0,${-r} ${r},${-r}h${bar - 2 * r}q${r},0 ${r},${r}v${h - r}z`} fill={fill} />
  }
  return (
    <div>
      <div className="mb-3 flex gap-4 text-sm text-muted">
        <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-sm bg-blue" />Revenus</span>
        <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-sm bg-orange" />Dépenses</span>
      </div>
      <div ref={ref} className="relative" style={{ height: H }} onPointerLeave={() => setHover(null)}>
        {w > 0 && (
          <svg width={w} height={H} className="block" role="img" aria-label="Revenus et dépenses par mois">
            <Grid ts={ts} y={y} x0={x0} w={w} />
            {rows.map((r, i) => {
              const c = x0 + band * (i + 0.5)
              return (
                <g key={r.month} onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)}>
                  <rect x={x0 + band * i} y={0} width={band} height={H} fill="var(--ink)" opacity={hover === i ? 0.05 : 0} />
                  {col(c - bar - 1, r.income, 'var(--blue)')}{col(c + 1, r.expense, 'var(--orange)')}
                  <text x={c} y={H - 6} fontSize="11" textAnchor="middle" fill="var(--muted)">{formatMonthShort(r.month)}</text>
                </g>
              )
            })}
          </svg>
        )}
        {hover !== null && rows[hover] && (
          <Tip x={x0 + band * (hover + 0.5)} w={w}>
            <p className="mb-1 text-muted">{formatMonth(rows[hover].month)}</p>
            <p className="num">Revenus <b>{formatMoney(rows[hover].income)}</b></p><p className="num">Dépenses <b>{formatMoney(rows[hover].expense)}</b></p>
            <p className="num">Différence <b>{formatMoney(rows[hover].income - rows[hover].expense)}</b></p>
          </Tip>
        )}
      </div>
      <Figures head={['Mois', 'Revenus', 'Dépenses']} rows={rows.map((r) => [formatMonth(r.month), formatMoney(r.income), formatMoney(r.expense)])} />
    </div>
  )
}

/** Barres horizontales : chaque ligne porte son nom et sa valeur, la couleur n'est jamais seule. */
export function HBars({ rows }: { rows: { key: string; label: ReactNode; cents: number; note?: string }[] }) {
  const max = Math.max(...rows.map((r) => r.cents), 1)
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.key}>
          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">{r.label}</span>
            <span className="num shrink-0 font-medium">{formatMoney(r.cents)}{r.note && <span className="ml-2 font-normal text-muted">{r.note}</span>}</span>
          </div>
          <div className="h-2"><div className="h-full rounded-r bg-orange" style={{ width: `${r.cents ? Math.max(1, (r.cents / max) * 100) : 0}%` }} /></div>
        </li>
      ))}
    </ul>
  )
}
