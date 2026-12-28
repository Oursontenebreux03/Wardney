import { useState, type ReactNode } from 'react'
import { Download, Plus, Trash2 } from 'lucide-react'
import { download, historyCsv, transactionsCsv } from '../data/csv'
import { SETTINGS_ID } from '../data/defaults'
import type { Category, Nature } from '../domain/types'
import { parseMoney, toInput } from '../lib/money'
import { go, useApp, useBusy, useFeedback } from '../ui/context'
import { isInstalled, isIos, useInstall } from '../ui/install'
import { Button, Card, cx, Field, ICONS, IconBubble, MoneyInput, PageTitle, Segmented, Sheet } from '../ui/kit'

type Theme = 'auto' | 'light' | 'dark'
const NATURES: Record<Nature, string> = { fixe: 'Charge fixe', essentiel: 'Essentiel', plaisir: 'Plaisir' }
const Row = ({ title, text, children }: { title: string; text?: string; children: ReactNode }) => (
  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0"><div className="min-w-0 flex-1 basis-56"><p className="font-medium">{title}</p>{text && <p className="text-sm text-muted">{text}</p>}</div>{children}</div>
)

export function applyTheme(t: Theme) {
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector<HTMLMetaElement>('meta[name=theme-color]')!.content = dark ? '#101113' : '#f5f5f3'
}

export function SettingsPage() {
  return (
    <>
      <PageTitle title="Réglages" />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4"><RulesCard /><BackupCard /></div>
        <div className="space-y-4"><AppearanceCard /><CategoriesCard /><EraseCard /></div>
      </div>
    </>
  )
}

