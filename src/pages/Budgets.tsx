import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { budgetId } from '../data/defaults'
import { budgetFor, budgetLines, sum, type BudgetLine } from '../domain/finance'
import { addMonths, formatMonth, monthOf, monthStart } from '../lib/dates'
import { formatMoney, parseMoney, percent, toInput } from '../lib/money'
import { useApp, useBusy, useFeedback } from '../ui/context'
import { Button, Card, cx, Field, IconBubble, LinkMore, MoneyInput, PageTitle, Pill, Progress, Sheet } from '../ui/kit'

export const budgetTone = (l: BudgetLine) => (l.left < 0 ? 'critical' : l.category.nature !== 'fixe' && l.pct >= 75 ? 'warning' : 'ink') as 'critical' | 'warning' | 'ink'

export function MonthNav({ month, onChange, max }: { month: string; onChange: (m: string) => void; max: string }) {
  return (
    <div className="flex items-center gap-1">
      <Button variant="ghost" className="size-11 px-0!" aria-label="Mois précédent" onClick={() => onChange(addMonths(month, -1))}><ChevronLeft size={20} /></Button>
      <span className="min-w-32 text-center font-medium first-letter:uppercase" aria-live="polite">{formatMonth(month)}</span>
      <Button variant="ghost" className="size-11 px-0!" aria-label="Mois suivant" disabled={month >= max} onClick={() => onChange(addMonths(month, 1))}><ChevronRight size={20} /></Button>
    </div>
  )
}

export function Budgets() {
  const { data, today, settings } = useApp()
  const current = monthOf(today)
  const [month, setMonth] = useState(current)
  const [edit, setEdit] = useState<BudgetLine | null>(null)
  const lines = useMemo(() => budgetLines(data, month), [data, month])
  const set = lines.filter((l) => l.budget > 0)
  const unset = lines.filter((l) => l.budget === 0)
  const total = sum(set, (l) => l.budget), spent = sum(set, (l) => l.spent)
  return (
    <>
      <PageTitle title="Budgets" text="Tes limites se renouvellent chaque mois. L’historique est conservé." action={<MonthNav month={month} onChange={setMonth} max={addMonths(current, 1)} />} />
      {set.length > 0 && (
        <Card className="mb-4">
          <div className="mb-4 grid grid-cols-3 gap-3">
            {([['Budget', total], ['Dépensé', spent], ['Restant', total - spent]] as const).map(([k, v]) => <div key={k}><p className="text-sm text-muted">{k}</p><p className={cx('num font-semibold tracking-tight sm:text-xl', v < 0 && 'text-critical')}>{formatMoney(v)}</p></div>)}
          </div>
          <Progress label="Budget total utilisé" value={percent(spent, total)} tone={spent > total ? 'critical' : 'ink'} />
          <p className="num mt-2 text-sm text-muted">{percent(spent, total)} % utilisé. Alertes à {[...settings.thresholds].sort((a, b) => a - b).map((t) => `${t} %`).join(', ')}. <a className="underline underline-offset-2" href="#/reglages">Modifier les seuils</a></p>
        </Card>
      )}
      <Card title={set.length ? 'Par catégorie' : 'Définis ton premier budget'}>
        {!set.length && <p className="-mt-2 mb-3 text-sm text-muted">Choisis une catégorie et fixe un maximum mensuel. Commence par les courses et les loisirs.</p>}
        <ul className="divide-y divide-line">
          {set.map((l) => (
            <li key={l.category.id}>
              <button type="button" onClick={() => setEdit(l)} className="-mx-2 w-[calc(100%+1rem)] rounded-xl px-2 py-3.5 text-left hover:bg-sunken/60">
                <span className="mb-2.5 flex items-center gap-3">
                  <IconBubble category={l.category} />
                  <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-x-2 font-medium">{l.category.name}{l.threshold !== null && (l.left < 0 ? <Pill tone="critical">Dépassé</Pill> : l.category.nature !== 'fixe' && <Pill tone={l.pct >= 75 ? 'warning' : 'neutral'}>Seuil {l.threshold} % atteint</Pill>)}</span>
                    <span className="num block text-sm text-muted">{formatMoney(l.spent)} sur {formatMoney(l.budget)}</span></span>
                  <span className="shrink-0 text-right"><span className={cx('num block font-semibold', l.left < 0 && 'text-critical')}>{formatMoney(l.left)}</span><span className="num text-sm text-muted">{l.pct} %</span></span>
                </span>
                <Progress label={`${l.category.name} : budget utilisé`} value={l.pct} tone={budgetTone(l)} />
              </button>
            </li>
          ))}
        </ul>
        {unset.length > 0 && <>
          {set.length > 0 && <h3 className="mt-5 mb-1 text-sm font-medium text-muted">Sans budget</h3>}
          <ul className="grid gap-x-6 sm:grid-cols-2">
            {unset.map((l) => <li key={l.category.id}><button type="button" onClick={() => setEdit(l)} className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-sunken"><IconBubble category={l.category} size={36} /><span className="min-w-0 flex-1 truncate">{l.category.name}{l.spent > 0 && <span className="num block text-sm text-muted">{formatMoney(l.spent)} dépensés</span>}</span><span className="text-sm font-medium text-muted">Définir</span></button></li>)}
          </ul>
        </>}
        <div className="mt-4"><LinkMore href="reglages">Gérer les catégories</LinkMore></div>
      </Card>
      {edit && <BudgetForm line={edit} month={month} onClose={() => setEdit(null)} />}
    </>
  )
}

function BudgetForm({ line, month, onClose }: { line: BudgetLine; month: string; onClose: () => void }) {
  const { data, repo } = useApp()
  const { toast } = useFeedback()
  const [busy, run] = useBusy()
  const [value, setValue] = useState(line.budget ? toInput(line.budget) : '')
  const past = [1, 2, 3].map((i) => budgetLines(data, addMonths(month, -i)).find((l) => l.category.id === line.category.id)!.spent).filter(Boolean)
  const avg = past.length ? Math.round(sum(past, (x) => x) / past.length) : 0
  const save = (cents: number | null) => run(async () => {
    if (cents === null) throw new Error('Indique un montant, par exemple 150.')
    const start_month = monthStart(month)
    if (cents !== budgetFor(data.budgets, line.category.id, month))
      await repo.create('budgets', { id: budgetId(line.category.id, start_month), category_id: line.category.id, start_month, amount_cents: cents })
    toast(cents ? 'Budget enregistré' : 'Budget retiré'); onClose()
  })
  return (
    <Sheet title={line.category.name} onClose={onClose} footer={<>{line.budget > 0 && <Button variant="danger" onClick={() => save(0)} disabled={busy}>Retirer</Button>}<Button className="flex-1" disabled={busy} onClick={() => save(parseMoney(value))}>Enregistrer</Button></>}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void save(parseMoney(value)) }}>
        <Field label="Budget mensuel" hint={`S’applique à partir de ${formatMonth(month)} et aux mois suivants. Les mois précédents ne changent pas.`}>{(id) => <MoneyInput id={id} data-autofocus value={value} onValue={setValue} />}</Field>
        {avg > 0 && <p className="text-sm text-muted">Tu as dépensé en moyenne <b className="num text-ink">{formatMoney(avg)}</b> par mois dans cette catégorie récemment.</p>}
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
