import { useSyncExternalStore } from 'react'
import { recall, remember } from './memory'

// El iPad se presenta como Mac, pero una Mac no tiene pantalla táctil.
export const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)
/** Abierta desde el ícono de la pantalla de inicio. */
export const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
/** El navegador que abren adentro otras aplicaciones, desde donde no se puede instalar. */
export const insideOtherApp = () => /; wv\)|FBAN|FBAV|Instagram|WhatsApp/.test(navigator.userAgent) || (/iPhone|iPad|iPod/.test(navigator.userAgent) && !/Safari\//.test(navigator.userAgent))

const SKIP = 'en-el-navegador'
/** En un celular la app se usa instalada. En una computadora, o si alguien eligió seguir así, en el navegador. */
export const needsInstall = () => {
  if (installed() || !(isApple() || /Android/.test(navigator.userAgent))) return false
  try { return !sessionStorage.getItem(SKIP) } catch { return true }
}
export const stayInBrowser = () => { try { sessionStorage.setItem(SKIP, '1') } catch { /* navegación privada: vuelve a preguntar */ } }

/** Donde el navegador la puede instalar, avisa con este evento, a veces recién a los 30 segundos y después de un toque. */
type Offer = Event & { prompt: () => Promise<unknown> }
let offer: Offer | null = null, state: 'esperar' | 'lista' | 'instalada' = 'esperar'
const watching = new Set<() => void>()
const set = (next: typeof state) => { state = next; watching.forEach(f => f()) }
addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e as Offer; set('lista') })
addEventListener('appinstalled', () => { offer = null; set('instalada') })
export const useInstall = () => useSyncExternalStore(f => { watching.add(f); return () => watching.delete(f) }, () => state)
/** Cada ofrecimiento sirve una sola vez: si dice que no, quedan los pasos a mano. */
export async function install() {
  const now = offer
  offer = null
  await now?.prompt()
  if (state === 'lista') set('esperar')
}

/** El ícono abre `/` en los celulares donde la app comparte la memoria con el navegador: acá queda a qué torneo ir,
 * con la invitación solo hasta que se usa. En los demás, el ícono guarda la dirección completa. */
const LAST = 'torneo'
export const rememberTournament = (slug: string, invite = '') => remember(LAST, `/t/${slug}${invite && '#i=' + invite}`)
export const lastTournament = () => recall(LAST)

/** Encuentra la invitación en lo que se pegue, aunque sea el mensaje entero. Solo devuelve direcciones de esta app. */
export const inviteIn = (text: string) => text.match(/\/t\/[a-z0-9-]+\/?#i=[0-9a-f]{32}(?![0-9a-f])/)?.[0] ?? ''
