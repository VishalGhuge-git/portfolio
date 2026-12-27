// Each led project has its own colour (taken from its object in the room) and one picture that *is* its number:
// 5 in 10 picks accepted, 300 screens, 56 shows. The numbers come from the case studies.
export const PROJECT_LOOK: Record<string, { cls: string; big: string; label: string }> = {
  iqigai: { cls: 'is-iqigai', big: '5 in 10', label: 'AI picks chosen by project managers. It was 1 in 10.' },
  'foyr-ideate': { cls: 'is-foyr', big: '5 months', label: 'from idea to a working AI MVP' },
  'total-environment': { cls: 'is-te', big: '300+', label: 'screens, rolled out across the whole company' },
  'mx-player': { cls: 'is-mx', big: '56 shows', label: 'live in one week. One show used to take about 3 days.' },
}

const Person = ({ x, on }: { x: number; on: boolean }) => (
  <g transform={`translate(${x} 0)`} opacity={on ? 1 : 0.26}>
    <circle cx="14" cy="10" r="8" />
    <path d="M0 46c0-13 5-22 14-22s14 9 14 22z" />
  </g>
)

export function ProjectArt({ slug, base }: { slug: string; base: string }) {
  if (slug === 'iqigai')
    return (
      <svg className="pj-art" viewBox="0 0 388 46" aria-hidden="true" fill="currentColor">
        {Array.from({ length: 10 }, (_, i) => (
          <Person key={i} x={i * 40} on={i < 5} />
        ))}
      </svg>
    )
  if (slug === 'total-environment')
    return (
      <svg className="pj-art" viewBox="0 0 400 76" aria-hidden="true" fill="currentColor">
        {Array.from({ length: 300 }, (_, i) => (
          <rect key={i} x={(i % 50) * 8} y={Math.floor(i / 50) * 13} width="6" height="9.5" rx="1" opacity={0.42 + ((i * 37) % 11) / 19} />
        ))}
      </svg>
    )
  if (slug === 'mx-player')
    return (
      <svg className="pj-art" viewBox="0 0 400 88" aria-hidden="true" fill="currentColor">
        {Array.from({ length: 7 }, (_, d) => (
          <g key={d} transform={`translate(${d * 57.6} 0)`}>
            {Array.from({ length: 8 }, (_, k) => (
              <rect key={k} x={(k % 4) * 13} y={Math.floor(k / 4) * 25} width="11" height="20" rx="2" opacity="0.92" />
            ))}
            <text x="0" y="74" fontSize="13" fontWeight="500" opacity="0.85">
              {'MTWTFSS'[d]}
            </text>
          </g>
        ))}
      </svg>
    )
  return <img className="pj-shot" src={`${base}works/covers/foyr-ideate.jpg`} alt="" loading="lazy" decoding="async" width={800} height={450} />
}
