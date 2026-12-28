import { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, CircleAlert, Clock, Trash2 } from 'lucide-react'
import { sum } from '../domain/finance'
import { analyzePurchase, VERDICTS, type Analysis } from '../domain/purchase'
import type { Usefulness, Wish } from '../domain/types'
import { formatMoney, parseMoney } from '../lib/money'
import { useApp, useBusy, useFeedback } from '../ui/context'
import { Button, Card, cx, Empty, Field, MoneyInput, PageTitle, Pill, Segmented, Switch, TONE } from '../ui/kit'

const TONE_ICON = { good: CheckCircle2, warning: AlertTriangle, critical: CircleAlert }

function Result({ a }: { a: Analysis }) {
  const v = VERDICTS[a.verdict]
  const Icon = TONE_ICON[v.tone]
  return (
    <div className="enter space-y-4" aria-live="polite">
      <div className={cx('flex items-center gap-3 rounded-2xl p-4', TONE[v.tone])}><Icon size={26} aria-hidden /><p className="text-xl font-semibold tracking-tight">{v.label}</p></div>
      <ul className="space-y-2.5">
        {a.reasons.map((r) => { const I = TONE_ICON[r.tone]; return <li key={r.text} className="flex gap-2.5"><I size={18} className={cx('mt-0.5 shrink-0', { good: 'text-good', warning: 'text-warning', critical: 'text-critical' }[r.tone])} aria-hidden />{r.text}</li> })}
      </ul>
      <p className="num rounded-xl bg-sunken p-3 text-sm">Après cet achat : <b>{formatMoney(a.availableAfter)}</b> disponibles, soit {formatMoney(a.perDayAfter)} par jour.</p>
      <p className="text-xs text-muted">Estimation à partir de ce que tu as saisi. Elle peut se tromper et ne garantit rien : la décision t’appartient.</p>
    </div>
  )
}

