import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { snapshot, type Snapshot } from '../domain/finance'
import type { Category, Data, Settings, Transaction } from '../domain/types'
import { today as getToday, type Day } from '../lib/dates'
import { storageMessage, type WardneyDB } from '../data/db'
import type { Repo } from '../data/repo'
import { Button, Sheet } from './kit'

// ------------------------------------------------- Messages et confirmations ---

interface Toast { id: number; text: string; undo?: () => void; error?: boolean }
interface Ask { title: string; text: string; confirm: string; danger?: boolean }
interface Feedback { toast: (text: string, undo?: () => void) => void; fail: (e: unknown) => void; ask: (a: Ask) => Promise<boolean> }
const FeedbackCtx = createContext<Feedback>(null!)
export const useFeedback = () => useContext(FeedbackCtx)

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null)
  const [ask, setAsk] = useState<(Ask & { done: (v: boolean) => void }) | null>(null)
  const pop = useRef<HTMLDivElement>(null)
  const seq = useRef(0)
  useEffect(() => {
    if (!toast) return
    // « popover » : le message reste visible par-dessus une fenêtre ouverte.
    pop.current?.showPopover?.()
    const t = setTimeout(() => setToast(null), toast.undo ? 6000 : 3500)
    return () => clearTimeout(t)
  }, [toast])
  const api = useMemo<Feedback>(() => ({
    toast: (text, undo) => setToast({ id: ++seq.current, text, undo }),
    fail: (e) => setToast({ id: ++seq.current, text: storageMessage(e) ?? (e instanceof Error ? e.message : 'Une erreur est survenue.'), error: true }),
    ask: (a) => new Promise((done) => setAsk({ ...a, done })),
  }), [])
  const answer = (v: boolean) => { ask?.done(v); setAsk(null) }
  return (
    <FeedbackCtx.Provider value={api}>
      {children}
      {ask && (
        <Sheet title={ask.title} onClose={() => answer(false)} footer={<><Button variant="soft" className="flex-1" onClick={() => answer(false)}>Annuler</Button><Button variant={ask.danger ? 'danger' : 'primary'} className="flex-1" onClick={() => answer(true)}>{ask.confirm}</Button></>}>
          <p className="text-muted">{ask.text}</p>
        </Sheet>
      )}
      {toast && (
        <div ref={pop} popover="manual" key={toast.id} role={toast.error ? 'alert' : 'status'} className="enter fixed inset-x-0 top-[max(1rem,env(safe-area-inset-top))] bottom-auto mx-auto flex w-fit max-w-[calc(100vw-2rem)] items-center gap-3 rounded-2xl border-0 bg-ink px-4 py-3 text-sm font-medium text-bg shadow-xl">
          {toast.text}
          {toast.undo && <button type="button" className="rounded font-semibold underline underline-offset-2" onClick={() => { toast.undo!(); setToast(null) }}>Annuler</button>}
        </div>
      )}
    </FeedbackCtx.Provider>
  )
}

// ----------------------------------------------------------- Données de l'app ---

export interface TxPreset extends Partial<Transaction> { edit?: boolean; wishId?: string }
export interface AppCtx {
  data: Data
  snap: Snapshot
  settings: Settings
  cats: Map<string, Category>
  today: Day
  repo: Repo
  db: WardneyDB
  /** Le navigateur s'est engagé à ne pas effacer les données pour gagner de la place. */
  persisted: boolean
  openTx: (p: TxPreset) => void
  openBalance: () => void
  eraseAll: () => Promise<void>
}
const Ctx = createContext<AppCtx>(null!)
export const useApp = () => useContext(Ctx)
export const AppProvider = Ctx.Provider

function useToday() {
  const [t, setT] = useState(getToday)
  useEffect(() => {
    const f = () => setT(getToday())
    const i = setInterval(f, 30_000)
    document.addEventListener('visibilitychange', f)
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', f) }
  }, [])
  return t
}
export function useAppData(repo: Repo) {
  const today = useToday()
  const data = useLiveQuery(() => repo.all(), [repo])
  return useMemo(() => data && {
    data, today, snap: snapshot(data, today), settings: data.settings[0],
    cats: new Map(data.categories.map((c) => [c.id, c])),
  }, [data, today])
}

// --------------------------------------------------------------- Navigation ---

const readHash = () => {
  const [path, query = ''] = location.hash.replace(/^#\/?/, '').split('?')
  return { page: path, query: new URLSearchParams(query) }
}
export function useRoute() {
  const [r, set] = useState(readHash)
  useEffect(() => {
    const f = () => { set(readHash()); scrollTo(0, 0) }
    addEventListener('hashchange', f)
    return () => removeEventListener('hashchange', f)
  }, [])
  return r
}
export const go = (page: string) => { location.hash = `/${page}` }

/** Bloque les doubles clics pendant un enregistrement et affiche l'erreur éventuelle. */
export function useBusy() {
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const { fail } = useFeedback()
  const run = useCallback(async (f: () => Promise<unknown>) => {
    if (lock.current) return
    lock.current = true; setBusy(true)
    try { await f() } catch (e) { fail(e) } finally { lock.current = false; setBusy(false) }
  }, [fail])
  return [busy, run] as const
}
