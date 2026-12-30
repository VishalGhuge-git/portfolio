import { initAnalytics } from './analytics'
import { initMusic } from './audio'
import { createRoot } from 'react-dom/client'
import App from './App'
import { isHome, sayWhose } from './home'
import './styles.css'
import './styles-room.css'

if (isHome()) {
  createRoot(document.getElementById('root')!).render(<App />)
  initAnalytics()
  initMusic()
} else sayWhose()
