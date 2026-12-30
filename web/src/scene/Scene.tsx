import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import Avatar from './Avatar'
import { stickerRefs } from './SuitItems'
import { Room, clampToRoom, toWorld, LOOK_AT } from './Room'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { useStore } from '../store'
import { orbit } from './orbit'
import { TOUR } from './tour'
import { useMode, useTheme, type Mode } from '../theme'

// Hero scene: gradient backdrop, lights, the clay bust (Bust.tsx) wearing project stickers
// (Stickers.tsx), and a camera that moves with page scroll.
// Phase 2: swap <Bust /> for a real avatar (glb) if wanted; the stickers and camera carry over.

// Vertical gradient backdrop (sage -> sand), wraps the camera
const BG: Record<string, [string, string]> = {
  sage: ['#6f906f', '#dbd3b5'], // current
  slate: ['#2b3a4f', '#9fb0c4'],
  ink: ['#141a26', '#3b4a63'],
  warm: ['#c9b79c', '#f1e9dc'],
  indigo: ['#3a3f6b', '#b9b4d6'],
  // AI-themed, minimal (compare with ?bg=midnight etc.)
  midnight: ['#0b1220', '#1d3557'],
  graphite: ['#12161c', '#2a3440'],
  mist: ['#e8edf3', '#f8fafc'],
  paper: ['#eef0f6', '#fbfbfd'],
}
const bgParam = new URLSearchParams(location.search).get('bg')
// light mode backdrop: soft cool grey, so the navy suit and wooden desk still read clearly
const LIGHT_BG: [string, string] = ['#c9d1dc', '#f3f5f8']

function GradientBackground() {
  const theme = useTheme()
  const uniforms = useMemo(
    () => ({
      uTop: { value: new THREE.Color() },
      uBottom: { value: new THREE.Color() },
      uSteep: { value: 1.4 },
    }),
    []
  )
  const [top, bottom] = theme === 'light' ? LIGHT_BG : BG[bgParam || 'graphite'] || BG.graphite
  uniforms.uTop.value.set(top)
  uniforms.uBottom.value.set(bottom)
  return (
    <mesh scale={100}>
      <sphereGeometry args={[1, 32, 32]} />
      <shaderMaterial
        side={THREE.BackSide}
        depthWrite={false}
        uniforms={uniforms}
        vertexShader={/* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `}
        fragmentShader={/* glsl */ `
          uniform vec3 uTop;
          uniform vec3 uBottom;
          uniform float uSteep;
          varying vec3 vDir;
          void main() {
            float t = clamp(vDir.y * uSteep * 0.5 + 0.5, 0.0, 1.0);
            vec3 col = mix(uBottom, uTop, t);
            // faint grid on the far wall, fades out toward the poles
            vec2 g = vec2(atan(vDir.x, vDir.z) * 24.0, vDir.y * 24.0);
            vec2 f = abs(fract(g) - 0.5);
            float line = smoothstep(0.47, 0.5, max(f.x, f.y)) * (1.0 - abs(vDir.y)) * 0.06;
            float lum = dot(col, vec3(0.299, 0.587, 0.114));
            col += (lum < 0.5 ? 1.0 : -1.0) * line;
            gl_FragColor = vec4(col, 1.0);
          }
        `}
      />
    </mesh>
  )
}

