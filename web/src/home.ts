// The site runs only on its own address
const K = [1612298265, 2110537844, 1647577038, 549090570, 1053482792, 2369175328, 3495067553, 2946073442]
const A = [524390188, 568984112, 2241162814, 249089191]
const sum = (s: string) => { let a = 2166136261; for (let i = 0; i < s.length; i++) a = Math.imul(a ^ s.charCodeAt(i), 16777619) >>> 0; return a }
export const isHome = () => { const h = sum(location.hostname); return A.some((v, i) => ((v ^ K[(i * 2 + 1) % 8]) >>> 0) === h) }
/** What a copy shows instead: whose work it is and where the original lives */
export function sayWhose() {
  document.title = 'Original by Vishal Ghuge'
  document.body.innerHTML = '<main style="position:fixed;inset:0;display:grid;place-content:center;gap:14px;padding:24px;text-align:center;background:#0a0c14;color:#f4f1ea;font:400 17px/1.5 Inter,system-ui,sans-serif"><h1 style="margin:0;font-size:clamp(28px,5vw,44px);line-height:1.1;font-weight:600;letter-spacing:-.03em">Original by Vishal Ghuge</h1><p style="margin:0">This page is a copy. The real portfolio lives here:</p><p style="margin:8px 0 0"><a target="_top" style="display:inline-block;padding:13px 22px;border-radius:12px;background:#fbf8f1;color:#1c2630;font-weight:600;text-decoration:none" href="https://vishalghuge-git.github.io/portfolio/">Open the original</a></p></main>'
}
