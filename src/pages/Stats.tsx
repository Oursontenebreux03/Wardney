import { useMemo, useState } from 'react'
import { Lightbulb } from 'lucide-react'
import { expenses, inMonth, isVariable, sum } from '../domain/finance'
import { monthlyAmount } from '../domain/recurrence'
import { byCategory, byWeekday, habits, monthlyRows, previousAtSameDay, tips, WEEKDAYS } from '../domain/stats'
import { addDays, addMonths, formatMonth, monthEnd, monthOf } from '../lib/dates'
import { formatMoney, percent } from '../lib/money'
import { GroupedBars, HBars, LineChart } from '../ui/charts'
import { useApp } from '../ui/context'
import { Card, cx, Empty, LinkMore, PageTitle } from '../ui/kit'
import { MonthNav } from './Budgets'

export function Stats() {
  const { data, snap, today, cats } = useApp()
  const current = monthOf(today)
  const [month, setMonth] = useState(current)
  const v = useMemo(() => {
    const list = expenses(inMonth(data.transactions, month))
    const end = month === current ? today : monthEnd(month)
    const from = addDays(end, -89)
    const imp = list.filter((t) => t.impulsive)
    const variable = list.filter((t) => isVariable(t, cats))
    return {
      total: sum(list, (t) => t.amount_cents), slices: byCategory(data, month), before: byCategory(data, addMonths(month, -1)), prev: previousAtSameDay(data, snap, month),
      imp, impTotal: sum(imp, (t) => t.amount_cents), avg: variable.length ? Math.round(sum(variable, (t) => t.amount_cents) / variable.length) : 0, count: variable.length,
      week: byWeekday(data, from, end), habits: habits(data, from, end), tips: tips(data, snap, month), rows: monthlyRows(data, month, 6, today),
    }
  }, [data, snap, today, month, current, cats])
  const rec = data.recurring.filter((r) => r.active && r.kind === 'expense').sort((a, b) => monthlyAmount(b) - monthlyAmount(a))
  const delta = v.total - v.prev.cents
  const weekMax = Math.max(...v.week)

  return (
    <>
      <PageTitle title="Statistiques" text="Où part ton argent, et quoi changer." action={<MonthNav month={month} onChange={setMonth} max={current} />} />
      {v.tips.length > 0 && <div className="mb-4 grid gap-3 sm:grid-cols-2">{v.tips.slice(0, 4).map((t) => <section key={t.title} className="card flex gap-3 p-4"><Lightbulb size={20} className="mt-0.5 shrink-0 text-warning" aria-hidden /><div><h2 className="font-semibold">{t.title}</h2><p className="mt-0.5 text-sm text-muted">{t.text}</p></div></section>)}</div>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Dépenses du mois">
          <p className="num text-3xl font-semibold tracking-tight">{formatMoney(v.total)}</p>
          {v.prev.hasData && <p className="mt-1 text-sm text-muted"><b className={cx('num', delta > 0 ? 'text-critical' : 'text-good')}>{delta > 0 ? '+' : '−'}{formatMoney(Math.abs(delta))}</b> par rapport à {formatMonth(addMonths(month, -1))}{month === current && ', à la même date'}.</p>}
          <dl className="num mt-5 grid grid-cols-2 gap-4 border-t border-line pt-4 text-sm">
            <div><dt className="text-muted">Achats courants</dt><dd className="font-semibold">{v.count}</dd></div><div><dt className="text-muted">Panier moyen</dt><dd className="font-semibold">{formatMoney(v.avg)}</dd></div>
            <div><dt className="text-muted">Achats impulsifs</dt><dd className="font-semibold">{v.imp.length}, soit {formatMoney(v.impTotal)}</dd></div><div><dt className="text-muted">Part impulsive</dt><dd className="font-semibold">{percent(v.impTotal, v.total)} %</dd></div>
          </dl>
        </Card>
        <Card title="Par catégorie">
          {v.slices.length ? <HBars rows={v.slices.map((s) => {
            const b = v.before.find((x) => x.category?.id === s.category?.id)?.cents ?? 0
            return { key: s.category?.id ?? '-', label: s.category?.name ?? 'Sans catégorie', cents: s.cents, note: `${percent(s.cents, v.total)} %${month !== current && b ? `, ${s.cents >= b ? '+' : '−'}${percent(Math.abs(s.cents - b), b)} % vs mois préc.` : ''}` }
          })} /> : <Empty title="Aucune dépense ce mois-ci" text={`Rien n’est enregistré pour ${formatMonth(month)}.`} />}
        </Card>
        <Card title="Mois par mois">{v.rows.some((r) => r.income || r.expense) ? <GroupedBars rows={v.rows} /> : <Empty title="Pas encore de comparaison" text="Reviens après quelques opérations." />}</Card>
        <Card title="Solde en fin de mois">{v.rows.some((r) => r.endBalance !== null) ? <LineChart name="Solde en fin de mois" points={v.rows.filter((r) => r.endBalance !== null).map((r) => ({ key: r.month, cents: r.endBalance! }))} /> : <Empty title="Solde inconnu" text="Saisis ton solde sur l’accueil." />}</Card>
        <Card title="Quand tu dépenses">
          <p className="-mt-2 mb-4 text-sm text-muted">Achats courants sur 90 jours, hors charges fixes.</p>
          {weekMax ? <HBars rows={v.week.map((c, i) => ({ key: WEEKDAYS[i], label: WEEKDAYS[i], cents: c }))} /> : <Empty title="Pas assez de données" text="Aucun achat courant sur cette période." />}
        </Card>
        <Card title="Tes habitudes">
          <p className="-mt-2 mb-3 text-sm text-muted">Descriptions qui reviennent sur 90 jours.</p>
          {v.habits.length ? <ul className="divide-y divide-line">{v.habits.map((h) => <li key={h.label} className="flex justify-between gap-3 py-2.5"><span className="min-w-0 truncate">{h.label} <span className="text-muted">× {h.count}</span></span><span className="num font-medium">{formatMoney(h.cents)}</span></li>)}</ul> : <Empty title="Rien de récurrent" text="Ajoute une description à tes achats, par exemple le nom du magasin, pour repérer tes habitudes." />}
        </Card>
        <Card title="Charges fixes" action={<LinkMore href="recurrent">Gérer</LinkMore>} className="lg:col-span-2">
          {rec.length ? <><HBars rows={rec.map((r) => ({ key: r.id, label: r.label, cents: monthlyAmount(r) }))} /><p className="num mt-4 text-sm text-muted">Total prévu : {formatMoney(sum(rec, monthlyAmount))} par mois, {formatMoney(sum(rec, monthlyAmount) * 12)} par an.</p></> : <p className="text-sm text-muted">Aucune charge fixe enregistrée.</p>}
        </Card>
      </div>
    </>
  )
}