// Lights for the avatar only (the room's own light is baked into its textures). They copy where the light comes
// from in the room (at sunset, a low sun over the sea): by day the sun stands behind him over the skyline and the floor bounces warm light back up;
// by night he is lit by the paper lantern and pendants, with the neon sign catching his shoulder from behind.
type Dir = { at: [number, number, number]; k: number; c: string }
const LIGHTING: Record<Mode, { hemi: [string, string, number]; dirs: Dir[]; env: number; face: number }> = {
  day: {
    hemi: ['#fff4e6', '#c08a55', 1.55],
    dirs: [
      { at: [0.7, 5, -8.7], k: 2.6, c: '#ffdcae' }, // sun, from behind
      { at: [-7, 4, 1.5], k: 0.9, c: '#cfe4ff' }, // sky through the left window
      { at: [3, 3.5, 7], k: 1.05, c: '#ffe8d0' }, // bounce from the room in front of him
    ],
    env: 0.28,
    face: 0.25,
  },
  sunset: {
    hemi: ['#ffcbae', '#6b3a24', 1.05],
    dirs: [
      { at: [-2.7, 3.4, -9.6], k: 4.2, c: '#ff8d42' }, // low sun over the sea, behind him
      { at: [-6, 4.5, 4], k: 0.95, c: '#ffa796' }, // pink sky
      { at: [5, 5.5, 4.5], k: 1.3, c: '#ffcf9f' }, // lantern, just switched on
      { at: [3, 5, -6], k: 0.5, c: '#3fe6cb' }, // neon sign
    ],
    env: 0.16,
    face: 1.7,
  },
  night: {
    hemi: ['#ffe0c2', '#5a3826', 0.95],
    dirs: [
      { at: [5, 5.5, 4.5], k: 2.05, c: '#ffd2a6' }, // lantern
      { at: [-2.5, 6, -5], k: 1.1, c: '#ffcf9b' }, // desk pendant behind him
      { at: [3, 5, -6], k: 0.9, c: '#3fe6cb' }, // neon sign
      { at: [-6, 3, 3], k: 0.6, c: '#93a6e8' }, // night sky
    ],
    env: 0.12,
    face: 2.6,
  },
}
function Lights() {
  const l = LIGHTING[useMode()]
  const face = useMemo(() => {
    const t = new THREE.Object3D()
    t.position.set(0, FACE_Y + 0.25, 0)
    return t
  }, [])
  return (
    <>
      {/* soft portrait light on the face only, so it stays readable at night while the suit keeps the room's mood */}
      <primitive object={face} />
      <spotLight position={[1.3, 4.7, 4.6]} target={face} angle={0.2} penumbra={1} decay={0} intensity={l.face} color="#ffe9d6" />
      <hemisphereLight args={l.hemi} key={l.hemi[0]} />
      {l.dirs.map((d) => (
        <directionalLight key={d.c} position={d.at} intensity={d.k} color={d.c} />
      ))}
    </>
  )
}

// Soft studio reflections, kept low so the avatar takes his light from the room.
function Env() {
  const gl = useThree((t) => t.gl)
  const scene = useThree((t) => t.scene)
  const mode = useMode()
  useMemo(() => {
    const pm = new THREE.PMREMGenerator(gl)
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture
    pm.dispose()
  }, [gl, scene])
  useEffect(() => {
    scene.environmentIntensity = LIGHTING[mode].env
  }, [scene, mode])
  return null
}