export function Purchase() {
  const { data, snap, repo, openTx, openBalance, today } = useApp()
  const { toast } = useFeedback()
  const [busy, run] = useBusy()
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const [use, setUse] = useState<Usefulness>('plaisir')
  const [urgent, setUrgent] = useState(false)
  const [category, setCategory] = useState(data.categories.find((c) => c.slug === 'shopping')?.id ?? '')
  const cents = parseMoney(price)
  const analysis = useMemo(() => (cents ? analyzePurchase(data, snap, { price: cents, usefulness: use, urgent, categoryId: category || null }) : null), [data, snap, cents, use, urgent, category])
  const ok = !!analysis && !!name.trim()
  const reset = () => { setName(''); setPrice(''); setUrgent(false); setUse('plaisir') }

  const wait = (hours: number) => run(async () => {
    await repo.create('wishes', {
      name: name.trim(), price_cents: cents!, usefulness: use, urgent, category_id: category || null, verdict: analysis!.verdict,
      wait_until: hours ? new Date(Date.now() + hours * 36e5).toISOString() : null, status: 'waiting', decided_at: null,
    })
    toast(hours ? `Ajouté à tes envies. On en reparle dans ${hours} h.` : 'Ajouté à tes envies.'); reset()
  })
  const waiting = data.wishes.filter((w) => w.status === 'waiting').sort((a, b) => (a.wait_until ?? '').localeCompare(b.wait_until ?? ''))
  const dropped = data.wishes.filter((w) => w.status === 'dropped')

  return (
    <>
      <PageTitle title="Dois-je vraiment acheter ça ?" text="Prends dix secondes avant de payer." />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <div className="space-y-4">
            <Field label="Qu’est-ce que c’est ?">{(id) => <input id={id} className="field" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Des écouteurs, une veste…" />}</Field>
            <Field label="Prix" error={price && cents === null ? 'Montant illisible. Exemple : 49,90' : cents === 0 ? 'Le prix doit être supérieur à zéro.' : null}>{(id) => <MoneyInput id={id} value={price} onValue={setPrice} />}</Field>
            <div><p className="mb-1.5 text-sm font-medium">À quoi ça sert ?</p><Segmented label="Utilité" value={use} onChange={setUse} options={[{ value: 'indispensable', label: 'Indispensable' }, { value: 'utile', label: 'Utile' }, { value: 'plaisir', label: 'Plaisir' }]} /></div>
            <Field label="Catégorie">{(id) => <select id={id} className="field" value={category} onChange={(e) => setCategory(e.target.value)}>{[...data.categories].sort((a, b) => a.position - b.position).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</Field>
            <Switch checked={urgent} onChange={setUrgent} label="C’est urgent" hint="J’en ai besoin dans les deux jours." />
          </div>
        </Card>
        <Card>
          {snap.available === null ? <Empty title="Il me manque ton solde" text="Sans lui, impossible de mesurer l’impact d’un achat." action={<Button onClick={openBalance}>Saisir mon solde</Button>} />
            : !analysis || !cents ? <Empty title="En attente du prix" text="L’analyse compare le prix à ton argent disponible, tes charges à venir et tes budgets." />
            : <>
              <Result a={analysis} />
              {!name.trim() && <p className="mt-4 text-sm text-muted">Donne un nom à cet achat pour continuer.</p>}
              <div className="mt-4 flex flex-wrap gap-2">
                <Button className="flex-1" disabled={!ok || busy} onClick={() => wait(analysis.waitHours)}>{analysis.waitHours ? <><Clock size={17} />Réfléchir {analysis.waitHours} h</> : 'Ajouter à mes envies'}</Button>
                <Button variant="soft" className="flex-1" disabled={!ok} onClick={() => openTx({ kind: 'expense', amount_cents: cents, description: name.trim(), category_id: category || null, date: today, impulsive: analysis.verdict !== 'raisonnable' })}>Je l’ai acheté</Button>
              </div>
            </>}
        </Card>
      </div>
      <Card title="Mes envies" className="mt-4">
        {waiting.length ? <ul className="divide-y divide-line">{waiting.map((w) => <WishRow key={w.id} wish={w} />)}</ul> : <Empty title="Aucune envie en attente" text="Mets un achat de côté ici plutôt que dans ton panier." />}
        {dropped.length > 0 && <p className="num mt-4 rounded-xl bg-good-soft p-3 text-sm text-good"><b>{formatMoney(sum(dropped, (w) => w.price_cents))}</b> non dépensés grâce à {dropped.length} envie{dropped.length > 1 ? 's' : ''} abandonnée{dropped.length > 1 ? 's' : ''}.</p>}
      </Card>
    </>
  )
}

function WishRow({ wish: w }: { wish: Wish }) {
  const { data, snap, repo, openTx, today } = useApp()
  const { toast } = useFeedback()
  const [busy, run] = useBusy()
  const hours = w.wait_until ? Math.ceil((Date.parse(w.wait_until) - Date.now()) / 36e5) : 0
  const now = analyzePurchase(data, snap, { price: w.price_cents, usefulness: w.usefulness, urgent: w.urgent, categoryId: w.category_id })
  const drop = () => run(async () => {
    await repo.update('wishes', w.id, { status: 'dropped', decided_at: new Date().toISOString() })
    toast(`${formatMoney(w.price_cents)} gardés`, () => void repo.update('wishes', w.id, { status: 'waiting', decided_at: null }))
  })
  const buy = () => openTx({ wishId: w.id, kind: 'expense', amount_cents: w.price_cents, description: w.name, category_id: w.category_id, date: today, impulsive: hours > 0 })
  const remove = () => run(async () => { await repo.remove('wishes', w.id); toast('Envie supprimée', () => void repo.restore('wishes', w.id)) })
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <div className="min-w-0 flex-1 basis-52">
        <p className="flex items-baseline gap-2"><span className="truncate font-medium">{w.name}</span><span className="num text-muted">{formatMoney(w.price_cents)}</span></p>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
          {hours > 0 ? <span className="flex items-center gap-1"><Clock size={14} aria-hidden />Encore {hours} h de réflexion</span> : 'Réflexion terminée. Tu en as toujours envie ?'}
          {now && <Pill tone={VERDICTS[now.verdict].tone}>{VERDICTS[now.verdict].label}</Pill>}
        </p>
      </div>
      <div className="flex gap-1">
        <Button variant="soft" className="min-h-10! px-3! text-sm" onClick={drop} disabled={busy}>J’y renonce</Button>
        <Button variant="ghost" className="min-h-10! px-3! text-sm" onClick={buy}>Acheté</Button>
        <Button variant="ghost" className="min-h-10! px-2.5! text-muted" onClick={remove} disabled={busy} aria-label={`Supprimer ${w.name}`}><Trash2 size={16} /></Button>
      </div>
    </li>
  )
}
