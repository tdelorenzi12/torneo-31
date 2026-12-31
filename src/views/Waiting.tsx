import { useEffect, useState, type ReactNode } from 'react'
import { supabase } from '../lib/db'
import { pushState } from '../lib/push'
import { newGames, notStarted } from '../lib/rules'
import type { Snapshot } from '../lib/types'
import { Face } from './Face'
import { Icon } from './Icon'
import { Boni, Confetti, missingStep, Page, when } from './Story'
import { hasVoted, useBallot, votable } from './Votes'
import { activeOf, indexOf, type Props } from './shared'

/** Todavía no se abrió la app: quien no organiza ve la sala de espera. Lo mismo decide la base (`can_play`). */
export const notOpen = (s: Snapshot) => s.tournament.opened_at === null


/** La sala de espera: Boni en la puerta, las frases de quien organiza y quiénes ya entraron. Cuando quien organiza da la orden, se abre sola. */
export function Waiting(props: Pick<Props, 's' | 'mine' | 'email' | 'go' | 'back'> & { join: () => void; /** Quien organiza mira cómo la ven los demás. */ preview?: boolean; offline?: boolean; /** La campanita. */ bell?: ReactNode }) {
  const { s, go, join, back, preview, offline, bell } = props
  const all = activeOf(s), here = all.filter(p => p.linked).length, day = when(s.tournament.event_date), step = preview ? '' : missingStep(props)
  // Los juegos se votan mientras se espera. Quien organiza, desde esta misma pantalla.
  const { ballot } = useBallot(s), voted = !!ballot && hasVoted(ballot, props.mine), added = newGames(s, props.mine)
  const [turn, setTurn] = useState(0)
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) setTurn(n => n + 1) }, 3600); return () => clearInterval(t) }, [])
  // Las frases las eligió quien organiza y viven en la base. Si el pedido falla, se repite en la vuelta siguiente.
  const [lines, setLines] = useState<string[] | null>(null), slug = s.tournament.slug
  useEffect(() => { if (!lines) supabase.rpc('get_lobby', { p_slug: slug }).then(({ data }) => { if (Array.isArray(data)) setLines(data) }) }, [slug, turn, lines])
  // Arranca por la primera cuando llegan, no por la que tocaría.
  useEffect(() => { if (lines) setTurn(0) }, [lines])
  return (
    <div className="story cover lobby">
      <div className="story-bar">
        {preview ? <button className="round" aria-label="Volver" onClick={back}><Icon name="back" /></button>
          : <>{bell}<button className="round me" aria-label="Mi cuenta" onClick={() => go('perfil')}><Face index={indexOf(s, s.me ?? '')} size={44} /></button></>}
      </div>
      <div className="story-body">
        {day && <p className="day">{day}</p>}
        <h1>Ya va a comenzar</h1>
      </div>
      <div className="story-foot">
        <Boni />
        <div className="doing" aria-hidden="true"><b key={turn} className="name">{lines?.length ? lines[turn % lines.length] : 'Preparando todo…'}</b><span className="load"><i key={turn} /></span></div>
        <div className="faces">{all.map((p, i) => p.linked ? <span key={p.id} className="bob" style={{ animationDelay: `${i * 0.18}s` }}><Face index={indexOf(s, p.id)} size={36} /></span> : <span key={p.id} className="seat" />)}</div>
        <p role="status">{offline ? 'Sin conexión: apenas vuelva, seguimos.' : `${here === all.length ? `Ya están los ${here}` : `Ya ${here === 1 ? 'entró' : 'entraron'} ${here} de ${all.length}`}. Cuando arranque el torneo, se abre solo.`}</p>
        {step === 'preguntas' || step === 'foto' ? <button className="primary" onClick={join}>{step === 'foto' ? 'Ponerme una foto' : added.length ? added.length > 1 ? 'Hay juegos nuevos: elegí con quién' : `Elegir con quién jugar al ${added[0].name}` : 'Elegir con quién jugar'}</button>
          : votable(s).length > 0 && <button className={voted ? '' : 'primary'} onClick={() => go('votar')}>{voted ? 'Ver o cambiar mis votos' : 'Votar los juegos'}</button>}
        {!step && !preview && pushState(s.tournament.slug) === 'pedir' && <button className={voted ? 'primary' : 'link'} onClick={() => go('avisos')}>Avisame cuando arranque</button>}
      </div>
    </div>
  )
}

/** Lo ve quien estaba esperando, en el momento en que se abre. */
export const Kickoff = ({ s, done }: { s: Snapshot; done: () => void }) => (
  <Page color="tint-4" title={notStarted(s) ? '¡Se abrió la app!' : '¡Arrancó el torneo!'} foot={<button className="primary" onClick={done}>{notStarted(s) ? 'Entrar' : '¡A jugar!'}</button>}>
    <div className="hello"><Confetti /><Face index={indexOf(s, s.me ?? '')} size={190} /></div>
    <p>{notStarted(s) ? 'Ya podés usarla. Los partidos se sortean más tarde, cuando arranque el torneo.' : 'Se terminó la espera. Entrá y fijate contra quién te toca.'}</p>
  </Page>
)