function RulesCard() {
  const { settings, repo } = useApp()
  const { toast } = useFeedback()
  const [busy, run] = useBusy()
  const [th, setTh] = useState([...settings.thresholds].sort((a, b) => a - b).join(', '))
  const [safety, setSafety] = useState(toInput(settings.safety_cents))
  const [mid, setMid] = useState(toInput(settings.medium_purchase_cents))
  const [big, setBig] = useState(toInput(settings.large_purchase_cents))
  const save = () => run(async () => {
    const parts = th.split(/[,;\s%]+/).filter(Boolean)
    const thresholds = [...new Set(parts.map(Number))].sort((a, b) => a - b)
    if (!thresholds.length || thresholds.length > 6 || thresholds.some((t) => !Number.isInteger(t) || t < 1 || t > 200)) throw new Error('Seuils : 1 à 6 nombres entiers entre 1 et 200, par exemple 50, 75, 90, 100.')
    const s = parseMoney(safety || '0'), m = parseMoney(mid), b = parseMoney(big)
    if (s === null || m === null || b === null) throw new Error('Un montant est illisible.')
    if (m > b) throw new Error('Le seuil de 24 h doit être inférieur à celui de 48 h.')
    await repo.update('settings', SETTINGS_ID, { thresholds, safety_cents: s, medium_purchase_cents: m, large_purchase_cents: b })
    setTh(thresholds.join(', ')); toast('Réglages enregistrés')
  })
  return (
    <Card title="Mes règles">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <Field label="Seuils d’alerte des budgets (%)" hint="Sépare-les par des virgules.">{(id) => <input id={id} className="field" value={th} onChange={(e) => setTh(e.target.value)} />}</Field>
        <Field label="Marge de sécurité" hint="Somme retirée de ton argent disponible, pour ne jamais descendre à zéro.">{(id) => <MoneyInput id={id} value={safety} onValue={setSafety} />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Réfléchir 24 h dès">{(id) => <MoneyInput id={id} value={mid} onValue={setMid} />}</Field>
          <Field label="Réfléchir 48 h dès">{(id) => <MoneyInput id={id} value={big} onValue={setBig} />}</Field>
        </div>
        <Button type="submit" variant="soft" disabled={busy}>Enregistrer</Button>
      </form>
    </Card>
  )
}

function BackupCard() {
  const { data, today } = useApp()
  return (
    <Card title="Sauvegarde et exports">
      <div className="divide-y divide-line">
        <Row title="Sauvegarde complète" text="Exporter, importer ou revenir en arrière."><Button variant="soft" onClick={() => go('synchroniser')}>Ouvrir</Button></Row>
        <Row title="Transactions" text="Fichier CSV, s’ouvre dans Excel."><Button variant="soft" onClick={() => download(`wardney-transactions-${today}.csv`, transactionsCsv(data), 'text/csv;charset=utf-8')}><Download size={16} />CSV</Button></Row>
        <Row title="Historique mensuel" text="Revenus, dépenses et budgets, mois par mois."><Button variant="soft" onClick={() => download(`wardney-historique-${today}.csv`, historyCsv(data), 'text/csv;charset=utf-8')}><Download size={16} />CSV</Button></Row>
      </div>
    </Card>
  )
}

function AppearanceCard() {
  const [theme, setTheme] = useState<Theme>((localStorage.getItem('wardney-theme') as Theme) ?? 'auto')
  const install = useInstall()
  return (
    <Card title="Application">
      <Segmented label="Apparence" value={theme} onChange={(t) => { setTheme(t); localStorage.setItem('wardney-theme', t); applyTheme(t) }} options={[{ value: 'auto', label: 'Automatique' }, { value: 'light', label: 'Clair' }, { value: 'dark', label: 'Sombre' }]} />
      <div className="mt-4 border-t border-line pt-4 text-sm">
        {isInstalled() ? <p className="text-muted">Wardney est installé sur cet appareil.</p>
          : install ? <Button onClick={install}><Download size={16} />Installer Wardney sur cet appareil</Button>
          : isIos() ? <p>Pour installer Wardney : ouvre cette page dans Safari, touche le bouton Partager, puis « Sur l’écran d’accueil ».</p>
          : <p className="text-muted">Pour installer Wardney : ouvre le menu de Chrome ou d’Edge, puis choisis « Installer » ou « Ajouter à l’écran d’accueil ».</p>}
      </div>
    </Card>
  )
}

function CategoriesCard() {
  const { data } = useApp()
  const [edit, setEdit] = useState<Partial<Category> | null>(null)
  return (
    <Card title="Catégories" action={<Button variant="soft" className="min-h-10! px-3! text-sm" onClick={() => setEdit({})}><Plus size={16} />Ajouter</Button>}>
      <ul>{[...data.categories].sort((a, b) => a.position - b.position).map((c) => <li key={c.id}><button type="button" onClick={() => setEdit(c)} className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-sunken"><IconBubble category={c} size={34} /><span className="flex-1 truncate">{c.name}</span><span className="text-sm text-muted">{NATURES[c.nature]}</span></button></li>)}</ul>
      {edit && <CategoryForm initial={edit} onClose={() => setEdit(null)} />}
    </Card>
  )
}
function CategoryForm({ initial, onClose }: { initial: Partial<Category>; onClose: () => void }) {
  const { data, repo } = useApp()
  const { toast, ask } = useFeedback()
  const [busy, run] = useBusy()
  const [name, setName] = useState(initial.name ?? '')
  const [icon, setIcon] = useState(initial.icon ?? 'tag')
  const [nature, setNature] = useState<Nature>(initial.nature ?? 'plaisir')
  const save = () => run(async () => {
    const n = name.trim()
    if (!n) throw new Error('Donne un nom à la catégorie.')
    if (data.categories.some((c) => c.id !== initial.id && c.name.toLowerCase() === n.toLowerCase())) throw new Error('Cette catégorie existe déjà.')
    if (initial.id) await repo.update('categories', initial.id, { name: n, icon, nature })
    else await repo.create('categories', { slug: null, name: n, icon, nature, position: Math.max(0, ...data.categories.map((c) => c.position)) + 1 })
    toast('Catégorie enregistrée'); onClose()
  })
  const remove = async () => {
    const used = data.transactions.filter((t) => t.category_id === initial.id).length
    if (!(await ask({ title: `Supprimer « ${initial.name} » ?`, text: used ? `${used} opération${used > 1 ? 's' : ''} seront affichées « Sans catégorie ». Leur montant ne change pas.` : 'Aucune opération ne l’utilise.', confirm: 'Supprimer', danger: true }))) return
    await run(async () => { await repo.remove('categories', initial.id!); toast('Catégorie supprimée', () => void repo.restore('categories', initial.id!)); onClose() })
  }
  return (
    <Sheet title={initial.id ? 'Modifier la catégorie' : 'Nouvelle catégorie'} onClose={onClose} footer={<>{initial.id && <Button variant="danger" onClick={remove} disabled={busy} aria-label="Supprimer"><Trash2 size={18} /></Button>}<Button className="flex-1" onClick={save} disabled={busy}>Enregistrer</Button></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <Field label="Nom">{(id) => <input id={id} data-autofocus className="field" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <div><p className="mb-1.5 text-sm font-medium">Type</p><Segmented label="Type" value={nature} onChange={setNature} options={(Object.entries(NATURES) as [Nature, string][]).map(([value, label]) => ({ value, label }))} /><p className="mt-1.5 text-sm text-muted">Sert à protéger l’essentiel dans les conseils et les prévisions.</p></div>
        <div role="radiogroup" aria-label="Icône" className="grid grid-cols-7 gap-1">{Object.keys(ICONS).map((k) => <button key={k} type="button" role="radio" aria-checked={icon === k} aria-label={k} onClick={() => setIcon(k)} className={cx('grid place-items-center rounded-xl border py-1.5', icon === k ? 'border-ink' : 'border-transparent hover:bg-sunken')}><IconBubble category={{ icon: k } as Category} size={34} /></button>)}</div>
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}

function EraseCard() {
  const [open, setOpen] = useState(false)
  return (
    <Card title="Mes données">
      <p className="text-sm text-muted">Wardney fonctionne sans compte. Tout est enregistré sur cet appareil.</p>
      <Button variant="danger" className="mt-4" onClick={() => setOpen(true)}>Effacer toutes mes données</Button>
      {open && <EraseForm onClose={() => setOpen(false)} />}
    </Card>
  )
}
function EraseForm({ onClose }: { onClose: () => void }) {
  const { data, eraseAll } = useApp()
  const [busy, run] = useBusy()
  const [value, setValue] = useState('')
  return (
    <Sheet title="Effacer toutes mes données" onClose={onClose} footer={<><Button variant="soft" className="flex-1" onClick={onClose}>Annuler</Button><Button variant="danger" className="flex-1" disabled={busy || value.trim().toUpperCase() !== 'EFFACER'} onClick={() => run(eraseAll)}>Tout effacer</Button></>}>
      <p>Toutes les données de cet appareil ({data.transactions.length} opérations) et ses copies de sécurité seront effacées définitivement. Tes autres appareils et tes fichiers exportés ne changent pas.</p>
      <p className="mt-2 mb-4 text-muted">Exporte d’abord une sauvegarde si tu veux pouvoir les retrouver.</p>
      <Field label="Pour confirmer, écris EFFACER">{(id) => <input id={id} className="field" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} />}</Field>
    </Sheet>
  )
}
