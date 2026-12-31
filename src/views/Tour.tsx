import { useEffect, useRef, useState, type ReactNode } from 'react'
import { notStarted } from '../lib/rules'
import type { Snapshot } from '../lib/types'
import { Face, Medal } from './Face'
import { slide } from './Nav'
import { Boni, Confetti, Page, titleOf } from './Story'
import { indexOf, nameOf, recall, remember, type Props } from './shared'

const KEY = (s: Snapshot) => 'recorrido:' + s.tournament.slug
export const tourSeen = (s: Snapshot) => !!recall(KEY(s))

/** Cada paso: en qué sección está, qué ilumina y qué dice. `room` es cuánto se deja ver por encima de lo iluminado. */
type Stop = { tab: string; lit?: string; room?: number; title: string; text: ReactNode }
const STOPS: Stop[] = [
  { tab: 'hoy', lit: '.now', title: 'Este es el Inicio', text: <>Acá aparece <b>lo próximo que te toca</b>. Si no sabés qué hacer, volvé acá.</> },
  { tab: 'partidos', lit: '.ticket, .card', room: 56, title: 'Los partidos', text: <>Arriba, los que se juegan <b>ya</b>. Los tuyos llevan <b>borde amarillo</b>. Tocá uno para abrirlo.</> },
  { tab: 'partidos', title: 'Probá vos', text: <>Terminó el partido: <b>tocá a quien ganó</b> y guardá. Es de práctica, no suma nada.</> },
  { tab: 'tabla', lit: '.podium, .rank', title: 'La tabla', text: <><b>Cada partido que ganás suma 1 punto.</b> En parejas suman los dos. Quien termina primero se lleva la corona.</> },
  { tab: 'galeria', lit: '.cam', title: 'Las fotos', text: <>Con este botón <b>sacás o subís fotos</b> cuando quieras. Quedan en la Galería, para todos.</> },
  { tab: 'hoy', lit: '.bills', title: 'Las cuentas', text: <>¿Compraste algo para todos? <b>Cargalo acá</b> y la app calcula quién le debe a quién.</> },
]
const TRY = 2

/** El recorrido: Boni muestra la app de verdad, una cosa por vez. Sale solo la primera vez y se repite desde Mi cuenta. `away`: hay otra cosa abierta encima. */
export function Tour({ s, mine, go, away, done }: Pick<Props, 's' | 'mine' | 'go'> & { away: boolean; done: () => void }) {
  const [step, setStep] = useState(-1)
  const finish = () => { remember(KEY(s), '1'); done() }
  const at = STOPS[step]
  useEffect(() => { if (at && !away) go(at.tab) }, [at, away, go])
  if (away) return null
  if (step < 0) {
    const [big, rest] = titleOf(s.tournament.name)
    return (
      <div className="story cover tour">
        <div className="story-body"><p className="day">{notStarted(s) ? '¡Ya está abierta!' : '¡Arrancó!'}</p><h1>{rest ? <><span className="tight">{big}</span> <small>{rest}</small></> : big}</h1></div>
        <div className="story-foot">
          <Boni />
          <p>{nameOf(s, mine)}, te damos la bienvenida. ¿Te mostramos la app en un minuto?</p>
          <button className="primary" onClick={() => slide('next', () => setStep(0))}>Mostrame</button>
          <button className="link" onClick={() => slide('next', finish)}>Saltar</button>
        </div>
      </div>
    )
  }
  if (!at) {
    const drawn = !!s.tournament.survey_done_at && s.matches.length > 0
    return (
      <div className="tour"><Page color="tint-4" title={`¡Listo, ${nameOf(s, mine)}!`} foot={<>
        {drawn && <button className="primary" onClick={() => { remember(KEY(s), '1'); go('grupos') }}>Ver quién juega con quién</button>}
        <button className={drawn ? 'link' : 'primary'} onClick={() => slide('next', finish)}>Ir al Inicio</button>
      </>}>
        <p>{drawn ? 'Ya salieron los partidos. Fijate con quién y contra quién jugás.' : notStarted(s) ? 'Los partidos se sortean cuando arranque el torneo. Los vas a ver en el Inicio.' : 'Apenas salgan los partidos, los vas a ver en el Inicio.'}</p>
        <div className="hello"><Face index={indexOf(s, mine)} size={190} /></div>
        <p className="small">Para volver a ver este recorrido, entrá en Mi cuenta: es tu cara, arriba a la derecha.</p>
      </Page></div>
    )
  }
  const last = step === STOPS.length - 1
  const next = () => last ? slide('next', () => setStep(step + 1)) : setStep(step + 1)
  return step === TRY ? <Practice s={s} mine={mine} step={step} next={next} skip={finish} /> : <Spot key={step} step={step} early={notStarted(s)} next={next} skip={last ? undefined : finish} />
}

