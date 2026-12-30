import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { track } from '../analytics'
import { holdMusic } from '../audio'
import { REDUCE } from '../scene/motion'
import { useStore } from '../store'

// "Break glass": the sign on the office window that starts the escape game.
// Click: the glass cracks from the sign outwards while the game (public/play, its own page) loads in a frame on top;
// then the 3D room is taken down, and it comes back when the game closes. Once the portfolio itself has loaded, the
// game's files download quietly in the background, so the escape can start soon after the click.
const GAME = `${import.meta.env.BASE_URL}play/index.html#go`
const CRACK_MS = 850

type Net = { saveData?: boolean; effectiveType?: string }
let warmed = false
let stop = false
// Downloads only: the second 3D scene is built on the click, so the portfolio stays smooth and phones keep their memory
async function warm() {
  const net = (navigator as Navigator & { connection?: Net }).connection
  if (warmed || net?.saveData || /2g|3g/.test(net?.effectiveType ?? '')) return
  warmed = true
  try {
    const base = `${import.meta.env.BASE_URL}play/`
    const small = Math.min(screen.width, screen.height) < 700
    const list = ((await (await fetch(`${base}files.json`)).json()) as { small: string[]; full: string[] })[small ? 'small' : 'full']
    const next = async () => {
      for (let f = list.shift(); f && !stop; f = list.shift())
        await fetch(base + f, { priority: 'low' } as RequestInit).then((r) => r.arrayBuffer()).catch(() => {})
    }
    await Promise.all([next(), next(), next()])
  } catch {
    /* it will load on the click instead */
  }
}

declare global {
  interface Window {
    __escapeAudio?: AudioContext
  }
}

type Msg = { ready?: 1; close?: 1; study?: string; track?: [string, string?] }

// One crack pattern: rays that wander outwards, joined by a few broken rings
function crack(x: number, y: number, w: number, h: number) {
  const far = Math.hypot(Math.max(x, w - x), Math.max(y, h - y)) + 40
  const n = 15
  const rays = Array.from({ length: n }, (_, i) => {
    let a = ((i + (Math.random() - 0.5) * 0.7) / n) * Math.PI * 2
    let r = 0
    const pts: [number, number][] = [[x, y]]
    while (r < far) {
      r += 26 + Math.random() * 40 + r * 0.32
      a += (Math.random() - 0.5) * 0.16
      pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r])
    }
    return pts
  })
  const line = (p: [number, number][]) => 'M' + p.map(([a, b]) => `${a.toFixed(1)} ${b.toFixed(1)}`).join('L')
  const rings: string[] = []
  for (let k = 1; k < 5; k++)
    for (let i = 0; i < n; i++) {
      const p = rays[i][k]
      const q = rays[(i + 1) % n][k]
      if (p && q && Math.random() < 0.8 - k * 0.12) rings.push(line([p, q]))
    }
  return { rays: rays.map(line), rings }
}

// The sound of it, made here so that nothing has to be downloaded first
function crackSound(ac: AudioContext) {
  const t = ac.currentTime
  const len = Math.floor(ac.sampleRate * 0.9)
  const buf = ac.createBuffer(1, len, ac.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ac.sampleRate * 0.028))
  for (let k = 0; k < 26; k++) {
    const at = Math.floor(Math.random() ** 1.6 * 0.7 * ac.sampleRate)
    const f = 2600 + Math.random() * 5200
    const v = 0.35 * Math.random()
    for (let i = 0; i < 5200 && at + i < len; i++) d[at + i] += Math.sin((i / ac.sampleRate) * f * 6.283) * v * Math.exp(-i / 700)
  }
  const s = ac.createBufferSource()
  const hp = ac.createBiquadFilter()
  const g = ac.createGain()
  hp.type = 'highpass'
  hp.frequency.value = 900
  g.gain.value = 0.32
  s.buffer = buf
  s.connect(hp).connect(g).connect(ac.destination)
  s.start(t)
}

