// Les dates métier sont des chaînes « AAAA-MM-JJ », sans heure ni fuseau.
export type Day = string
export type Month = string // « AAAA-MM »

const pad = (n: number) => String(n).padStart(2, '0')
const toUTC = (d: Day) => new Date(d.slice(0, 10) + 'T00:00:00Z')
const fromUTC = (d: Date): Day => d.toISOString().slice(0, 10)

export const today = (now = new Date()): Day =>
  `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
export const addDays = (d: Day, n: number): Day => {
  const x = toUTC(d)
  x.setUTCDate(x.getUTCDate() + n)
  return fromUTC(x)
}
export const diffDays = (from: Day, to: Day) => Math.round((toUTC(to).getTime() - toUTC(from).getTime()) / 864e5)
export const monthOf = (d: Day): Month => d.slice(0, 7)
export const dayOf = (d: Day) => Number(d.slice(8, 10))
export const daysInMonth = (m: Month) => {
  const [y, mo] = m.split('-').map(Number)
  return new Date(Date.UTC(y, mo, 0)).getUTCDate()
}
export const monthStart = (m: Month): Day => `${m}-01`
export const monthEnd = (m: Month): Day => `${m}-${pad(daysInMonth(m))}`
export const addMonths = (m: Month, n: number): Month => {
  const [y, mo] = m.split('-').map(Number)
  const x = new Date(Date.UTC(y, mo - 1 + n, 1))
  return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}`
}
/** Ajoute des mois en gardant le jour d'origine : le 31 devient le 28, 29 ou 30 si besoin. */
export const addMonthsToDay = (anchor: Day, n: number): Day => {
  const m = addMonths(monthOf(anchor), n)
  return `${m}-${pad(Math.min(dayOf(anchor), daysInMonth(m)))}`
}
/** 0 = lundi … 6 = dimanche */
export const weekday = (d: Day) => (toUTC(d).getUTCDay() + 6) % 7

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('fr-FR', { ...o, timeZone: 'UTC' })
const fShort = fmt({ day: 'numeric', month: 'short' })
const fDay = fmt({ day: 'numeric', month: 'long' })
const fLong = fmt({ day: 'numeric', month: 'long', year: 'numeric' })
const fWeek = fmt({ weekday: 'long', day: 'numeric', month: 'long' })
const fMonth = fmt({ month: 'long', year: 'numeric' })
const fMonthShort = fmt({ month: 'short' })
export const formatDay = (d: Day) => fDay.format(toUTC(d)).replace(/^1 /, '1er ')
/** Version abrégée, pour les graphiques. */
export const formatDayShort = (d: Day) => fShort.format(toUTC(d))
export const formatDayLong = (d: Day) => fLong.format(toUTC(d)).replace(/^1 /, '1er ')
export const formatMonth = (m: Month) => fMonth.format(toUTC(m + '-01'))
export const formatMonthShort = (m: Month) => fMonthShort.format(toUTC(m + '-01'))
export const formatRelative = (d: Day, ref: Day) => {
  const n = diffDays(ref, d)
  if (n === 0) return "Aujourd'hui"
  if (n === -1) return 'Hier'
  if (n === 1) return 'Demain'
  return d.slice(0, 4) === ref.slice(0, 4) ? fWeek.format(toUTC(d)) : fLong.format(toUTC(d))
}
export const isDay = (v: unknown): v is Day =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(toUTC(v).getTime()) && fromUTC(toUTC(v)) === v
