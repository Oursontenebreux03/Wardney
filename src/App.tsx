import { useEffect, useMemo, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { ChartPie, Check, HardDrive, Home, LayoutGrid, ListOrdered, PiggyBank, Plus, Repeat, Settings as Cog, ShoppingBag, Smartphone, Target, TriangleAlert, type LucideIcon } from 'lucide-react'
import { WardneyDB, storageMessage } from './data/db'
import { Repo } from './data/repo'
import { Budgets } from './pages/Budgets'
import { Dashboard } from './pages/Dashboard'
import { Onboarding } from './pages/Onboarding'
import { Purchase } from './pages/Purchase'
import { RecurringPage } from './pages/RecurringPage'
import { Savings } from './pages/Savings'
import { SettingsPage } from './pages/SettingsPage'
import { Stats } from './pages/Stats'
import { SyncPage, useBackupStatus } from './pages/SyncPage'
import { Transactions } from './pages/Transactions'
import { AppProvider, FeedbackProvider, go, useAppData, useRoute, type AppCtx, type TxPreset } from './ui/context'
import { Button, cx, Sheet } from './ui/kit'
import { Logo } from './ui/Logo'
import { BalanceForm, TxForm } from './ui/TxForm'

const NAV: { id: string; label: string; short?: string; icon: LucideIcon; page: () => React.ReactNode }[] = [
  { id: '', label: 'Accueil', icon: Home, page: Dashboard },
  { id: 'transactions', label: 'Transactions', short: 'Opérations', icon: ListOrdered, page: Transactions },
  { id: 'budgets', label: 'Budgets', icon: Target, page: Budgets },
  { id: 'recurrent', label: 'Revenus et charges', icon: Repeat, page: RecurringPage },
  { id: 'achat', label: 'Dois-je acheter ça ?', icon: ShoppingBag, page: Purchase },
  { id: 'epargne', label: 'Épargne', icon: PiggyBank, page: Savings },
  { id: 'stats', label: 'Statistiques', icon: ChartPie, page: Stats },
  { id: 'synchroniser', label: 'Synchroniser mes appareils', icon: Smartphone, page: SyncPage },
  { id: 'reglages', label: 'Réglages', icon: Cog, page: SettingsPage },
]

const Splash = ({ text, children }: { text?: string; children?: React.ReactNode }) => (
  <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-4 px-6 text-center"><Logo size={56} />{text && <p className="text-muted" role="status">{text}</p>}{children}</main>
)

export function App() {
  return <FeedbackProvider><UpdatePrompt /><Workspace /></FeedbackProvider>
}

function UpdatePrompt() {
  const { needRefresh: [need], updateServiceWorker } = useRegisterSW({
    onRegisteredSW: (_url, r) => { if (r) setInterval(() => { if (navigator.onLine) void r.update().catch(() => {}) }, 36e5) },
  })
  return need && (
    <div role="status" className="fixed inset-x-0 bottom-24 z-40 mx-auto flex w-fit items-center gap-3 rounded-2xl border border-line bg-surface py-2 pr-2 pl-4 text-sm shadow-xl lg:bottom-6">Nouvelle version disponible<Button className="min-h-10!" onClick={() => void updateServiceWorker(true)}>Mettre à jour</Button></div>
  )
}

function Workspace() {
  const [env, setEnv] = useState<{ db: WardneyDB; repo: Repo; persisted: boolean } | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const db = new WardneyDB()
    let stop = false
    void (async () => {
      try {
        await db.open()
        const repo = new Repo(db)
        await repo.seed()
        // Demande au navigateur de ne pas effacer les données si l'espace manque.
        const persisted = await Promise.race([navigator.storage?.persist?.() ?? false, new Promise<boolean>((r) => setTimeout(r, 1500, false))]).catch(() => false)
        if (!stop) setEnv({ db, repo, persisted })
      } catch (e) { if (!stop) setError(storageMessage(e) ?? 'Tes données n’ont pas pu être ouvertes. Elles n’ont pas été effacées : ferme Wardney puis rouvre-le.') }
    })()
    return () => { stop = true; db.close() }
  }, [])
  if (error) return <Splash><h1 className="text-xl font-semibold">Stockage inaccessible</h1><p className="text-muted">{error}</p><Button onClick={() => location.reload()}>Réessayer</Button></Splash>
  return env ? <Loaded {...env} /> : <Splash />
}

