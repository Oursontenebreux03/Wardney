import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import type { TxKind } from '../domain/types'
import { goalSaved, latestCheckpoint } from '../domain/finance'
import { formatDayLong } from '../lib/dates'
import { formatMoney, parseMoney, toInput } from '../lib/money'
import { useApp, useBusy, useFeedback, type TxPreset } from './context'
import { Button, cx, Field, IconBubble, MoneyInput, Segmented, Sheet, Switch } from './kit'

const TITLES: Record<TxKind, string> = { expense: 'une dépense', income: 'un revenu', saving: 'un versement', withdrawal: 'un retrait' }

export function TxForm({ preset, onClose }: { preset: TxPreset; onClose: () => void }) {
  const { data, repo, today } = useApp()
  const { toast } = useFeedback()
  const [busy, run] = useBusy()
  const edit = !!preset.edit
  const [kind, setKind] = useState<TxKind>(preset.kind ?? 'expense')
  const [amount, setAmount] = useState(preset.amount_cents ? toInput(preset.amount_cents) : '')
  const [category, setCategory] = useState<string | null>(preset.category_id ?? null)
  const [description, setDescription] = useState(preset.description ?? '')
  const [date, setDate] = useState(preset.date ?? today)
  const [notes, setNotes] = useState(preset.notes ?? '')
  const [impulsive, setImpulsive] = useState(preset.impulsive ?? false)
  const [goal, setGoal] = useState(preset.goal_id ?? data.goals[0]?.id ?? '')
  const [more, setMore] = useState(edit)
  const [error, setError] = useState<string | null>(null)

  const saving = kind === 'saving' || kind === 'withdrawal'
  const cents = parseMoney(amount)
  const cp = latestCheckpoint(data.checkpoints)
  const twin = !edit && cents && data.transactions.some((t) => t.kind === kind && t.amount_cents === cents && t.date === date && (kind !== 'expense' || !category || t.category_id === category))
  const cats = [...data.categories].sort((a, b) => a.position - b.position)

  const save = () => run(async () => {
    if (!cents) return setError('Indique un montant, par exemple 12,50.')
    if (!date || date > today) return setError('La date ne peut pas être dans le futur. Pour une dépense à venir, utilise « Revenus et charges ».')
    const g = data.goals.find((x) => x.id === goal)
    if (saving && !g) return setError('Choisis un objectif d’épargne.')
    if (kind === 'withdrawal' && g) {
      const own = edit && preset.kind === 'withdrawal' && preset.goal_id === g.id ? preset.amount_cents ?? 0 : 0
      if (cents > goalSaved(g, data.transactions) + own) return setError(`Tu n’as que ${formatMoney(goalSaved(g, data.transactions) + own)} sur cet objectif.`)
    }
    const fields = {
      kind, amount_cents: cents, date, notes: notes.trim(), impulsive: kind === 'expense' && impulsive,
      description: description.trim() || (saving ? g!.name : ''),
      category_id: kind === 'expense' ? (category ?? data.categories.find((c) => c.slug === 'autres')?.id ?? null) : null,
      goal_id: saving ? goal : null,
    }
    if (edit) await repo.update('transactions', preset.id!, fields)
    else {
      const id = await repo.create('transactions', { recurring_id: preset.recurring_id ?? null, occurrence_date: preset.occurrence_date ?? null, ...(preset.id ? { id: preset.id } : {}), ...fields })
      if (preset.wishId) await repo.update('wishes', preset.wishId, { status: 'bought', decided_at: new Date().toISOString() })
      toast(`${formatMoney(cents)} enregistrés`, () => {
        void repo.remove('transactions', id)
        if (preset.wishId) void repo.update('wishes', preset.wishId, { status: 'waiting', decided_at: null })
      })
    }
    onClose()
  })
  const remove = () => run(async () => {
    await repo.remove('transactions', preset.id!)
    toast('Opération supprimée', () => void repo.restore('transactions', preset.id!))
    onClose()
  })

  return (
    <Sheet title={edit ? `Modifier ${TITLES[kind]}` : preset.recurring_id ? 'Confirmer l’opération' : saving ? (kind === 'saving' ? 'Mettre de côté' : 'Reprendre') : `Ajouter ${TITLES[kind]}`} onClose={onClose}
      footer={<>
        {edit && <Button variant="danger" onClick={remove} disabled={busy} aria-label="Supprimer"><Trash2 size={18} /></Button>}
        <Button className="flex-1" onClick={save} disabled={busy}>{edit ? 'Enregistrer' : preset.recurring_id ? 'C’est bien passé' : 'Ajouter'}</Button>
      </>}>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void save() }}>
        {!preset.recurring_id && !preset.wishId && (saving
          ? <Segmented label="Type" value={kind} onChange={setKind} options={[{ value: 'saving', label: 'Mettre de côté' }, { value: 'withdrawal', label: 'Reprendre' }]} />
          : <Segmented label="Type" value={kind} onChange={setKind} options={[{ value: 'expense', label: 'Dépense' }, { value: 'income', label: 'Revenu' }]} />)}
        <div>
          <label htmlFor="tx-amount" className="sr-only">Montant en euros</label>
          <div className="flex items-baseline justify-center gap-1">
            <input id="tx-amount" data-autofocus value={amount} onChange={(e) => { setAmount(e.target.value); setError(null) }} inputMode="decimal" autoComplete="off" placeholder="0" enterKeyHint="done"
              className="num bg-transparent text-right font-semibold tracking-tight outline-none placeholder:text-muted/50" style={{ fontSize: 48, width: `${Math.max(1, amount.length) * 0.62 + 0.3}em`, maxWidth: '75%' }} />
            <span className="text-3xl font-medium text-muted">€</span>
          </div>
          {error && <p role="alert" className="mt-2 text-center text-sm text-critical">{error}</p>}
          {twin && !error && <p className="mt-2 text-center text-sm text-warning">Une opération identique existe déjà à cette date.</p>}
        </div>
        {kind === 'expense' && (
          <div role="radiogroup" aria-label="Catégorie" className="grid grid-cols-4 gap-1.5">
            {cats.map((c) => (
              <button key={c.id} type="button" role="radio" aria-checked={category === c.id} onClick={() => setCategory(c.id)}
                className={cx('flex min-w-0 flex-col items-center gap-1.5 rounded-2xl border px-1 py-2.5 text-xs transition', category === c.id ? 'border-ink bg-sunken font-medium' : 'border-transparent hover:bg-sunken')}>
                <IconBubble category={c} size={36} /><span className="w-full truncate text-center">{c.name.split(' ')[0]}</span>
              </button>
            ))}
          </div>
        )}
        {saving && <Field label="Objectif">{(id) => <select id={id} className="field" value={goal} onChange={(e) => setGoal(e.target.value)}>{data.goals.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>}</Field>}
        <Field label="Description (facultatif)">{(id) => <input id={id} className="field" maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={kind === 'income' ? 'Salaire, bourse…' : kind === 'expense' ? 'Où, quoi ?' : ''} />}</Field>
        {!more ? <Button variant="ghost" className="w-full text-muted" onClick={() => setMore(true)}>Date, notes{kind === 'expense' && ', achat impulsif'}</Button> : <>
          <Field label="Date" hint={cp && date < cp.date ? `Antérieure à ton solde saisi pour le ${formatDayLong(cp.date)} : elle comptera dans tes dépenses, mais ton solde ne changera pas.` : undefined}>
            {(id) => <input id={id} type="date" className="field" max={today} value={date} onChange={(e) => { setDate(e.target.value); setError(null) }} />}
          </Field>
          <Field label="Notes">{(id) => <textarea id={id} className="field" rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
          {kind === 'expense' && <Switch checked={impulsive} onChange={setImpulsive} label="Achat impulsif" hint="Pour repérer tes habitudes dans les statistiques." />}
        </>}
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}

export function BalanceForm({ onClose }: { onClose: () => void }) {
  const { snap, repo, today } = useApp()
  const { toast } = useFeedback()
  const [busy, run] = useBusy()
  const [value, setValue] = useState('')
  const cents = parseMoney(value, true)
  const gap = cents !== null && snap.balance !== null ? cents - snap.balance : 0
  const save = () => run(async () => {
    if (cents === null) throw new Error('Indique le solde affiché par ta banque, par exemple 342,18.')
    await repo.create('checkpoints', { date: today, balance_cents: cents })
    toast('Solde mis à jour'); onClose()
  })
  return (
    <Sheet title="Actualiser mon solde" onClose={onClose} footer={<Button className="flex-1" onClick={save} disabled={busy}>Enregistrer</Button>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <Field label="Solde affiché par ta banque maintenant" hint="Recopie simplement le montant. Wardney ne se connecte jamais à ta banque.">
          {(id) => <MoneyInput id={id} data-autofocus value={value} onValue={setValue} />}
        </Field>
        {snap.balance !== null && <p className="text-sm text-muted">Solde calculé par Wardney : <b className="num text-ink">{formatMoney(snap.balance)}</b></p>}
        {gap !== 0 && <p className="rounded-xl bg-warning-soft p-3 text-sm text-warning">{gap < 0 ? `${formatMoney(-gap)} de moins que prévu : tu as peut-être oublié des dépenses. Tu peux les ajouter d’abord, ou corriger directement.` : `${formatMoney(gap)} de plus que prévu : un revenu n’a peut-être pas été noté, ou une dépense n’est pas encore débitée.`}</p>}
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