// Scroll-driven camera: hero frames the face and shoulders, drifts down the body as you scroll, and pulls
// back to show the whole figure at the end. While a résumé block is on screen it flies in to that item.
const FACE_Y = 3.4
const FOCUS: Record<string, { dist: number; side: number }> = {
  iqigai: { dist: 3.4, side: 0.6 },
  xaviers: { dist: 3.0, side: 0.4 },
  foyr: { dist: 3.6, side: 0.2 },
  te: { dist: 3.2, side: 0.4 },
  mx: { dist: 3.4, side: 0.6 },
  bocconi: { dist: 4.0, side: 0.6 },
}
// While reading, the page column covers the right side, so the camera slides right until its subject stands in the
// middle of the open space on the left. `d` is how far back it stands, `up` how much it looks down.
// `yaw` walks the camera round its subject (radians, negative = from the left), to look past Vishal.
const READ: Record<string, { d: number; up: number; yaw?: number }> = {
  iqigai: { d: 4.4, up: 0.35 }, foyr: { d: 4.6, up: 0.35, yaw: -0.62 }, te: { d: 4.0, up: 0.45 }, mx: { d: 4.4, up: 0.35 },
  xaviers: { d: 3.9, up: 0.4 }, bocconi: { d: 5.0, up: 1.0 }, brief: { d: 3.7, up: 0.7, yaw: 0.3 }, garu: { d: 3.4, up: 0.3 },
  board: { d: 4.6, up: 0 }, award: { d: 4.4, up: 0 }, me: { d: 7.8, up: 0.15 },
}
const CASE_FOCUS: Record<string, string> = {
  iqigai: 'iqigai', 'foyr-ideate': 'foyr', 'total-environment': 'te', 'mx-player': 'mx',
  'indian-market-brief': 'brief', 'garu-animated-video': 'garu', 'pmpo-portal': 'board',
}
// Where a subject is; false when it isn't in the room
function subject(id: string, out: THREE.Vector3): boolean {
  if (id === 'me') return !!out.set(0, 2.55, 0)
  if (LOOK_AT[id]) return !!out.set(...toWorld(...LOOK_AT[id]))
  const g = stickerRefs.get(id)
  if (g) g.getWorldPosition(out)
  return !!g
}
// Drag (mouse) or swipe sideways (touch) to look around the scene. Outside explore mode it eases back on
// release; in explore mode it stays where you leave it, goes all the way round, and the wheel zooms.
const SKIP = 'a,button,input,textarea,select,[role="dialog"],.cm-modal,.case-modal,.chip,.explore-bar'
function useOrbitInput() {
  useEffect(() => {
    const start = (x: number, y: number, t: EventTarget | null) => {
      if (useStore.getState().active) return false
      if (t instanceof Element && t.closest(SKIP)) return false
      orbit.down = true
      orbit.x = x
      orbit.y = y
      return true
    }
    const move = (x: number, y: number, touch: boolean) => {
      if (!orbit.down) return
      const dx = x - orbit.x
      const dy = y - orbit.y
      orbit.x = x
      orbit.y = y
      if (useStore.getState().explore) {
        orbit.ty -= dx * 0.008
        orbit.tp = THREE.MathUtils.clamp(orbit.tp + dy * 0.004, -0.5, 0.6)
        return
      }
      if (touch && Math.abs(dy) > Math.abs(dx) * 1.5) return // a vertical swipe is just scrolling
      orbit.ty = THREE.MathUtils.clamp(orbit.ty - dx * 0.006, -1.2, 1.2)
      if (!touch) orbit.tp = THREE.MathUtils.clamp(orbit.tp + dy * 0.003, -0.35, 0.35)
    }
    const up = () => { orbit.down = false }
    const wheel = (e: WheelEvent) => {
      if (!useStore.getState().explore) return
      e.preventDefault()
      orbit.tz = THREE.MathUtils.clamp(orbit.tz * Math.exp(e.deltaY * 0.001), 0.45, 1.7)
    }
    const pd = (e: PointerEvent) => { if (e.pointerType === 'mouse' && e.button === 0) start(e.clientX, e.clientY, e.target) }
    const pm = (e: PointerEvent) => { if (e.pointerType === 'mouse') move(e.clientX, e.clientY, false) }
    const ts = (e: TouchEvent) => { const t = e.touches[0]; if (t) start(t.clientX, t.clientY, e.target) }
    const tm = (e: TouchEvent) => { const t = e.touches[0]; if (t) move(t.clientX, t.clientY, true) }
    window.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('pointerdown', pd)
    window.addEventListener('pointermove', pm)
    window.addEventListener('pointerup', up)
    window.addEventListener('touchstart', ts, { passive: true })
    window.addEventListener('touchmove', tm, { passive: true })
    window.addEventListener('touchend', up)
    window.addEventListener('touchcancel', up)
    return () => {
      window.removeEventListener('wheel', wheel)
      window.removeEventListener('pointerdown', pd)
      window.removeEventListener('pointermove', pm)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('touchstart', ts)
      window.removeEventListener('touchmove', tm)
      window.removeEventListener('touchend', up)
      window.removeEventListener('touchcancel', up)
    }
  }, [])
}

