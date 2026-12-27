import { useDeferredValue, useEffect, useMemo } from 'react'
import { useLoader, useThree } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { useStore } from '../store'
import { useMode } from '../theme'
import { HEIGHT as H } from './Avatar'
import { BASE, Hot } from './SuitItems'

// Vishal's room, modelled and lit in Blender. Its light is baked into two texture atlases (shell + furniture),
// so the browser only draws unlit surfaces: it looks like the render and costs almost nothing per frame.
// There is one bake per time of day (day, sunset, night); src/theme.ts decides which one, from the time in Mumbai.

const M = H / 1.75 // world units per metre (Vishal is 1.75 m)
const SPOT: [number, number] = [-0.35, 0.25] // where he stands, in Blender metres
const YAW = 0.586 // turns the room so the scroll camera looks into the glass corner

// Phones get a lighter copy (about half the download, a quarter of the texture memory). index.html decides, because
// it also starts these downloads early; the check here is only a fallback.
declare global {
  interface Window {
    __lite?: boolean
  }
}
const S = (window.__lite ?? Math.min(window.screen.width, window.screen.height) < 700) ? '_s' : ''

const c = Math.cos(YAW)
const s = Math.sin(YAW)
/** Blender metres (z up) -> site world units */
export function toWorld(x: number, y: number, z: number): [number, number, number] {
  const lx = -(x - SPOT[0])
  const lz = y - SPOT[1]
  return [(lx * c + lz * s) * M, z * M, (-lx * s + lz * c) * M]
}
/** Keep the camera inside the four walls, so the outside of the room is never seen */
export function clampToRoom(p: THREE.Vector3) {
  const px = p.x / M
  const pz = p.z / M
  const lx = px * c - pz * s
  const lz = px * s + pz * c
  const bx = THREE.MathUtils.clamp(-lx + SPOT[0], -3.6, 3.3)
  const by = THREE.MathUtils.clamp(lz + SPOT[1], -2.6, 4.2)
  const [wx, , wz] = toWorld(bx, by, 0)
  p.set(wx, THREE.MathUtils.clamp(p.y, 0.25 * M, 2.95 * M), wz)
}

const ok = () => {
  if (useStore.getState().active) return false
  if (useStore.getState().explore) return true
  if (window.innerWidth / window.innerHeight < 1.05) return false
  return window.scrollY / Math.max(1, document.documentElement.scrollHeight - window.innerHeight) < 0.9
}

const SPOTS: { id: string; label: string; at: [number, number, number]; hit: number; slug?: string; scrollTo?: string }[] = [
  { id: 'iqigai', label: 'iqigai by Fractal', at: [-3.36, -1.2, 1.13], hit: 0.28, slug: 'iqigai' },
  { id: 'mx', label: 'Amazon MX Player', at: [-3.3, 0.3, 1.03], hit: 0.3, slug: 'mx-player' },
  { id: 'foyr', label: 'Foyr Ideate', at: [-0.32, -1.07, 0.95], hit: 0.36, slug: 'foyr-ideate' },
  { id: 'te', label: 'Total Environment', at: [0.12, -2.3, 1.0], hit: 0.28, slug: 'total-environment' },
  { id: 'xaviers', label: "St. Xavier's College", at: [-1.95, -2.05, 1.05], hit: 0.26, scrollTo: 'education' },
  { id: 'bocconi', label: 'SDA Bocconi', at: [0.84, -1.62, 0.28], hit: 0.36, scrollTo: 'education' },
]

// Logos and leaves keep their own pictures, so they are tinted to match the light of the moment
const WHITE = new THREE.Color(1, 1, 1)
const TINT = {
  day: { img: new THREE.Color(1, 0.98, 0.95), leaf: new THREE.Color(1.0, 0.97, 0.88) },
  sunset: { img: new THREE.Color(0.9, 0.7, 0.56), leaf: new THREE.Color(0.7, 0.47, 0.3) },
  night: { img: new THREE.Color(0.6, 0.52, 0.45), leaf: new THREE.Color(0.3, 0.26, 0.2) },
}

// Things the camera can look at while scrolling, besides the clickable logo objects (Blender metres)
export const LOOK_AT: Record<string, [number, number, number]> = {
  brief: [-0.95, -2.45, 1.2], // left monitor: the market brief
  garu: [0.42, -2.12, 1.0],
  board: [-3.9, -2.07, 1.8], // idea / build / ship board
  award: [-3.3, -2.8, 1.65], // two-star award, top of the bookcase
}

