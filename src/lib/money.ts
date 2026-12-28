const eur = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' })
const eur0 = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })

export const formatMoney = (cents: number) => eur.format(cents / 100)
/** Sans centimes quand le montant est rond. */
export const formatShort = (cents: number) => (cents % 100 === 0 ? eur0 : eur).format(cents / 100)
export const formatRound = (cents: number) => eur0.format(Math.round(cents / 100))

export const MAX_CENTS = 100_000_000 // 1 million d'euros

/** Lit « 12,50 », « 12.5 », « 1 100 € »… et renvoie des centimes, ou null si illisible. */
export function parseMoney(input: string, allowNegative = false): number | null {
  const s = input.replace(/[\s\u00a0\u202f€]/g, '').replace(/−/g, '-').replace(',', '.')
  if (!/^-?(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(s)) return null
  const neg = s.startsWith('-')
  if (neg && !allowNegative) return null
  const [int, dec = ''] = s.replace('-', '').split('.')
  const cents = Number(int || 0) * 100 + Number(dec.padEnd(2, '0'))
  if (cents > MAX_CENTS) return null
  return neg ? -cents : cents
}
export const toInput = (cents: number) => (cents / 100).toFixed(cents % 100 === 0 ? 0 : 2).replace('.', ',')
export const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0)