const UP = new THREE.Vector3(0, 1, 0)
const NO_POINTER = { x: 0, y: 0 }
const DESK_CENTER = new THREE.Vector3(...toWorld(-0.9, -2.3, 1.05))
function CameraRig() {
  useOrbitInput()
  const target = useMemo(() => new THREE.Vector3(0, FACE_Y, 0), [])
  const wantTarget = useMemo(() => new THREE.Vector3(), [])
  const wantPos = useMemo(() => new THREE.Vector3(), [])
  const zoom = useRef(0)
  const focusAmt = useRef(0)
  const focusD = useRef(4.6)
  const focusUp = useRef(0.2)
  const focusYaw = useRef(0)
  const heroLiftRef = useRef(0.95)
  const born = useRef(0) // frames since the scene appeared: it also comes back after the game, already framed
  const focusPt = useMemo(() => new THREE.Vector3(), [])
  const tmp = useMemo(() => new THREE.Vector3(), [])
  useFrame((state, delta) => {
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight)
    const p = Math.min(1, Math.max(0, window.scrollY / max))
    const cam = state.camera
    // Portrait screens (phones) need the camera further back so the figure fits the narrow width
    const aspect = state.size.width / state.size.height
    const back = Math.max(0, 1.05 - aspect) * 4.4
    // Touch screens have no hover: a tap would otherwise count as "the cursor moved away" and swing the camera.
    // On phones the pointer is held at the centre, which keeps the close-up framing the page opens with.
    const ptr = aspect < 1.05 ? NO_POINTER : state.pointer

    // Hero: the closer the cursor is to the face, the closer the camera dollies in (top of the page only).
    const atTop = window.scrollY < window.innerHeight * 0.4 && !useStore.getState().active
    const d = Math.hypot(ptr.x * 1.1, (ptr.y - 0.05) * 1.4)
    const want = atTop ? THREE.MathUtils.smoothstep(0.9 - d, 0, 0.4) : 0
    zoom.current = document.getElementById('boot') ? want : THREE.MathUtils.lerp(zoom.current, want, 0.06)
    const z = zoom.current

    const drift = Math.min(1, p * 2.2)
    const end = THREE.MathUtils.smoothstep(p, 0.82, 1) // pull back to the full figure at the very end
    wantPos.set(
      THREE.MathUtils.lerp(0, -1.0, drift) * (1 - end) + ptr.x * 0.5 * z,
      THREE.MathUtils.lerp(FACE_Y + 0.1, 3.0, drift) * (1 - end) + 2.2 * end + ptr.y * 0.3 * z,
      THREE.MathUtils.lerp(5.4, 6.7, drift) * (1 - end) + 11 * end - 0.7 * z + back
    )
    wantTarget.set(ptr.x * 0.25 * z, THREE.MathUtils.lerp(FACE_Y, 3.0, drift) * (1 - end) + 2.1 * end + ptr.y * 0.2 * z, 0)

    // Hero on wide screens: pull back and look right of Vishal so the platform and desk fit beside the About card
    const pull = aspect >= 1.05 ? (1 - drift) * (1 - end) : 0
    wantPos.x += 1.5 * pull
    wantTarget.x += 1.5 * pull
    wantTarget.y -= 1.5 * pull
    wantPos.y -= 1.6 * pull
    wantPos.z += 5.2 * pull

    // Wide screens, below the hero: stand Vishal in the open space left of the page column, never behind it
    if (aspect >= 1.05 && window.innerWidth >= 1100) {
      const s = 0.354 * aspect * 0.5 * wantPos.z * drift
      wantPos.x += s
      wantTarget.x += s
    }

    // Phones: the About card (hero) and the footer (end) cover the lower half, so lift the figure into the open top half
    if (aspect < 1.05) {
      // Hero: measure where the About card starts and keep his folded hands (about 46% down at lift 0.95) above it,
      // with a clear gap, whatever the phone size or font. A taller card pushes him up; a shorter one lets him sit lower.
      // Only measured while the card is compact: when "Read more" grows it upward, the figure stays put
      // (the open card simply covers more of him) instead of the camera swinging to a new angle.
      let heroLift = heroLiftRef.current
      const card = document.querySelector('.hero .about')
      if (card && card.classList.contains('is-min')) {
        const f = card.getBoundingClientRect().top / window.innerHeight
        heroLift = THREE.MathUtils.clamp(0.95 + (0.46 - (f - 0.055)) * 0.708 * Math.max(wantPos.z, 6), 0.3, 2.2)
        heroLiftRef.current = heroLift
      }
      const lift = heroLift * (1 - drift) * (1 - end) + 1.0 * end
      wantTarget.y -= lift
      wantPos.y -= lift
    }

    const ex = useStore.getState().explore
    if (ex) {
      // Explore mode: free views instead of the scroll camera
      const dk = DESK_CENTER
      if (ex === 'tour') {
        const stop = TOUR[useStore.getState().tourIdx % TOUR.length]
        const it = stickerRefs.get(stop.id)
        if (stop.me === 'face') {
          wantTarget.set(0, FACE_Y - 0.05, 0)
          wantPos.set(0.5, FACE_Y + 0.1, 3.7 + back * 1.4)
        } else if (stop.me === 'body') {
          wantTarget.set(0, 2.7, 0)
          wantPos.set(1.6, 3.0, 6.0 + back * 1.5)
        } else if (it) {
          it.getWorldPosition(focusPt)
          const fo = FOCUS[stop.id] ?? { dist: 2.4, side: 0.5 }
          // frame the item in the upper part of the screen so the tour card under it never covers it
          const lift = fo.dist * (aspect < 1.05 ? 0.2 : 0.15)
          wantTarget.set(focusPt.x, focusPt.y - lift, focusPt.z)
          wantPos.set(focusPt.x + fo.side, focusPt.y + 0.12, focusPt.z + fo.dist + back * 0.5)
        }
      } else if (ex === 'desk') {
        wantTarget.set(dk.x, dk.y - 0.1, dk.z)
        wantPos.set(dk.x + 0.4, dk.y + 0.5, dk.z + 4.6 + back * 1.3)
      } else if (ex === 'wide') {
        wantTarget.set(1.2, 2.4, 0)
        wantPos.set(1.2, 3.4, 11.5 + back * 2)
      } else {
        wantTarget.set(0, 2.7, 0)
        wantPos.set(0, 3.0, 6.6 + back * 1.5)
      }
      wantPos.sub(wantTarget).multiplyScalar(orbit.zoom).add(wantTarget)
    }

    const { active, focus } = useStore.getState()
    const focusId = active ? CASE_FOCUS[active] ?? 'me' : focus
    const wide = aspect >= 1.05 && window.innerWidth >= 1100
    const on = !ex && wide && !!focusId && (active || !atTop) && (active || end < 0.5) && subject(focusId, tmp)
    if (on) {
      // glide from one subject to the next instead of jumping
      if (focusAmt.current < 0.02) focusPt.copy(tmp)
      else focusPt.lerp(tmp, 1 - Math.exp(-Math.min(delta, 0.1) * 3.2))
      const r = READ[focusId!] ?? { d: 4.6, up: 0.2 }
      const g = 1 - Math.exp(-Math.min(delta, 0.1) * 3.2)
      focusD.current = THREE.MathUtils.lerp(focusD.current, r.d, g)
      focusUp.current = THREE.MathUtils.lerp(focusUp.current, r.up, g)
      focusYaw.current = THREE.MathUtils.lerp(focusYaw.current, r.yaw ?? 0, g)
    }
    focusAmt.current = THREE.MathUtils.lerp(focusAmt.current, on ? 1 : 0, 1 - Math.exp(-Math.min(delta, 0.1) * 3.2))
    const f = focusAmt.current
    if (f > 0.001) {
      const side = 0.354 * aspect * (active ? 0.56 : 0.5) * focusD.current
      const sy = Math.sin(focusYaw.current)
      const cy = Math.cos(focusYaw.current)
      const sx = side * cy // the camera's own right, so the subject lands in the same spot from any angle
      const sz = -side * sy
      tmp.set(focusPt.x + sx + sy * focusD.current, focusPt.y + focusUp.current, focusPt.z + sz + cy * focusD.current)
      wantPos.lerp(tmp, f)
      tmp.set(focusPt.x + sx, focusPt.y, focusPt.z + sz)
      wantTarget.lerp(tmp, f)
    }

    // ease the drag offset back to centre once let go, and apply it around the look-at point
    if (!orbit.down && !ex) {
      orbit.ty = THREE.MathUtils.lerp(orbit.ty, 0, 0.03)
      orbit.tp = THREE.MathUtils.lerp(orbit.tp, 0, 0.03)
    }
    orbit.zoom = THREE.MathUtils.lerp(orbit.zoom, ex ? orbit.tz : 1, 0.12)
    orbit.yaw = THREE.MathUtils.lerp(orbit.yaw, orbit.ty, 0.15)
    orbit.pitch = THREE.MathUtils.lerp(orbit.pitch, orbit.tp, 0.15)
    if (Math.abs(orbit.yaw) > 1e-4 || Math.abs(orbit.pitch) > 1e-4) {
      tmp.copy(wantPos).sub(wantTarget)
      tmp.applyAxisAngle(UP, orbit.yaw)
      tmp.y += Math.sin(orbit.pitch) * tmp.length()
      wantPos.copy(wantTarget).add(tmp)
    }

    // Tour moves glide with time-based damping (same feel at any frame rate); everything else keeps the snappier follow
    // While the poster loader (#boot) still covers the page, jump straight to the framing instead of gliding,
    // so the scene it fades into is already settled (no rise from the default camera position)
    const booting = !!document.getElementById('boot') || born.current++ < 20
    const k = booting ? 1 : ex === 'tour' ? 1 - Math.exp(-Math.min(delta, 0.1) * 2.4) : 1 - Math.exp(-Math.min(delta, 0.1) * 5)
    clampToRoom(wantPos) // walls are never crossed, so the outside of the room stays hidden
    cam.position.lerp(wantPos, k)
    target.lerp(wantTarget, k)
    cam.lookAt(target)
  })
  return null
}