function Tip({ step, title, text, next, skip }: { step: number; title: string; text: ReactNode; next?: () => void; skip?: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current!.focus({ preventScroll: true }) }, [title])
  return (
    <div className="tip" ref={box} role="dialog" aria-label={title} tabIndex={-1}>
      <Medal size={88} />
      <div className="steps" role="img" aria-label={`Paso ${step + 1} de ${STOPS.length}`}>{STOPS.map((_, i) => <i key={i} className={i <= step ? 'on' : ''} />)}</div>
      <h2>{title}</h2>
      <p>{text}</p>
      <div className="row">
        {skip && <button className="link" onClick={skip}>Saltar</button>}
        {next && <button className="primary" onClick={next}>{step === STOPS.length - 1 ? 'Terminar' : 'Siguiente'}</button>}
      </div>
    </div>
  )
}

/** Un rectángulo de puntas redondeadas, para recortarlo de lo oscuro. */
const hole = (x: number, y: number, w: number, h: number, r: number) => {
  const c = Math.min(r, w / 2, h / 2), a = `a${c} ${c} 0 0 1`
  return `M${x + c} ${y}h${w - 2 * c}${a} ${c} ${c}v${h - 2 * c}${a} ${-c} ${c}h${2 * c - w}${a} ${-c} ${-c}v${2 * c - h}${a} ${c} ${-c}z`
}

