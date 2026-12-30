import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/lilita-one/latin-400.css'
import '@fontsource/nunito/latin-600.css'
import '@fontsource/nunito/latin-800.css'
import '@fontsource/nunito/latin-900.css'
import './styles.css'
import { Home } from './views/Home'
import { TournamentPage } from './views/Tournament'

// Sin alguien escuchando toques, Safari no hunde los botones al apretarlos.
document.addEventListener('touchstart', () => {}, { passive: true })

const slug = location.pathname.match(/^\/t\/([a-z0-9-]+)\/?$/)?.[1]
createRoot(document.getElementById('root')!).render(
  <StrictMode>{slug ? <TournamentPage slug={slug} /> : <Home />}</StrictMode>,
)
