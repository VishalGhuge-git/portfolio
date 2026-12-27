// The room follows the real time in Mumbai: day, sunset or night. index.html works out the mode before the page
// paints (and starts the right downloads); this file keeps it up to date and handles the button.
// The page colours have two themes: light for day, dark for sunset and night.
// Picking a mode by hand lasts for this visit; picking the one Mumbai is in goes back to following the clock.
import { useSyncExternalStore } from 'react'

export type Theme = 'dark' | 'light'
export type Mode = 'day' | 'sunset' | 'night'
export const MODES: Mode[] = ['day', 'sunset', 'night']
declare global {
  interface Window {
    __mumbaiMode?: (d: Date) => Mode
  }
}
const KEY = 'mode'
const subs = new Set<() => void>()

/** What it is in Mumbai right now, from the sunrise and sunset of the day */
export const autoMode = (): Mode => window.__mumbaiMode?.(new Date()) ?? 'night'

function readMode(): Mode {
  const m = document.documentElement.dataset.mode as Mode | undefined
  return m && MODES.includes(m) ? m : 'night'
}
const readTheme = (): Theme => (readMode() === 'day' ? 'light' : 'dark')

function apply(m: Mode) {
  if (m === readMode()) return
  const root = document.documentElement
  root.classList.add('theme-anim')
  window.setTimeout(() => root.classList.remove('theme-anim'), 400)
  root.dataset.mode = m
  root.dataset.theme = m === 'day' ? 'light' : 'dark'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', m === 'day' ? '#eef1f5' : '#0a0e16')
  subs.forEach((f) => f())
}

function picked(): boolean {
  try {
    return !!sessionStorage.getItem(KEY)
  } catch {
    return false
  }
}

export function setMode(m: Mode) {
  try {
    if (m === autoMode()) sessionStorage.removeItem(KEY)
    else sessionStorage.setItem(KEY, m)
  } catch {
    /* private mode: the choice just isn't remembered */
  }
  apply(m)
}
export const nextMode = (m: Mode): Mode => MODES[(MODES.indexOf(m) + 1) % MODES.length]

// A page left open moves on with the clock, unless a mode was picked by hand
window.setInterval(() => {
  if (!picked()) apply(autoMode())
}, 60_000)

const sub = (f: () => void) => {
  subs.add(f)
  return () => {
    subs.delete(f)
  }
}
export const useMode = (): Mode => useSyncExternalStore(sub, readMode, () => 'night')
export const useTheme = (): Theme => useSyncExternalStore(sub, readTheme, () => 'dark')
