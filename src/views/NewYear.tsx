import { useEffect, useRef, useState } from 'react'
import { activatePush, installed, isApple, pushInfo, pushState } from '../lib/push'
import { recall, remember } from '../lib/memory'
import { Face } from './Face'
import { Icon } from './Icon'
import { Page } from './Story'
import { activeOf, indexOf, Notice, useOnce, type Props } from './shared'
import type { Snapshot } from '../lib/types'

/** Las 12 de la noche en Argentina, sin depender de la zona horaria del teléfono. Los mismos momentos están en push_notices. */
const MIDNIGHT = Date.UTC(2027, 0, 1, 3)
const HALF_HOUR = MIDNIGHT - 30 * 60e3, COUNTDOWN = MIDNIGHT - 10e3, MORNING = MIDNIGHT + 6 * 36e5
const SEEN = 'feliz-2027'

/** La hora, segundo a segundo en la última media hora. El resto del tiempo se despierta solo para el próximo momento. */
function useClock() {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const tick = () => {
      const t = Date.now()
      setNow(t)
      clearTimeout(timer)
      const next = t < HALF_HOUR ? HALF_HOUR - t : t < MIDNIGHT ? 1000 - t % 1000 : t < MORNING ? MORNING - t : 0
      if (next) timer = setTimeout(tick, Math.min(next, 36e5))
    }
    // Con el teléfono bloqueado los relojes se frenan: al volver se mira la hora de nuevo.
    const back = () => { if (!document.hidden) tick() }
    tick()
    document.addEventListener('visibilitychange', back)
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', back) }
  }, [])
  return now
}

export const beforeNewYear = () => Date.now() < MIDNIGHT