/** Oscurece todo menos lo que se explica y su botón de la barra, y pone el cartel al lado. */
function Spot({ step, early, next, skip }: { step: number; /** Todavía no hay partidos. */ early: boolean; next: () => void; skip?: () => void }) {
  const at = STOPS[step], box = useRef<HTMLDivElement>(null), dark = useRef<SVGPathElement>(null), ring = useRef<SVGPathElement>(null), tail = useRef<HTMLElement>(null)
  useEffect(() => {
    const shell = document.querySelector('.shell')!, nav = shell.querySelector('nav')!, header = shell.querySelector('header')!
    const section = shell.querySelector<HTMLElement>(`.tab[data-tab="${at.tab}"]`)!
    const tip = box.current!.querySelector<HTMLElement>('.tip')!, cam = at.lit === '.cam'
    let frame = 0
    // Se mide en cada cuadro: la sección llega deslizándose, y los partidos o las fotos pueden aparecer en el medio.
    const place = () => {
      frame = requestAnimationFrame(place)
      const W = innerWidth, H = innerHeight, bar = nav.getBoundingClientRect(), top = header.getBoundingClientRect().bottom, h = tip.offsetHeight, w = tip.offsetWidth
      const target = (cam ? nav : section).querySelector(at.lit!)
      if (target && !cam) {
        const off = target.getBoundingClientRect().top - top - (at.room ?? 20)
        if (Math.abs(off) >= 1) section.scrollTop += off
      }
      const t = target?.getBoundingClientRect(), pad = 6
      const tab = nav.querySelector('[aria-current]')?.getBoundingClientRect()
      let y = bar.top - 10 - h, lit = ''
      if (t && cam) { y = t.top - 28 - h; lit = hole(t.left - pad, t.top - pad, t.width + 2 * pad, t.height + 2 * pad, 60) }
      else if (t) {
        const high = Math.min(t.height + 2 * pad, y - 60 - (t.top - pad))
        // En una pantalla muy baja no entran los dos: queda solo el cartel.
        if (high >= 56) { y = t.top - pad + high + 60; lit = hole(t.left - pad, t.top - pad, t.width + 2 * pad, high, 30) }
      }
      dark.current!.setAttribute('d', `M0 0h${W}v${H}h${-W}z${lit}${tab ? hole(tab.left - 3, tab.top - 3, tab.width + 6, tab.height + 6, 22) : ''}`)
      ring.current!.setAttribute('d', lit)
      const mid = t ? t.left + t.width / 2 : W / 2, x = Math.max(14, Math.min(mid - w / 2, W - w - 14))
      tip.style.translate = `${lit ? x : (W - w) / 2}px ${Math.max(y, 8)}px`
      tail.current!.style.display = lit ? '' : 'none'
      tail.current!.style.translate = `${cam ? mid - 13 : x + 62}px ${cam ? y + h - 9 : y - 9}px`
    }
    place()
    return () => { cancelAnimationFrame(frame); section.scrollTop = 0 }
  }, [at])
  return (
    <div className="tour" ref={box}>
      <svg aria-hidden="true"><path ref={dark} className="dark" /><path ref={ring} className="ring" /></svg>
      <i className="tail" ref={tail} aria-hidden="true" />
      <Tip step={step} title={at.title} text={at.tab === 'partidos' && early ? <>Cuando arranque el torneo <b>se sortean y aparecen acá</b>. Los tuyos van a llevar <b>borde amarillo</b>.</> : at.text} next={next} skip={skip} />
    </div>
  )
}

/** Un partido de mentira contra Boni, igual a los de verdad. No se guarda en ningún lado. */
function Practice({ s, mine, step, next, skip }: { s: Snapshot; mine: string; step: number; next: () => void; skip: () => void }) {
  const [pick, setPick] = useState<'me' | 'boni' | null>(null)
  const [saved, setSaved] = useState(false)
  const me = { key: 'me' as const, name: nameOf(s, mine), index: indexOf(s, mine) }, boni = { key: 'boni' as const, name: 'Boni', index: 11 } // el 11 es un personaje que no usa nadie
  const [won, lost] = pick === 'boni' ? [boni, me] : [me, boni]
  return (
    <div className="tour try">
      <Tip step={step} title={saved ? '¡Así de fácil!' : STOPS[step].title} text={saved ? <>Lo carga <b>uno solo</b> de los que jugaron. Al otro lado le llega para <b>confirmar</b>, y listo.</> : STOPS[step].text} next={saved ? next : undefined} skip={skip} />
      <div className="play tint-0">
        {saved && <Confetti />}
        <p className="game">Partido de práctica</p>
        {saved ? <>
          <h2>¡Ganó {won.name}!</h2>
          <div className="faces win"><Face index={won.index} size={120} crown /></div>
          <p className="ask">{won.name} le ganó a {lost.name}</p>
        </> : <>
          <h2>¿Quién ganó?</h2>
          <div className="versus">{[me, boni].map((x, i) => [
            i > 0 && <b key="vs" className="vs" aria-hidden="true">vs</b>,
            <button key={x.key} type="button" className="player" aria-pressed={pick === x.key} onClick={() => setPick(x.key)}><span className="faces"><Face index={x.index} size={100} mood={pick && pick !== x.key ? 'sad' : 'happy'} /></span><span className="name">{x.name}</span></button>,
          ])}</div>
          <button className="primary" disabled={!pick} onClick={() => setSaved(true)}>{pick ? `Guardar: ${won.name}` : 'Tocá a quien ganó'}</button>
        </>}
      </div>
    </div>
  )
}
