import { useMemo, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { goalSaved, savingCapacity, sum } from '../domain/finance'
import { monthlyAmount } from '../domain/recurrence'
import type { Goal } from '../domain/types'
import { diffDays, formatDayLong } from '../lib/dates'
import { formatMoney, formatShort, parseMoney, percent, toInput } from '../lib/money'
import { useApp, useBusy, useFeedback } from '../ui/context'
import { Button, Card, Empty, Field, MoneyInput, PageTitle, Pill, Progress, Sheet } from '../ui/kit'

export function Savings() {
  const { data, snap, today, openTx } = useApp()
  const [edit, setEdit] = useState<Partial<Goal> | null>(null)
  const cap = useMemo(() => savingCapacity(data, snap), [data, snap])
  const fixed = sum(data.recurring.filter((r) => r.active && r.kind === 'expense'), monthlyAmount)
  // Paliers progressifs : le premier est volontairement facile à atteindre.
  const steps = [{ name: 'Premier matelas', cents: 5000 }, { name: 'Petits imprévus', cents: 15000 }, { name: 'Réserve de secours', cents: 30000 }, ...(fixed > 30000 ? [{ name: 'Un mois de charges', cents: Math.ceil(fixed / 5000) * 5000 }] : [])]
  const next = steps.find((s) => s.cents > snap.savedTotal)
  return (
    <>
      <PageTitle title="Épargne" text="Petit à petit, sans toucher à l’essentiel." action={<Button onClick={() => setEdit({})}><Plus size={18} />Nouvel objectif</Button>} />
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {data.goals.length === 0 && <Card><Empty title="Aucun objectif" text="Un but précis aide à tenir. Commence petit, puis augmente." action={next && <Button onClick={() => setEdit({ name: next.name, target_cents: next.cents })}>Commencer par {formatShort(next.cents)}</Button>} /></Card>}
          {[...data.goals].sort((a, b) => a.created_at.localeCompare(b.created_at)).map((g) => {
            const saved = goalSaved(g, data.transactions)
            const left = Math.max(0, g.target_cents - saved)
            const pct = percent(saved, g.target_cents)
            const days = g.target_date ? diffDays(today, g.target_date) : null
            const perMonth = days && days > 0 ? Math.ceil(left / Math.max(1, days / 30.44)) : null
            return (
              <Card key={g.id}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0"><h2 className="truncate text-lg font-semibold tracking-tight">{g.name}</h2><p className="flex flex-wrap gap-x-2 text-sm text-muted">{g.target_date ? `Pour le ${formatDayLong(g.target_date)}` : 'Sans date limite'}</p></div>
                  {left === 0 ? <Pill tone="good">Atteint</Pill> : <Button variant="ghost" className="min-h-10! px-3! text-sm" onClick={() => setEdit(g)}>Modifier</Button>}
                </div>
                <p className="num mt-3 mb-2 flex items-baseline justify-between gap-2"><span><b className="text-2xl font-semibold tracking-tight">{formatMoney(saved)}</b> <span className="text-muted">sur {formatMoney(g.target_cents)}</span></span><span className="text-muted">{pct} %</span></p>
                <Progress value={pct} tone={left === 0 ? 'good' : 'ink'} label={`Progression de ${g.name}`} />
                {perMonth !== null && left > 0 && (
                  <p className="mt-3 text-sm text-muted">
                    Il faudrait environ <b className="num text-ink">{formatMoney(Math.min(left, perMonth))}</b> par mois.
                    {cap.known && perMonth > cap.monthly && <span className="text-warning"> C’est plus que ce que tu peux mettre de côté sans risque aujourd’hui ({formatShort(cap.monthly)}). Repousser la date serait plus réaliste.</span>}
                  </p>
                )}
                {days !== null && days <= 0 && left > 0 && <p className="mt-3 text-sm text-warning">La date est passée. Choisis-en une nouvelle, sans te mettre la pression.</p>}
                <div className="mt-4 flex gap-2">
                  <Button variant="soft" className="flex-1" onClick={() => openTx({ kind: 'saving', goal_id: g.id })}>Mettre de côté</Button>
                  {saved > 0 && <Button variant="ghost" onClick={() => openTx({ kind: 'withdrawal', goal_id: g.id })}>Reprendre</Button>}
                  {left === 0 && <Button variant="ghost" onClick={() => setEdit(g)}>Modifier</Button>}
                </div>
              </Card>
            )
          })}
        </div>
        <div className="space-y-4">
          <Card title="Total épargné"><p className="num text-3xl font-semibold tracking-tight">{formatMoney(snap.savedTotal)}</p>{next && data.goals.length > 0 && <p className="mt-2 text-sm text-muted">Prochain palier conseillé : {next.name.toLowerCase()}, {formatShort(next.cents)}.</p>}</Card>
          <Card title="Combien mettre de côté ?">
            {snap.available === null ? <p className="text-sm text-muted">Saisis ton solde sur l’accueil pour obtenir une estimation.</p>
              : cap.safeNow < 500 ? <p className="text-sm">Pas maintenant. Ton argent disponible doit d’abord couvrir tes charges et tes besoins essentiels. Ce n’est pas un échec : on refait le point après ton prochain revenu.</p>
              : <>
                <p className="text-sm">Aujourd’hui, évite de dépasser <b className="num">{formatMoney(cap.safeNow)}</b> : tes charges et besoins essentiels sont déjà retirés de ce montant, et une réserve reste sur ton compte en cas d’imprévu.</p>
                {cap.known && <p className="mt-3 text-sm text-muted">{cap.monthly > 0 ? <>Un rythme prudent serait d’environ <b className="num text-ink">{formatShort(cap.monthly)} par mois</b>.</> : 'Sur un mois type, tes revenus sont entièrement utilisés. Regarde d’abord les conseils dans Statistiques.'}</p>}
              </>}
            <p className="mt-3 text-xs text-muted">Estimation, pas une garantie.</p>
          </Card>
        </div>
      </div>
      {edit && <GoalForm initial={edit} onClose={() => setEdit(null)} />}
    </>
  )
}

function GoalForm({ initial, onClose }: { initial: Partial<Goal>; onClose: () => void }) {
  const { repo, today, data } = useApp()
  const { toast, ask } = useFeedback()
  const [busy, run] = useBusy()
  const [name, setName] = useState(initial.name ?? '')
  const [target, setTarget] = useState(initial.target_cents ? toInput(initial.target_cents) : '')
  const [already, setAlready] = useState(initial.initial_cents ? toInput(initial.initial_cents) : '')
  const [date, setDate] = useState(initial.target_date ?? '')
  const save = () => run(async () => {
    const t = parseMoney(target), a = already ? parseMoney(already) : 0
    if (!name.trim()) throw new Error('Donne un nom à ton objectif.')
    if (!t) throw new Error('Indique un montant cible, par exemple 150.')
    if (a === null) throw new Error('Le montant déjà épargné est illisible.')
    const f = { name: name.trim(), target_cents: t, initial_cents: a, target_date: date || null }
    if (initial.id) await repo.update('goals', initial.id, f)
    else await repo.create('goals', f)
    toast('Objectif enregistré'); onClose()
  })
  const remove = async () => {
    const saved = goalSaved(initial as Goal, data.transactions)
    if (!(await ask({ title: 'Supprimer cet objectif ?', text: saved > 0 ? `Les versements déjà notés restent dans ton historique et ton épargne totale. Pour remettre cet argent sur ton compte, utilise d’abord « Reprendre ».` : 'Il disparaîtra de tous tes appareils.', confirm: 'Supprimer', danger: true }))) return
    await run(async () => { await repo.remove('goals', initial.id!); toast('Objectif supprimé', () => void repo.restore('goals', initial.id!)); onClose() })
  }
  return (
    <Sheet title={initial.id ? 'Modifier l’objectif' : 'Nouvel objectif'} onClose={onClose} footer={<>{initial.id && <Button variant="danger" onClick={remove} disabled={busy} aria-label="Supprimer"><Trash2 size={18} /></Button>}<Button className="flex-1" onClick={save} disabled={busy}>Enregistrer</Button></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <Field label="Objectif">{(id) => <input id={id} data-autofocus className="field" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Permis, voyage, imprévus…" />}</Field>
        <Field label="Montant cible">{(id) => <MoneyInput id={id} value={target} onValue={setTarget} />}</Field>
        <Field label="Déjà épargné avant Wardney" hint="Sur un livret, par exemple. Ne compte pas l’argent de ton compte courant.">{(id) => <MoneyInput id={id} value={already} onValue={setAlready} />}</Field>
        <Field label="Date souhaitée (facultatif)">{(id) => <input id={id} type="date" className="field" min={today} value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