// The "Break glass" sign (src/ui/Escape.tsx) is a normal button, kept on the window as the camera moves.
// Two windows, because phones only see the one on the left. Blender metres.
const SIGN_WIDE = new THREE.Vector3(...toWorld(-3.98, 0.95, 1.98))
const SIGN_TALL = new THREE.Vector3(...toWorld(-0.95, -2.9, 2.42))
function SignAnchor() {
  const v = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ camera, size }) => {
    const el = document.getElementById('break-glass')
    if (!el) return
    const tall = size.width / size.height < 1.05
    v.copy(tall ? SIGN_TALL : SIGN_WIDE)
    const far = v.distanceTo(camera.position)
    v.project(camera)
    const w = el.offsetWidth / 2
    const h = el.offsetHeight / 2
    const x = THREE.MathUtils.clamp((v.x * 0.5 + 0.5) * size.width, w + 8, size.width - w - 8)
    const y = Math.max((-v.y * 0.5 + 0.5) * size.height, h + 78) // never under the top bar
    const k = tall ? 1 : THREE.MathUtils.clamp(15 / far, 0.85, 1.15)
    el.style.transform = `translate(${(x - w).toFixed(1)}px, ${(y - h).toFixed(1)}px) scale(${k.toFixed(3)})`
    el.dataset.on = v.z < 1 ? '1' : ''
  })
  return null
}

export default function Scene() {
  return (
    <>
      {/* backdrop: minimal ticker, drawn behind the canvas (TickerBackdrop.tsx) */}
      <Lights />
      <Env />
      <Avatar />
      <Room />
      <CameraRig />
      <SignAnchor />
    </>
  )
}