export default function Escape() {
  const [hit, setHit] = useState<{ x: number; y: number; w: number; h: number; lines: ReturnType<typeof crack> } | null>(null)
  const [shown, setShown] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const frame = useRef<HTMLIFrameElement>(null)
  const since = useRef(0)
  const sign = useRef<HTMLButtonElement>(null)
  const study = useRef<string | null>(null)
  const explore = useStore((s) => s.explore)
  const active = useStore((s) => s.active)
  const setPlaying = useStore((s) => s.setPlaying)
  const [top, setTop] = useState(true)

  // The sign belongs to the opening screen only
  useEffect(() => {
    const f = () => setTop(window.scrollY < window.innerHeight * 0.12)
    f()
    window.addEventListener('scroll', f, { passive: true })
    return () => window.removeEventListener('scroll', f)
  }, [])

  // Start on the game's files as soon as the portfolio has finished loading
  useEffect(() => {
    const t = window.setInterval(() => {
      const boot = document.getElementById('boot')
      if (boot && !boot.classList.contains('is-done')) return
      window.clearInterval(t)
      window.setTimeout(() => void warm(), 600)
    }, 300)
    return () => window.clearInterval(t)
  }, [])

  // Shared links to a case study (…/portfolio/#case-iqigai), used by the game when it is opened on its own
  useEffect(() => {
    const m = /^#case-([a-z-]+)$/.exec(window.location.hash)
    if (m) useStore.getState().setActive(m[1])
  }, [])

  const open = (e: MouseEvent<HTMLButtonElement>) => {
    if (hit) return
    stop = true // whatever is left loads with the game
    const r = e.currentTarget.getBoundingClientRect()
    const x = e.clientX || r.left + r.width / 2
    const y = e.clientY || r.top + r.height / 2
    const w = window.innerWidth
    const h = window.innerHeight
    track('game_open', 'break-glass')
    try {
      // made during the click, so that phones let the escape start with sound
      const ac = new AudioContext()
      void ac.resume()
      window.__escapeAudio = ac
      if (!REDUCE) crackSound(ac)
    } catch {
      window.__escapeAudio = undefined
    }
    holdMusic(true)
    study.current = null
    since.current = performance.now()
    setHit({ x, y, w, h, lines: crack(x, y, w, h) })
    window.history.pushState({ game: 1 }, '')
  }

  const loaded = () => {
    const wait = REDUCE ? 0 : Math.max(0, CRACK_MS - (performance.now() - since.current))
    window.setTimeout(() => {
      setShown(true)
      frame.current?.contentWindow?.focus()
      window.setTimeout(() => setPlaying(true), 420) // hidden behind the game now
    }, wait)
  }

  const finish = useCallback(() => {
    setPlaying(false) // the room comes back first, under the closing game
    void window.__escapeAudio?.close().catch(() => {})
    window.__escapeAudio = undefined
    setLeaving(true)
    window.setTimeout(() => {
      setHit(null)
      setShown(false)
      setLeaving(false)
      holdMusic(false)
      if (study.current) useStore.getState().setActive(study.current)
      else sign.current?.focus({ preventScroll: true })
    }, 900)
  }, [setPlaying])

  // Messages from the game, and the browser's own back button
  useEffect(() => {
    if (!hit) return
    const onMsg = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return
      const m = (e.data as { escape?: Msg } | null)?.escape
      if (!m) return
      if (m.track) track(String(m.track[0]).slice(0, 40), m.track[1] && String(m.track[1]).slice(0, 40))
      if (m.close) {
        study.current = typeof m.study === 'string' ? m.study : null
        window.history.back()
      }
    }
    const root = document.documentElement
    const was = root.style.overflow
    root.style.overflow = 'hidden'
    document.getElementById('root')?.setAttribute('inert', '')
    window.addEventListener('message', onMsg)
    window.addEventListener('popstate', finish)
    return () => {
      root.style.overflow = was
      document.getElementById('root')?.removeAttribute('inert')
      window.removeEventListener('message', onMsg)
      window.removeEventListener('popstate', finish)
    }
  }, [hit, finish])

  const hidden = !top || !!explore || !!active || !!hit
  return (
    <>
      <button
        id="break-glass"
        ref={sign}
        type="button"
        className={`bg-sign${hidden ? ' is-off' : ''}`}
        tabIndex={hidden ? -1 : 0}
        aria-label="Break glass to escape the office. Starts a short 3D game."
        onClick={open}
      >
        <span className="bg-plate">
          <b>Break glass</b>
          <small>to escape the office</small>
        </span>
      </button>
      {hit &&
        createPortal(
          <div className={`bg-over${shown ? ' is-shown' : ''}${leaving ? ' is-leaving' : ''}`} role="dialog" aria-modal="true" aria-label="Escape the office, a short 3D game">
            {!REDUCE && (
              <svg className="bg-crack" viewBox={`0 0 ${hit.w} ${hit.h}`} preserveAspectRatio="none" aria-hidden="true">
                <defs>
                  <radialGradient id="bg-hit" gradientUnits="userSpaceOnUse" cx={hit.x} cy={hit.y} r="190">
                    <stop offset="0" stopColor="#fff" stopOpacity=".75" />
                    <stop offset=".25" stopColor="#fff" stopOpacity=".28" />
                    <stop offset="1" stopColor="#fff" stopOpacity="0" />
                  </radialGradient>
                </defs>
                <circle className="bg-flash" cx={hit.x} cy={hit.y} r="190" fill="url(#bg-hit)" />
                {hit.lines.rays.map((d, i) => (
                  <g key={i} style={{ animationDelay: `${i % 4 * 22}ms` }}>
                    <path d={d} pathLength={1} className="bg-dark" />
                    <path d={d} pathLength={1} />
                  </g>
                ))}
                {hit.lines.rings.map((d, i) => (
                  <g key={`r${i}`} className="bg-ring" style={{ animationDelay: `${120 + (i % 7) * 40}ms` }}>
                    <path d={d} pathLength={1} className="bg-dark" />
                    <path d={d} pathLength={1} />
                  </g>
                ))}
              </svg>
            )}
            <iframe ref={frame} src={GAME} title="Escape the office" allow="autoplay; fullscreen" onLoad={loaded} />
          </div>,
          document.body,
        )}
    </>
  )
}