/** En Hoy: invita a activar los avisos y, la última media hora, muestra cuánto falta. */
export function Eve({ s, go }: Pick<Props, 's' | 'go'>) {
  const now = useClock(), on = pushState(s.tournament.slug) === 'activo'
  const soon = now >= HALF_HOUR, left = Math.ceil((MIDNIGHT - now) / 1000)
  if (now >= MIDNIGHT || (on && !soon)) return null
  return (
    <div className="host eve row">
      <span className="grow">{soon ? <><b className="name">Faltan {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</b><br />para el 2027, Apóstoles</> : <b>Activá los avisos: para confirmar resultados y para el saludo de las 12.</b>}</span>
      {!on && <button onClick={() => go('avisos')}>Activar</button>}
    </div>
  )
}

/** Activar los avisos en este celular, con los pasos que pida cada uno. */
export function Avisos({ slug, done }: { slug: string; done: () => void }) {
  const [state, setState] = useState(() => pushState(slug))
  const [error, setError] = useState('')
  const [phones, setPhones] = useState(0)
  const [busy, once] = useOnce()
  useEffect(() => { if (state === 'activo') pushInfo(slug).then(x => setPhones(x.phones), () => {}) }, [slug, state])
  const activate = () => once(async () => {
    setError('')
    try { setState(await activatePush(slug)) } catch (e) { setError(e instanceof Notice ? e.message : 'No se pudieron activar. Revisá la conexión y probá de nuevo.') }
  })
  const problem = error && <p className="error" role="alert">{error}</p>
  const ok = (text: string) => <button className="primary" onClick={done}>{text}</button>

  if (state === 'activo') return (
    <Page color="night" title="¡Listo, Apóstol!" foot={<>{problem}{ok('Seguir')}<button className="link" disabled={busy} onClick={activate}>{busy ? 'Mandando…' : 'Mandame otro de prueba'}</button></>}>
      <p>En unos segundos te llega un aviso de prueba. Si no aparece, fijate que el teléfono no esté en No molestar.</p>
      <Times />
      {phones > 1 && <p>Ya son {phones} celulares esperando el 2027.</p>}
    </Page>
  )
  if (state === 'instalar') return (
    <Page color="night" close={done} title="Primero, la app en tu inicio" foot={ok('Entendido')}>
      <p>Para que te lleguen los avisos en este celular. Se hace una sola vez:</p>
      <ol className="how">
        <li><span>Tocá <b>Compartir</b> <Icon name="compartir" size={22} /> en el navegador. Si no lo ves, está en los tres puntitos.</span></li>
        <li><span>Bajá y elegí <b>Agregar a inicio</b>.</span></li>
        <li><span>Abrí Boni Day <b>desde el ícono nuevo</b> y tocá Activar avisos.</span></li>
      </ol>
      <p className="small">Desde el ícono vas a tener que entrar de nuevo con tu mail.</p>
    </Page>
  )
  if (state === 'bloqueado') return (
    <Page color="night" close={done} title="Los avisos están bloqueados" foot={ok('Entendido')}>
      <p>{isApple() ? 'Abrí Ajustes, Notificaciones, Boni Day, y prendé Permitir notificaciones.' : 'Tocá el dibujito al lado de la dirección de la página, entrá en Permisos y permití las notificaciones.'}</p>
      <p>Después volvé a esta pantalla.</p>
    </Page>
  )
  if (state === 'no') return (
    <Page color="night" close={done} title="Este navegador no puede avisarte" foot={ok('Entendido')}>
      <p>{isApple() ? 'Actualizá el celular y probá de nuevo.' : 'Abrí el link en Chrome y probá de nuevo.'}</p>
      <p>Igual, si a las 12 tenés la app abierta, la cuenta regresiva sale sola.</p>
    </Page>
  )
  return (
    <Page color="night" close={done} title="Recibamos juntos el 2027" foot={<>{problem}<button className="primary" disabled={busy} onClick={activate}>{busy ? 'Un segundo…' : 'Activar avisos'}</button></>}>
      <p>El 31 te avisamos en el celular, aunque tengas la app cerrada. También cuando te toque confirmar un resultado. Cuando te pregunte, tocá Permitir.</p>
      <Times />
    </Page>
  )
}

const Times = () => (
  <ol className="times">
    {[['23:30', 'Ya se viene'], ['23:45', 'Faltan 15'], ['23:55', 'Copas llenas'], ['00:00', '¡Feliz año!']].map(([at, what]) => <li key={at}><b className="name">{at}</b>{what}</li>)}
  </ol>
)

/** Al abrir desde el ícono recién agregado, lo primero es activar los avisos: para eso lo agregaron. */
export const offersPush = (slug: string) => installed() && beforeNewYear() && pushState(slug) === 'pedir'

/** Las 12: los últimos diez segundos y el saludo, encima de lo que haya. `open` lo muestra sin esperar (al tocar el aviso). */
export function NewYear({ s, open, onClose }: { s: Snapshot; open: boolean; onClose: () => void }) {
  const now = useClock()
  const [seen, setSeen] = useState(() => !!recall(SEEN))
  if (now >= COUNTDOWN && now < MIDNIGHT) return <div className="ny" role="timer"><b key={Math.ceil((MIDNIGHT - now) / 1000)} className="tens">{Math.ceil((MIDNIGHT - now) / 1000)}</b></div>
  if (!open && (seen || now < MIDNIGHT || now >= MORNING)) return null
  const close = () => { if (now >= MIDNIGHT) { remember(SEEN, '1'); setSeen(true) } onClose() }
  return (
    <div className="ny" role="dialog" aria-modal="true" aria-label="Feliz año">
      <Fireworks />
      <div className="wish">
        <p>¡Feliz año,<br />Apóstoles del Chichi!</p>
        <h1>2027</h1>
        <div className="faces">{activeOf(s).map(p => <Face key={p.id} index={indexOf(s, p.id)} size={46} />)}</div>
        <p>Les deseo un año próspero, con salud, amigos y mucha magia. Que nos encuentre siempre así: juntos y jugando.</p>
        <small>Tocá el cielo para tirar fuegos artificiales</small>
      </div>
      <button className="primary" onClick={close}>¡Salud!</button>
    </div>
  )
}

const COLORS = ['#ffd12e', '#ff5c8a', '#22c7a9', '#4aa8ff', '#ff9d2e', '#c9a6ff', '#ffffff']
type Spark = { x: number; y: number; vx: number; vy: number; life: number; color: string }

/** Fuegos artificiales: salen solos y donde se toca. Quien pidió menos movimiento ve el cielo quieto. */
function Fireworks() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = ref.current!, ink = el.getContext('2d')!, still = matchMedia('(prefers-reduced-motion: reduce)').matches
    let sparks: Spark[] = [], frame = 0, last = performance.now(), next = 0
    const size = () => { const k = Math.min(devicePixelRatio, 2); el.width = el.clientWidth * k; el.height = el.clientHeight * k; ink.setTransform(k, 0, 0, k, 0, 0) }
    const burst = (x: number, y: number) => {
      const color = COLORS[Math.floor(Math.random() * COLORS.length)], power = 110 + Math.random() * 130
      for (let i = 0; i < 64; i++) {
        const a = Math.random() * Math.PI * 2, v = power * Math.sqrt(Math.random())
        sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, color: i % 5 ? color : '#fff' })
      }
      if (sparks.length > 900) sparks = sparks.slice(-900)
    }
    const draw = (t: number) => {
      const dt = Math.min((t - last) / 1000, 0.05)
      last = t
      if (t > next) { burst(el.clientWidth * (0.12 + Math.random() * 0.76), el.clientHeight * (0.08 + Math.random() * 0.5)); next = t + 350 + Math.random() * 700 }
      ink.clearRect(0, 0, el.clientWidth, el.clientHeight)
      sparks = sparks.filter(p => (p.life -= dt * 0.6) > 0)
      for (const p of sparks) {
        p.vx *= 1 - 1.3 * dt; p.vy = p.vy * (1 - 1.3 * dt) + 70 * dt
        p.x += p.vx * dt; p.y += p.vy * dt
        ink.globalAlpha = p.life; ink.fillStyle = p.color
        ink.beginPath(); ink.arc(p.x, p.y, 1 + 2 * p.life, 0, 7); ink.fill()
      }
      frame = requestAnimationFrame(draw)
    }
    const tap = (e: PointerEvent) => burst(e.offsetX, e.offsetY)
    size()
    addEventListener('resize', size)
    if (!still) { el.addEventListener('pointerdown', tap); frame = requestAnimationFrame(draw) }
    return () => { cancelAnimationFrame(frame); removeEventListener('resize', size); el.removeEventListener('pointerdown', tap) }
  }, [])
  return <canvas ref={ref} aria-hidden="true" />
}
