import { nextMode, setMode, useMode, type Mode } from '../theme'
import { track } from '../analytics'

// Round glass button next to the sound toggle: steps the room through day, sunset and night. It shows what comes next.
const NAME: Record<Mode, string> = { day: 'daytime', sunset: 'sunset', night: 'night' }
const ICON: Record<Mode, JSX.Element> = {
  day: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
  sunset: <path d="M7.5 17a4.5 4.5 0 0 1 9 0M12 8.5V6M5.2 10.8 6.6 12M18.8 10.8 17.4 12M2.5 17h2M19.5 17h2M5 20.5h14" />,
  night: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
}
export default function ThemeToggle() {
  const next = nextMode(useMode())
  return (
    <button
      type="button"
      className="sound-toggle theme-toggle"
      aria-label={`Switch the room to ${NAME[next]}`}
      title={`Switch the room to ${NAME[next]} (it follows Mumbai time by itself)`}
      onClick={() => {
        track('theme_toggle', next)
        setMode(next)
      }}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {ICON[next]}
      </svg>
    </button>
  )
}
