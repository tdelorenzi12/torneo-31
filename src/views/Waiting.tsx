import { useEffect, useState } from 'react'
import { pushState } from '../lib/push'
import type { Snapshot } from '../lib/types'
import { Face } from './Face'
import { Icon } from './Icon'
import { Boni, Confetti, missingStep, Page, when } from './Story'
import { activeOf, indexOf, type Props } from './shared'

/** Todavía no empezó: quien no organiza ve la sala de espera. Lo mismo decide la base (`can_play`). */
export const notOpen = (s: Snapshot) => s.tournament.opened_at === null

const DOING = ['Inflando la pelota…', 'Buscando las paletas…', 'Sacándole brillo a la corona…', 'Enfriando las bebidas…', 'Barriendo la cancha…', 'Practicando la V para la foto…', 'Mezclando los nombres…', 'Despertando a los que faltan…']

/** La sala de espera: Boni en la puerta, qué se está preparando y quiénes ya entraron. Cuando quien organiza da la orden, se abre sola. */
export function Waiting(props: Pick<Props, 's' | 'mine' | 'email' | 'go' | 'back'> & { join: () => void; /** Quien organiza mira cómo la ven los demás. */ preview?: boolean; offline?: boolean }) {
  const { s, go, join, back, preview, offline } = props
  const all = activeOf(s), here = all.filter(p => p.linked).length, day = when(s.tournament.event_date), step = preview ? '' : missingStep(props)
  const [turn, setTurn] = useState(0)
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) setTurn(n => n + 1) }, 3600); return () => clearInterval(t) }, [])
  return (
    <div className="story cover lobby">
      <div className="story-bar">
        {preview ? <button className="round" aria-label="Volver" onClick={back}><Icon name="back" /></button>
          : <button className="round me end" aria-label="Mi cuenta" onClick={() => go('perfil')}><Face index={indexOf(s, s.me ?? '')} size={44} /></button>}
      </div>
      <div className="story-body">
        {day && <p className="day">{day}</p>}
        <h1>Ya va a comenzar</h1>
      </div>
      <div className="story-foot">
        <Boni />
        <div className="doing" aria-hidden="true"><b key={turn} className="name">{DOING[turn % DOING.length]}</b><span className="load"><i key={turn} /></span></div>
        <div className="faces">{all.map((p, i) => p.linked ? <span key={p.id} className="bob" style={{ animationDelay: `${i * 0.18}s` }}><Face index={indexOf(s, p.id)} size={36} /></span> : <span key={p.id} className="seat" />)}</div>
        <p role="status">{offline ? 'Sin conexión: apenas vuelva, seguimos.' : `${here === all.length ? `Ya están los ${here}` : `Ya ${here === 1 ? 'entró' : 'entraron'} ${here} de ${all.length}`}. Cuando arranque el torneo, se abre solo.`}</p>
        {step === 'preguntas' || step === 'foto' ? <button className="primary" onClick={join}>{step === 'foto' ? 'Ponerme una foto' : 'Elegir con quién jugar'}</button>
          : !preview && pushState(s.tournament.slug) === 'pedir' && <button className="primary" onClick={() => go('avisos')}>Avisame cuando arranque</button>}
      </div>
    </div>
  )
}

/** Lo ve quien estaba esperando, en el momento en que se abre. */
export const Kickoff = ({ s, done }: { s: Snapshot; done: () => void }) => (
  <Page color="tint-4" title="¡Arrancó el torneo!" foot={<button className="primary" onClick={done}>¡A jugar!</button>}>
    <div className="hello"><Confetti /><Face index={indexOf(s, s.me ?? '')} size={190} /></div>
    <p>Se terminó la espera. Entrá y fijate contra quién te toca.</p>
  </Page>
)
