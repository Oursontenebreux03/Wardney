import { useMemo, useState } from 'react'
import { AlertTriangle, ArrowRight, CircleAlert, Info, RefreshCw } from 'lucide-react'
import { alerts, balanceSeries, health, projectionSeries } from '../domain/finance'
import { byCategory, monthlyRows } from '../domain/stats'
import { addDays, formatDay, formatMonth } from '../lib/dates'
import { formatMoney, percent } from '../lib/money'
import { GroupedBars, HBars, LineChart } from '../ui/charts'
import { go, useApp } from '../ui/context'
import { Button, Card, cx, Empty, LinkMore, Pill, TONE } from '../ui/kit'
import { OccurrenceRow, TxRow } from '../ui/rows'
import { useBackupStatus } from './SyncPage'

function Stat({ label, value, note, bad }: { label: string; value: string; note?: string; bad?: boolean }) {
  return (
    <div className="min-w-0 bg-surface p-4 ">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className={cx('num mt-1 text-lg font-semibold tracking-tight', bad && 'text-critical')}>{value}</dd>
      {note && <dd className="mt-0.5 text-xs text-muted">{note}</dd>}
    </div>
  )
}

function BackupCard() {
  const { db, today } = useApp()
  const b = useBackupStatus(db, today)
  if (!b) return null
  return (
    <Card title="Sauvegarde" action={b.level === 'warning' ? <Pill tone="warning">À faire</Pill> : undefined}>
      <dl className="space-y-2 text-sm">
        <div className="flex justify-between gap-3"><dt className="text-muted">Dernière sauvegarde</dt><dd className="num font-medium">{b.last ? new Date(b.last).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : 'Aucune'}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-muted">Ancienneté</dt><dd className="num font-medium">{b.days === null ? '—' : b.days === 0 ? 'Aujourd’hui' : `${b.days} jour${b.days > 1 ? 's' : ''}`}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-muted">Transactions depuis</dt><dd className="num font-medium">{b.transactions}</dd></div>
      </dl>
      {b.level === 'reminder' && <p className="mt-3 text-sm text-muted">{b.last ? 'Des changements importants ne sont pas encore dans ta dernière sauvegarde.' : 'Tes données n’existent que sur cet appareil. Pense à en exporter une copie.'}</p>}
      <Button variant="soft" className="mt-4 w-full" onClick={() => go('synchroniser')}>Sauvegarder ou synchroniser</Button>
    </Card>
  )
}
function BackupWarning() {
  const { db, today } = useApp()
  const b = useBackupStatus(db, today)
  return b?.level === 'warning' ? (
    <a href="#/synchroniser" className={cx('flex items-center gap-3 rounded-2xl px-4 py-3 transition hover:brightness-98', TONE.warning)}>
      <AlertTriangle size={19} className="shrink-0" aria-hidden />
      <span className="min-w-0 flex-1"><b className="font-semibold">{b.days === null ? 'Tu n’as encore aucune sauvegarde' : `Aucune sauvegarde depuis ${b.days} jours`}</b><span className="block text-sm text-ink">Si cet appareil est perdu ou réinitialisé, tes données le sont aussi. Exporte un fichier.</span></span>
      <ArrowRight size={16} className="shrink-0" aria-hidden />
    </a>
  ) : null
}

