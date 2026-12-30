import { recall, remember } from './memory'
import { Notice, rpc } from './db'

/** `instalar`: en el iPhone los avisos solo existen si la app está en la pantalla de inicio. `no`: este navegador no puede. */
export type PushState = 'activo' | 'pedir' | 'bloqueado' | 'instalar' | 'no'

// El iPad se presenta como Mac, pero una Mac no tiene pantalla táctil.
export const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)
/** Abierta desde el ícono de la pantalla de inicio. */
export const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
const saved = (slug: string) => 'avisos:' + slug

export function pushState(slug: string): PushState {
  if (!supported()) return isApple() && !installed() ? 'instalar' : 'no'
  if (Notification.permission === 'denied') return 'bloqueado'
  return Notification.permission === 'granted' && recall(saved(slug)) ? 'activo' : 'pedir'
}

const bytes = (key: string) => Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))

/** Anota este celular en la base. Con `hello` le llega enseguida un aviso de prueba. */
async function subscribe(slug: string, hello: boolean) {
  await navigator.serviceWorker.register('/sw.js')
  const { pushManager } = await navigator.serviceWorker.ready
  let sub = await pushManager.getSubscription()
  if (!sub) {
    const { key } = await pushInfo(slug)
    if (!key) throw new Notice('Los avisos todavía no están listos. Probá en un rato.')
    sub = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) })
  }
  const { p256dh, auth } = sub.toJSON().keys!
  await rpc('save_push', { p_slug: slug, p_endpoint: sub.endpoint, p_p256dh: p256dh, p_auth: auth, p_hello: hello })
  remember(saved(slug), '1')
}

/** Tiene que llamarse directo desde un toque: si no, el iPhone no muestra el permiso. */
export async function activatePush(slug: string): Promise<PushState> {
  if (await Notification.requestPermission() === 'granted') await subscribe(slug, true)
  return pushState(slug)
}

/** Al abrir la app: si los avisos estaban activados, confirma que sigan andando. */
export async function keepPush(slug: string) {
  if (pushState(slug) === 'activo') await subscribe(slug, false)
}

export const pushInfo = (slug: string) => rpc('push_info', { p_slug: slug }) as Promise<{ key: string | null; phones: number }>
