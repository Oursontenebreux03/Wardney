import { useState } from 'react'
import { budgetId, categoryId, SETTINGS_ID } from '../data/defaults'
import { sum } from '../domain/finance'
import { monthlyAmount } from '../domain/recurrence'
import { addMonthsToDay, isDay, monthOf, monthStart } from '../lib/dates'
import { formatMoney, parseMoney, toInput } from '../lib/money'
import { useApp, useBusy } from '../ui/context'
import { Button, Field, MoneyInput } from '../ui/kit'
import { Logo } from '../ui/Logo'
import { isInstalled, isIos } from '../ui/install'
import { ImportButton } from './SyncPage'

/** Répartition proposée du reste à vivre ; 20 % restent volontairement non attribués. */
const SPLIT: [slug: string, label: string, share: number][] = [['courses', 'Courses alimentaires', 0.5], ['transport', 'Transport', 0.1], ['loisirs', 'Loisirs', 0.1], ['restaurants', 'Restaurants', 0.1]]

export function Onboarding() {
  const { repo, today, data } = useApp()
  const [busy, run] = useBusy()
  const [step, setStep] = useState(0)
  const [balance, setBalance] = useState('')
  const [income, setIncome] = useState({ label: 'Salaire', amount: '', date: addMonthsToDay(monthStart(monthOf(today)), 1) })
  const [rent, setRent] = useState({ amount: '', date: addMonthsToDay(monthStart(monthOf(today)), 1) })
  const [budgets, setBudgets] = useState<Record<string, string>>({})

  const finish = () => repo.update('settings', SETTINGS_ID, { onboarded: true })
  const next = () => run(async () => {
    const amount = (v: string, what: string, neg = false) => { const c = parseMoney(v, neg); if (c === null) throw new Error(`${what} : indique un montant, par exemple 800.`); return c }
    if (step === 0) await repo.create('checkpoints', { date: today, balance_cents: amount(balance, 'Solde', true) })
    if (step === 1 || step === 2) {
      const inc = step === 1
      const cents = amount(inc ? income.amount : rent.amount, inc ? 'Revenu' : 'Loyer')
      const date = inc ? income.date : rent.date
      if (!cents) throw new Error('Le montant doit être supérieur à zéro. Sinon, passe cette étape.')
      if (!isDay(date)) throw new Error('Choisis une date.')
      await repo.create('recurring', { kind: inc ? 'income' : 'expense', label: inc ? income.label.trim() || 'Revenu' : 'Loyer', amount_cents: cents, category_id: inc ? null : categoryId('loyer'), frequency: 'monthly', start_date: date, end_date: null, active: true, skipped: [] })
      if (!inc) {
        const rest = sum(data.recurring.filter((r) => r.kind === 'income'), monthlyAmount) - cents
        if (rest > 0) setBudgets(Object.fromEntries(SPLIT.map(([slug, , p]) => [slug, toInput(Math.floor((rest * p) / 500) * 500)])))
      }
    }
    if (step === 3) {
      const start_month = monthStart(monthOf(today))
      for (const [slug, label] of SPLIT) {
        const c = budgets[slug] ? amount(budgets[slug], label) : 0
        if (c) await repo.create('budgets', { id: budgetId(categoryId(slug), start_month), category_id: categoryId(slug), start_month, amount_cents: c })
      }
      return finish()
    }
    setStep(step + 1)
  })
  const skip = () => (step === 3 ? run(finish) : setStep(step + 1))
  const total = Object.values(budgets).reduce((a, v) => a + (parseMoney(v) ?? 0), 0)
  const titles = ['Combien as-tu sur ton compte ?', 'Ton revenu principal', 'Ton loyer', 'Tes premiers budgets']
  const texts = [
    'Ouvre l’application de ta banque et recopie le solde affiché. Wardney ne te demandera jamais tes identifiants bancaires.',
    'Tu pourras ajouter une bourse ou les APL ensuite.',
    'Il sera mis de côté dans tes calculs avant même d’être débité.',
    'Un point de départ calculé sur ce qu’il te reste après le loyer. Ajuste librement.',
  ]
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <div className="flex items-center justify-between"><Logo /><span className="num text-sm text-muted">{step + 1} / 4</span></div>
      <h1 className="mt-6 text-3xl font-semibold tracking-tight">{titles[step]}</h1>
      <p className="mt-2 text-muted">{texts[step]}</p>
      <form key={step} className="enter mt-7 space-y-4 [&_.field]:border-line [&_.field]:bg-surface" onSubmit={(e) => { e.preventDefault(); void next() }}>
        {step === 0 && <Field label="Solde actuel">{(id) => <MoneyInput id={id} autoFocus value={balance} onValue={setBalance} />}</Field>}
        {step === 1 && <>
          <Field label="Nom">{(id) => <input id={id} className="field" maxLength={120} value={income.label} onChange={(e) => setIncome({ ...income, label: e.target.value })} />}</Field>
          <Field label="Montant par mois">{(id) => <MoneyInput id={id} autoFocus value={income.amount} onValue={(amount) => setIncome({ ...income, amount })} />}</Field>
          <Field label="Prochaine réception">{(id) => <input id={id} type="date" min={today} className="field" value={income.date} onChange={(e) => setIncome({ ...income, date: e.target.value })} />}</Field>
        </>}
        {step === 2 && <>
          <Field label="Montant par mois">{(id) => <MoneyInput id={id} autoFocus value={rent.amount} onValue={(amount) => setRent({ ...rent, amount })} />}</Field>
          <Field label="Prochain prélèvement">{(id) => <input id={id} type="date" min={today} className="field" value={rent.date} onChange={(e) => setRent({ ...rent, date: e.target.value })} />}</Field>
        </>}
        {step === 3 && <>
          <div className="grid grid-cols-2 gap-3">{SPLIT.map(([slug, label]) => <Field key={slug} label={label}>{(id) => <MoneyInput id={id} value={budgets[slug] ?? ''} onValue={(v) => setBudgets({ ...budgets, [slug]: v })} />}</Field>)}</div>
          <p className="num text-sm text-muted">Total : {formatMoney(total)} par mois. Garde une part non prévue pour les imprévus.</p>
        </>}
        <Button type="submit" className="w-full" disabled={busy}>{step === 3 ? 'C’est parti' : 'Continuer'}</Button>
        <Button variant="ghost" className="w-full text-muted" onClick={skip} disabled={busy}>Plus tard</Button>
      </form>
      {step === 0 && (
        <div className="mt-6 border-t border-line pt-5 text-sm text-muted">
          {isIos() && !isInstalled() && <p className="mb-4 rounded-xl bg-warning-soft p-3 text-ink">Sur iPhone, installe Wardney avant de commencer : dans Safari, touche Partager, puis « Sur l’écran d’accueil ». L’app installée garde ses propres données.</p>}
          <p className="mb-3">Tu utilises déjà Wardney sur un autre appareil ?</p>
          <ImportButton label="Importer une sauvegarde" className="w-full" />
          <p className="mt-4">Aucun compte à créer. Tes données restent sur cet appareil, sans être envoyées sur Internet. Wardney ne les chiffre pas : garde ton appareil verrouillé par un code.</p>
        </div>
      )}
    </main>
  )
}