export function Dashboard() {
  const { data, snap: s, today, openBalance, openTx, settings } = useApp()
  const [allAlerts, setAll] = useState(false)
  const list = useMemo(() => alerts(s), [s])
  const h = useMemo(() => health(data, s), [data, s])
  const slices = useMemo(() => byCategory(data, s.month), [data, s])
  const months = useMemo(() => monthlyRows(data, s.month, 6, today), [data, s, today])
  const curve = useMemo(() => {
    const first = [...data.transactions, ...data.checkpoints].reduce((m, t) => (t.date < m ? t.date : m), today)
    const from = first > addDays(today, -44) ? first : addDays(today, -44)
    return balanceSeries(data, from, today).map((p) => ({ key: p.date, cents: p.cents }))
  }, [data, today])
  const proj = useMemo(() => projectionSeries(data, s).map((p) => ({ key: p.date, cents: p.cents })), [data, s])
  const recent = useMemo(() => [...data.transactions].sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at)).slice(0, 5), [data])
  const shown = allAlerts ? list : list.slice(0, 3)

  return (
    <div className="space-y-4">
      <div className="grid items-start gap-4 min-[1180px]:grid-cols-3">
        <div className="min-w-0 space-y-4 min-[1180px]:col-span-2">
        <section className="card p-6 sm:p-8">
          <div className="flex items-start justify-between gap-3">
            <h1 className="text-muted">Argent réellement disponible</h1>
            <Button variant="soft" className="-mt-2 shrink-0 min-h-10! px-3! text-sm" onClick={openBalance}><RefreshCw size={15} />Mon solde</Button>
          </div>
          {s.available === null ? (
            <div className="mt-4"><p className="text-lg font-medium">Indique ton solde bancaire pour commencer.</p><Button className="mt-4" onClick={openBalance}>Saisir mon solde</Button></div>
          ) : <>
            <p className={cx('num mt-1 text-5xl font-semibold tracking-tighter sm:text-6xl', s.available < 0 && 'text-critical')}>{formatMoney(s.available)}</p>
            <p className="mt-3">
              {s.available > 0 ? <>Soit <b className="num">{formatMoney(s.perDay!)} par jour</b> {s.nextIncome ? `jusqu’à ton prochain revenu le ${formatDay(s.nextIncome.date)}` : `jusqu’à la fin du mois`}.</> : 'Il vaut mieux éviter toute dépense non essentielle.'}
            </p>
            <p className="num mt-4 border-t border-line pt-4 text-sm text-muted">
              Solde {formatMoney(s.balance!)} − charges à venir {formatMoney(s.chargesTotal)}{settings.safety_cents > 0 && ` − marge de sécurité ${formatMoney(settings.safety_cents)}`}
            </p>
          </>}
        </section>
      <BackupWarning />
      {list.length > 0 && (
        <section aria-label="Alertes" className="space-y-2">
          {shown.map((a) => {
            const Icon = a.level === 'critical' ? CircleAlert : a.level === 'warning' ? AlertTriangle : Info
            return (
              <a key={a.id} href={`#/${a.href}`} className={cx('flex items-center gap-3 rounded-2xl px-4 py-3 transition hover:brightness-98', TONE[a.level === 'info' ? 'neutral' : a.level])}>
                <Icon size={19} className="shrink-0" aria-hidden />
                <span className="min-w-0 flex-1"><b className="font-semibold">{a.title}</b><span className="block text-sm text-ink">{a.text}</span></span>
                <ArrowRight size={16} className="shrink-0" aria-hidden />
              </a>
            )
          })}
          {list.length > 3 && <Button variant="ghost" className="w-full text-sm text-muted" onClick={() => setAll(!allAlerts)}>{allAlerts ? 'Réduire' : `Voir les ${list.length - 3} autres alertes`}</Button>}
        </section>
      )}

      {s.overdue.length > 0 && (
        <Card title="À confirmer" action={<LinkMore href="recurrent">Tout voir</LinkMore>}>
          <p className="-mt-2 mb-2 text-sm text-muted">Ces opérations étaient prévues. Vérifie sur ton compte qu’elles sont bien passées.</p>
          <ul className="divide-y divide-line">{s.overdue.slice(0, 4).map((o) => <OccurrenceRow key={o.recurring.id + o.date} o={o} />)}</ul>
        </Card>
      )}

      <dl className="card grid grid-cols-2 gap-px overflow-hidden bg-line! md:grid-cols-4">
        <Stat label="Solde bancaire" value={s.balance === null ? '—' : formatMoney(s.balance)} bad={(s.balance ?? 0) < 0} note="Calculé depuis ta dernière saisie" />
        <Stat label="Revenus du mois" value={formatMoney(s.income)} note="Reçus" />
        <Stat label="Dépenses du mois" value={formatMoney(s.spent)} note="Effectuées" />
        <Stat label="Budget restant" value={s.budgetTotal ? formatMoney(s.budgetLeft) : '—'} bad={s.budgetLeft < 0} note={s.budgetTotal ? `sur ${formatMoney(s.budgetTotal)}` : 'Aucun budget défini'} />
        <Stat label="Épargne" value={formatMoney(s.savedTotal)} note={s.savedThisMonth ? `${s.savedThisMonth > 0 ? '+' : ''}${formatMoney(s.savedThisMonth)} ce mois-ci` : undefined} />
        <Stat label="Prochain revenu" value={s.daysToIncome === null ? '—' : s.daysToIncome === 1 ? 'Demain' : `${s.daysToIncome} jours`} note={s.nextIncome ? `${s.nextIncome.recurring.label}, ${formatDay(s.nextIncome.date)}` : 'Aucun revenu prévu'} />
        <Stat label="Prévision fin de mois" value={s.forecast === null ? '—' : formatMoney(s.forecast)} bad={(s.forecast ?? 0) < 0} note={s.paceReliable ? 'Estimation selon ton rythme' : 'Estimation encore approximative'} />
        <Stat label="Charges à venir" value={formatMoney(s.chargesTotal)} note={`Prévues d’ici le ${formatDay(s.horizon)}`} />
      </dl>
        </div>
        <div className="min-w-0 space-y-4">
        <Card title="Santé financière" action={h && <Pill tone={h.tone}>{h.label}</Pill>}>
          {h ? <>
            <p className="num text-4xl font-semibold tracking-tight">{h.score}<span className="text-lg font-normal text-muted"> / 100</span></p>
            <ul className="mt-4 grid gap-x-8 gap-y-2.5 text-sm sm:max-[1179px]:grid-cols-2">
              {h.parts.map((p) => <li key={p.label}><span className="flex justify-between gap-2"><span>{p.label}</span><span className="num text-muted">{p.points}/{p.max}</span></span><span className="block text-xs text-muted">{p.detail}</span></li>)}
            </ul>
            <p className="mt-4 text-xs text-muted">Un repère pour t’orienter, pas un avis professionnel.</p>
          </> : <p className="text-sm text-muted">Disponible dès que ton solde est saisi.</p>}
        </Card>
        <BackupCard />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Évolution du solde">
          {curve.length ? <LineChart name="Évolution du solde" points={curve} projection={proj} /> : <Empty title="Pas encore de courbe" text="Elle apparaîtra dès que ton solde sera saisi." />}
          {curve.length > 0 && <p className="mt-2 text-xs text-muted">En pointillés : la prévision jusqu’à la fin du mois.</p>}
        </Card>
        <Card title={`Dépenses par catégorie, ${formatMonth(s.month)}`} action={<LinkMore href="stats">Détails</LinkMore>}>
          {slices.length ? <HBars rows={slices.slice(0, 6).map((c) => ({ key: c.category?.id ?? '-', label: c.category?.name ?? 'Sans catégorie', cents: c.cents, note: `${percent(c.cents, s.spent)} %` }))} />
            : <Empty title="Aucune dépense ce mois-ci" text="Ajoute ta première dépense pour voir où part ton argent." action={<Button onClick={() => openTx({ kind: 'expense' })}>Ajouter une dépense</Button>} />}
        </Card>
        <Card title="Revenus et dépenses">
          {months.some((m) => m.income || m.expense) ? <GroupedBars rows={months} /> : <Empty title="Rien à comparer" text="Tes revenus et dépenses s’afficheront ici, mois par mois." />}
        </Card>
        <Card title="Évolution de l’épargne" action={<LinkMore href="epargne">Mes objectifs</LinkMore>}>
          {months.some((m) => m.savedTotal) ? <LineChart name="Évolution de l’épargne" points={months.map((m) => ({ key: m.month, cents: m.savedTotal }))} /> : <Empty title="Pas encore d’épargne" text="Même 5 € comptent. Crée un premier objectif quand tu es prêt." />}
        </Card>
      </div>

      <Card title="Dernières opérations" action={<LinkMore href="transactions">Tout voir</LinkMore>}>
        {recent.length ? recent.map((t) => <TxRow key={t.id} tx={t} showDate />) : <p className="py-4 text-sm text-muted">Aucune opération pour le moment.</p>}
      </Card>
    </div>
  )
}
