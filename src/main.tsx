import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { Home } from './views/Home'
import { TournamentPage } from './views/Tournament'

const slug = location.pathname.match(/^\/t\/([a-z0-9-]+)\/?$/)?.[1]
createRoot(document.getElementById('root')!).render(
  <StrictMode>{slug ? <TournamentPage slug={slug} /> : <Home />}</StrictMode>,
)
