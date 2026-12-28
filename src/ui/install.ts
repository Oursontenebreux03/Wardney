import { useSyncExternalStore } from 'react'

interface InstallEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
let event: InstallEvent | null = null
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); event = e as InstallEvent; emit() })
addEventListener('appinstalled', () => { event = null; emit() })

export const isInstalled = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
/** Appareil tactile : téléphone ou tablette. */
export const isTouch = () => matchMedia('(pointer: coarse)').matches || isIos()
export function useInstall() {
  const e = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => event)
  return e && (async () => { await e.prompt(); event = null; emit() })
}
