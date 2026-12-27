import { useEffect } from 'react'
import { useStore } from './store'

// While scrolling, the block nearest the middle of the screen ([data-focus]) tells the 3D camera what to look at.
export function useSceneFocus() {
  useEffect(() => {
    let raf = 0
    const update = () => {
      raf = 0
      const st = useStore.getState()
      if (st.explore) return // the 3D tour sets its own focus
      const vh = window.innerHeight
      const mid = vh * 0.48
      let best: string | null = null
      let bestD = Infinity
      document.querySelectorAll<HTMLElement>('.content [data-focus]').forEach((el) => {
        const r = el.getBoundingClientRect()
        if (r.height === 0) return
        const inside = mid >= r.top && mid <= r.bottom
        // prefer the smaller block when two contain the middle (a project inside a role)
        const score = inside ? r.height * 0.001 : Math.min(Math.abs(r.top - mid), Math.abs(r.bottom - mid))
        if (score < bestD) {
          bestD = score
          best = el.dataset.focus || null
        }
      })
      st.setFocus(window.scrollY > vh * 0.4 && bestD < vh * 0.4 ? best : null)
    }
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [])
}
