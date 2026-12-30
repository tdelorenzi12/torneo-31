import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/lilita-one/latin-400.css'
import '@fontsource/nunito/latin-600.css'
import '@fontsource/nunito/latin-800.css'
import '@fontsource/nunito/latin-900.css'
import './styles.css'
import { installed, lastTournament } from './lib/install'
import { Home } from './views/Home'
import { TournamentPage } from './views/Tournament'

// Sin alguien escuchando toques, Safari no hunde los botones al apretarlos.
document.addEventListener('touchstart', () => {}, { passive: true })

// Al cerrarse el teclado, el iPhone puede dejar la página corrida. Donde nada se desplaza, vuelve a su lugar.
document.addEventListener('focusout', () => setTimeout(() => {
  const root = document.documentElement
  if (!document.activeElement?.matches('input, select') && root.scrollHeight <= root.clientHeight + 1) scrollTo(0, 0)
}, 100))

const slug = location.pathname.match(/^\/t\/([a-z0-9-]+)\/?$/)?.[1]
const last = !slug && installed() ? lastTournament() : ''
if (last) location.replace(last)
else createRoot(document.getElementById('root')!).render(
  <StrictMode>{slug ? <TournamentPage slug={slug} /> : <Home />}</StrictMode>,
)