function Loaded({ db, repo, persisted }: { db: WardneyDB; repo: Repo; persisted: boolean }) {
  const derived = useAppData(repo)
  const [tx, setTx] = useState<TxPreset | null>(null)
  const [balance, setBalance] = useState(false)
  const route = useRoute()
  const actions = useMemo(() => ({
    openTx: setTx, openBalance: () => setBalance(true),
    eraseAll: async () => { await db.delete(); history.replaceState(null, '', '#/'); location.reload() },
  }), [db])
  // Raccourci de l'icône : « Ajouter une dépense ».
  const add = route.query.get('ajouter')
  const onboarded = !!derived?.settings?.onboarded
  useEffect(() => { if (add && onboarded) { setTx({ kind: 'expense' }); history.replaceState(null, '', '#/') } }, [add, onboarded])

  if (!derived?.settings) return <Splash />
  const ctx: AppCtx = { ...derived, repo, db, persisted, ...actions }
  return (
    <AppProvider value={ctx}>
      {onboarded ? <Shell page={route.page} ctx={ctx} /> : <Onboarding />}
      {tx && <TxForm preset={tx} onClose={() => setTx(null)} />}
      {balance && <BalanceForm onClose={() => setBalance(false)} />}
    </AppProvider>
  )
}

function BackupBadge({ ctx: { db, today } }: { ctx: AppCtx }) {
  const b = useBackupStatus(db, today)
  if (!b) return null
  const label = b.level === 'warning' ? 'Sauvegarde à faire' : !b.last ? 'Pas encore sauvegardé' : b.days === 0 ? 'Sauvegardé aujourd’hui' : `Sauvegardé il y a ${b.days} j`
  const Icon = b.level === 'warning' ? TriangleAlert : b.last ? Check : HardDrive
  return <a href="#/synchroniser" className={cx('inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium hover:bg-sunken', b.level === 'warning' ? 'text-warning' : 'text-muted')}><Icon size={14} aria-hidden />{label}</a>
}

function Shell({ page, ctx }: { page: string; ctx: AppCtx }) {
  const [menu, setMenu] = useState(false)
  const cur = NAV.find((n) => n.id === page) ?? NAV[0]
  const Page = cur.page
  const add = () => ctx.openTx({ kind: 'expense' })
  useEffect(() => { document.title = `${cur.label} — Wardney` }, [cur])
  const tab = (n: (typeof NAV)[number]) => (
    <a key={n.id} href={`#/${n.id}`} aria-current={cur === n ? 'page' : undefined} className={cx('flex flex-1 flex-col items-center gap-1 py-2 text-[11px] font-medium', cur === n ? 'text-ink' : 'text-muted')}><n.icon size={22} strokeWidth={cur === n ? 2.2 : 1.8} aria-hidden />{n.short ?? n.label}</a>
  )
  return (
    <div className="lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line p-4 lg:flex">
        <div className="mb-6 flex items-center gap-2.5 px-2 pt-2"><Logo size={32} /><span className="text-lg font-semibold tracking-tight">Wardney</span></div>
        <Button className="mb-4 w-full" onClick={add}><Plus size={18} />Ajouter une dépense</Button>
        <nav aria-label="Principal" className="space-y-0.5">
          {NAV.map((n) => <a key={n.id} href={`#/${n.id}`} aria-current={cur === n ? 'page' : undefined} className={cx('flex min-h-10 items-center gap-3 rounded-xl px-3 font-medium transition', cur === n ? 'bg-sunken' : 'text-muted hover:bg-sunken/60 hover:text-ink')}><n.icon size={18} className="shrink-0" aria-hidden /><span className="py-1 leading-tight">{n.label}</span></a>)}
        </nav>
        <div className="mt-auto"><BackupBadge ctx={ctx} /></div>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-20 flex items-center justify-between bg-bg/90 px-4 pt-[max(.6rem,env(safe-area-inset-top))] pb-2 backdrop-blur lg:hidden"><span className="flex items-center gap-2 font-semibold"><Logo size={26} />Wardney</span><BackupBadge ctx={ctx} /></header>
        <main key={cur.id} className="enter mx-auto max-w-6xl px-4 pt-3 pb-32 lg:px-8 lg:py-8"><Page /></main>
      </div>
      <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-30 flex items-center border-t border-line bg-surface/95 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {tab(NAV[0])}{tab(NAV[1])}
        <div className="flex flex-1 justify-center"><button type="button" onClick={add} aria-label="Ajouter une dépense" className="-mt-6 grid size-15 place-items-center rounded-full bg-ink text-bg shadow-lg ring-4 ring-bg transition active:scale-95"><Plus size={28} /></button></div>
        {tab(NAV[2])}
        <button type="button" onClick={() => setMenu(true)} className={cx('flex flex-1 flex-col items-center gap-1 py-2 text-[11px] font-medium', NAV.indexOf(cur) > 2 ? 'text-ink' : 'text-muted')}><LayoutGrid size={22} strokeWidth={1.8} aria-hidden />Plus</button>
      </nav>
      {menu && <Sheet title="Plus" onClose={() => setMenu(false)}><div className="grid grid-cols-2 gap-2">{NAV.slice(3).map((n) => <button key={n.id} type="button" onClick={() => { setMenu(false); go(n.id) }} className={cx('flex flex-col items-start gap-3 rounded-2xl bg-sunken p-4 text-left font-medium', cur === n && 'ring-1 ring-ink')}><n.icon size={22} aria-hidden />{n.label}</button>)}</div></Sheet>}
    </div>
  )
}