export function Room() {
  // Deferred: when the theme changes, the old room stays on screen until the other set of textures has arrived
  const mode = useDeferredValue(useMode())
  const day = mode === 'day'
  const gl = useThree((t) => t.gl)
  const { scene } = useGLTF(`${BASE}models/room${S}.glb`)
  const [shell, furn, pano] = useLoader(THREE.TextureLoader, ['shell', 'furn', 'pano'].map((n) => `${BASE}room/${n}_${mode}${S}.webp`))

  const mats = useMemo(() => ({
    shell: new THREE.MeshBasicMaterial({ toneMapped: false }),
    furn: new THREE.MeshBasicMaterial({ toneMapped: false }),
  }), [])

  useEffect(() => {
    for (const t of [shell, furn]) {
      t.flipY = false
      t.colorSpace = THREE.SRGBColorSpace
      t.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy())
      t.needsUpdate = true
    }
    pano.colorSpace = THREE.SRGBColorSpace
    pano.needsUpdate = true
    mats.shell.map = shell
    mats.furn.map = furn
    mats.shell.needsUpdate = mats.furn.needsUpdate = true
    scene.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      const chain: string[] = []
      for (let p: THREE.Object3D | null = m; p; p = p.parent) chain.push(p.name)
      const n = chain.join('|')
      if (n.includes('ROOM_shell')) m.material = mats.shell
      else if (n.includes('ROOM_furn')) m.material = mats.furn
      else {
        // logos, screens and leaves keep their own picture; tint them to match the time of day
        const src = (m.userData.src ??= m.material) as THREE.MeshStandardMaterial
        const img = n.includes('IMG_')
        const lit = src.name.startsWith('Scr_')
        const basic = (m.userData.basic ??= new THREE.MeshBasicMaterial({
          map: src.map ?? src.emissiveMap,
          color: src.map || src.emissiveMap ? '#ffffff' : src.color,
          transparent: img && !lit,
          alphaTest: img ? 0 : 0.4,
          side: img ? THREE.FrontSide : THREE.DoubleSide,
          toneMapped: false,
        })) as THREE.MeshBasicMaterial
        const base = src.map || src.emissiveMap ? new THREE.Color('#ffffff') : src.color.clone()
        const tint = lit ? WHITE : img ? TINT[mode].img : TINT[mode].leaf
        basic.color.copy(base.multiply(tint))
        m.material = basic
      }
    })
  }, [scene, shell, furn, pano, mats, gl, mode])

  const inner = toWorld(0, 0, 0)
  return (
    <>
      <group position={inner} rotation={[0, YAW + Math.PI, 0]} scale={M}>
        <primitive object={scene} />
      </group>
      <Skyline map={pano} />
      <FootShadow day={day} />
      {SPOTS.map((p) => (
        <Hot key={p.id} id={p.id} label={p.label} slug={p.slug} scrollTo={p.scrollTo} ok={ok} grow={1} float={0} hit={p.hit * M} position={toWorld(...p.at)} labelOffset={[0, 0.42 * M, 0]}>
          <group />
        </Hot>
      ))}
    </>
  )
}

// Mumbai outside the glass: a pre-rendered band of the panorama (sea link, towers, sky) on a far cylinder
const TOP = 0.7
const BOT = 0.36
function Skyline({ map }: { map: THREE.Texture }) {
  const geo = useMemo(() => {
    const th0 = (1 - TOP) * Math.PI
    const len = (TOP - BOT) * Math.PI
    return new THREE.SphereGeometry(240, 96, 32, 0, Math.PI * 2, th0, len)
  }, [])
  return (
    <mesh geometry={geo} position={[0, 1.6 * M, 0]} rotation={[0, YAW + Math.PI + PANO_YAW, 0]} scale={[-1, 1, 1]} renderOrder={-10} frustumCulled={false}>
      <meshBasicMaterial map={map} toneMapped={false} side={THREE.DoubleSide} depthWrite={false} />
    </mesh>
  )
}
const PANO_YAW = -Math.PI / 2 // the panorama's centre is Blender's +Y

// Soft contact shadow, so Vishal stands on the rug instead of hovering over it
function FootShadow({ day }: { day: boolean }) {
  const tex = useMemo(() => {
    const cv = document.createElement('canvas')
    cv.width = cv.height = 128
    const g = cv.getContext('2d')!
    const gr = g.createRadialGradient(64, 64, 6, 64, 64, 62)
    gr.addColorStop(0, 'rgba(10,6,4,0.75)')
    gr.addColorStop(0.5, 'rgba(10,6,4,0.32)')
    gr.addColorStop(1, 'rgba(10,6,4,0)')
    g.fillStyle = gr
    g.fillRect(0, 0, 128, 128)
    return new THREE.CanvasTexture(cv)
  }, [])
  return (
    <mesh position={[0, 0.019 * M, 0.02 * M]} rotation={[-Math.PI / 2, 0, 0]} scale={[0.85 * M, 0.6 * M, 1]} renderOrder={1}>
      <planeGeometry />
      <meshBasicMaterial map={tex} transparent opacity={day ? 0.8 : 1} depthWrite={false} toneMapped={false} />
    </mesh>
  )
}
