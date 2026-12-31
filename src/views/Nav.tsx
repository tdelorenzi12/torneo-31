import { Children, Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { Icon, type IconName } from './Icon'

// La primera se llama Inicio, pero su dirección sigue siendo `#hoy`: la usan los avisos ya mandados.
export const TABS = [['hoy', 'Inicio'], ['partidos', 'Partidos'], ['tabla', 'Tabla'], ['galeria', 'Galería']] as const
const isTab = (x: string) => TABS.some(([k]) => k === x)
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Cambia de pantalla como el iPhone: lo nuevo entra desde la derecha y al volver se va por ahí. Sin soporte, cambia y listo. */
let moving = 0
export function slide(way: 'next' | 'back', change: () => void) {
  if (!document.startViewTransition || document.hidden || calm()) return change()
  const id = ++moving
  document.documentElement.dataset.way = way
  const t = document.startViewTransition(() => flushSync(change))
  t.ready.catch(() => {}) // otra transición la interrumpió: el cambio igual se hizo
  t.finished.finally(() => { if (id === moving) delete document.documentElement.dataset.way })
}

type Route = { tab: string; /** Pantalla u hoja abierta encima, o vacío. */ over: string }
/** Una foto en grande o la cámara se abren sobre cualquier cosa, que queda como estaba: "album/fifa/foto/123" es la foto sobre ese álbum. */
export function layers(over: string): [base: string, top: string] {
  const m = over.match(/^(?:(.*)\/)?(foto\/[^/]+|camara)$/)
  return m ? [m[1] ?? '', m[2]] : [over, '']
}
const isMatch = (over: string) => over.startsWith('partido/') && !layers(over)[1]
/** Lo que se abre encima con su propio movimiento, sin entrar desde la derecha. */
const isSheet = (over: string) => isMatch(over) || !!layers(over)[1]

/** Las secciones reemplazan la dirección; lo que se abre encima se apila, así volver (botón o gesto) lo cierra. */
export function useRoute(parentOf: (over: string) => string) {
  // `i=`: el código de una invitación, que queda en la dirección hasta sumarse. No es una pantalla.
  const read = (tab: string): Route => { const h = decodeURIComponent(location.hash.slice(1)); return isTab(h) ? { tab: h, over: '' } : !h || h.startsWith('i=') ? { tab: 'hoy', over: '' } : { tab, over: h } }
  const [route, setRoute] = useState(() => read('hoy'))
  const depth = useRef<number>(history.state?.depth ?? 0)
  const now = useRef(route); now.current = route

  useEffect(() => {
    const pop = (e: PopStateEvent) => {
      const next = read(now.current.tab), before = depth.current
      depth.current = e.state?.depth ?? 0
      const show = () => setRoute(next)
      // Safari ya anima el gesto de volver: repetirlo se vería doble.
      if (e.hasUAVisualTransition || isSheet(next.over) || isSheet(now.current.over)) show()
      else slide(depth.current < before ? 'back' : 'next', show)
    }
    addEventListener('popstate', pop)
    return () => removeEventListener('popstate', pop)
  }, [])

  const go = useCallback((to: string) => {
    const { tab, over } = now.current
    if (to === (over || tab)) return
    if (isTab(to)) {
      history.replaceState({ depth: depth.current }, '', '#' + to)
      const show = () => setRoute({ tab: to, over: '' })
      return over && !isSheet(over) ? slide('back', show) : show()
    }
    // De un partido a otro no se apila: volver cierra la hoja.
    if (isMatch(to) && isMatch(over)) history.replaceState({ depth: depth.current }, '', '#' + to)
    else history.pushState({ depth: ++depth.current }, '', '#' + to)
    const show = () => setRoute({ tab, over: to })
    if (isSheet(to)) show(); else slide('next', show)
  }, [])

  const back = useCallback(() => {
    if (depth.current > 0) return history.back()
    // Se entró directo a esta pantalla: no hay adónde volver en el historial.
    const up = parentOf(now.current.over) || now.current.tab
    history.replaceState({ depth: 0 }, '', '#' + up)
    slide('back', () => setRoute(isTab(up) ? { tab: up, over: '' } : { tab: now.current.tab, over: up }))
  }, [parentOf])
  return { ...route, go, back }
}

/** Las secciones, una al lado de la otra: se pasa deslizando y la barra acompaña al dedo. `camera` abre la cámara: sin eso, el botón no está. */
export function Pager({ tab, onTab, camera, children }: { tab: string; onTab: (tab: string) => void; camera?: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), bar = useRef<HTMLElement>(null)
  const heading = useRef<number | null>(null) // adónde va un desplazamiento pedido desde la barra
  const at = TABS.findIndex(([k]) => k === tab)
  const follow = () => {
    const el = box.current!, p = el.scrollLeft / el.clientWidth
    bar.current!.style.setProperty('--p', String(p))
    if (heading.current !== null) { if (Math.abs(p - heading.current) < 0.02) heading.current = null; return }
    const i = Math.round(p)
    if (i !== at && TABS[i]) onTab(TABS[i][0])
  }
  const first = useRef(true)
  useLayoutEffect(() => {
    const el = box.current!, jump = first.current
    first.current = false
    if (Math.round(el.scrollLeft / el.clientWidth) !== at) {
      heading.current = at
      el.scrollTo({ left: at * el.clientWidth, behavior: jump || calm() ? 'instant' : 'smooth' })
    }
    bar.current!.style.setProperty('--p', String(el.scrollLeft / el.clientWidth))
    const t = setTimeout(() => { heading.current = null }, 900)
    return () => clearTimeout(t)
  }, [at])
  // Al girar el teléfono o cambiar la ventana, queda en la misma sección.
  const current = useRef(at); current.current = at
  useEffect(() => {
    const el = box.current!, ro = new ResizeObserver(() => { heading.current = current.current; el.scrollTo({ left: current.current * el.clientWidth, behavior: 'instant' }); setTimeout(() => { heading.current = null }, 100) })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <>
      <div className="pager" ref={box} onScroll={follow} onTouchStart={() => { heading.current = null }}>
        {Children.map(children, (page, i) => <section className="tab" data-tab={TABS[i][0]} aria-label={TABS[i][1]} inert={i !== at}><div className="inner">{page}</div></section>)}
      </div>
      <nav ref={bar} aria-label="Secciones" className={camera ? 'with-cam' : undefined}>
        <i aria-hidden="true" />
        {TABS.map(([k, label], i) => (
          <Fragment key={k}>
          {camera && i === TABS.length / 2 && <button className="cam" aria-label="Sumar una foto" onClick={camera}><Icon name="fotos" size={32} /></button>}
          <button aria-current={k === tab ? 'page' : undefined} onClick={() => k === tab ? box.current!.children[i].scrollTo({ top: 0, behavior: calm() ? 'instant' : 'smooth' }) : onTab(k)}>
            <Icon name={k as IconName} />{label}
          </button>
          </Fragment>
        ))}
      </nav>
    </>
  )
}

/** Pantalla que entra desde la derecha, con su botón de volver. */
export function Screen({ title, back, children }: { title: string; back: () => void; children: ReactNode }) {
  return (
    <div className="screen">
      <div className="bar"><button className="round" aria-label="Volver" onClick={back}><Icon name="back" /></button><h1>{title}</h1></div>
      <div className="scroll"><div className="inner sheet">{children}</div></div>
    </div>
  )
}

/** Hoja que sube desde abajo. Se cierra con la cruz, tocando afuera o arrastrándola para abajo. */
export function Sheet({ label, onClose, className = '', children }: { label: string; onClose: () => void; className?: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), veil = useRef<HTMLDivElement>(null)
  const closing = useRef(false), done = useRef(onClose); done.current = onClose
  const close = useCallback(() => {
    if (closing.current) return
    closing.current = true
    if (calm()) return done.current()
    veil.current!.classList.add('leaving')
    box.current!.style.translate = '0 110%'
    setTimeout(() => done.current(), 220)
  }, [])
  useEffect(() => {
    const el = box.current!, before = document.activeElement as HTMLElement | null
    el.focus({ preventScroll: true })
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    addEventListener('keydown', key)
    // A mano y no con React: para frenar el desplazamiento de la página, el aviso no puede ser pasivo.
    let from: number | null = null, dy = 0, t0 = 0
    const start = (e: TouchEvent) => { from = e.touches.length === 1 && el.scrollTop <= 0 && !(e.target as Element).closest('input') ? e.touches[0].clientY : null; dy = 0; t0 = e.timeStamp }
    const move = (e: TouchEvent) => {
      if (from === null) return
      dy = e.touches[0].clientY - from
      if (dy <= 0) { el.style.translate = ''; return }
      if (dy > 6 && e.cancelable) e.preventDefault()
      el.style.transition = 'none'; el.style.translate = `0 ${dy}px`
    }
    const end = (e: TouchEvent) => {
      if (from === null) return
      from = null; el.style.transition = ''
      if (dy > 120 || (dy > 30 && dy / (e.timeStamp - t0) > 0.6)) close(); else el.style.translate = ''
    }
    el.addEventListener('touchstart', start, { passive: true }); el.addEventListener('touchmove', move, { passive: false })
    el.addEventListener('touchend', end); el.addEventListener('touchcancel', end)
    return () => { removeEventListener('keydown', key); before?.focus?.({ preventScroll: true }) }
  }, [close])
  return createPortal(
    <div className="veil" ref={veil} onClick={e => { if (e.target === e.currentTarget) close() }}>
      <div className={`modal ${className}`} ref={box} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
        <span className="grabber" aria-hidden="true" />
        <button className="round shut" aria-label="Cerrar" onClick={close}><Icon name="close" size={20} /></button>
        {children}
      </div>
    </div>, document.body)
}
