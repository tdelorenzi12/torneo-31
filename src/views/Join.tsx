import { useState, type FormEvent } from 'react'
import { rpc, supabase } from '../lib/db'
import { duels, groupsFor, hasVotes, isPlayed, surveyState } from '../lib/rules'
import type { Choices, Game, Player, Snapshot } from '../lib/types'
import { Face } from './Face'
import { Login } from './Login'
import { indexOf, nameOf, tint, useOnce, type Props } from './shared'

const activeOf = (s: Snapshot) => s.players.filter(p => p.active)
const list = (names: string[]) => names.length > 1 ? names.slice(0, -1).join(', ') + ' y ' + names.at(-1) : names[0] ?? ''
const waitingFor = (s: Snapshot) => activeOf(s).filter(p => !s.answered.includes(p.id))

/** En la tabla: el próximo paso de quien mira. */
export function NextStep({ s, mine, go }: Props) {
  if (s.tournament.closed_at) return null
  const state = surveyState(s), total = activeOf(s).length
  const [text, action, to]: string[] = !mine ? ['Entrá con tu mail para jugar', 'Sumate', 'jugar']
    : state === 'open' && !s.answered.includes(mine) ? ['¿Con quién querés jugar?', 'Responder', 'jugar']
    : state === 'open' ? [`Respondieron ${total - waitingFor(s).length} de ${total}`, 'Ver', 'jugar']
    : state === 'joining' ? [`Ya son ${total} de ${s.tournament.survey_size}`, 'Ver', 'jugar']
    : state === 'done' && !s.matches.some(isPlayed) ? ['¡Ya están los grupos!', 'Ver', 'grupos'] : []
  return text ? <button className="turn step-up" onClick={() => go(to)}><b className="grow">{text}</b><span>{action}</span></button> : null
}

/** Entrar, decir quién sos y responder: un paso por pantalla. */
export function Join(props: Props) {
  const { s, email, mine, go } = props
  const [again, setAgain] = useState(false)
  const state = surveyState(s)
  if (!email) return <Login first title="Sumate al torneo" hint="Con tu cuenta cargás los resultados de tus partidos y elegís con quién jugar." />
  const out = <p className="mute after">{email} · <button className="link" onClick={() => supabase.auth.signOut()}>Salir</button></p>
  if (!mine) return <>{s.me ? <p>Quien organiza marcó que te fuiste. Si volviste, avisale.</p> : <Claim {...props} />}{out}</>
  if (state === 'open' && (again || !s.answered.includes(mine))) return <Survey {...props} onDone={() => { setAgain(false); scrollTo(0, 0) }} />
  const missing = waitingFor(s), left = s.tournament.survey_size - activeOf(s).length
  return (
    <div className="stack">
      <div className="row"><Face index={indexOf(s, mine)} size={64} /><h2 className="grow flat">Hola, {nameOf(s, mine)}</h2></div>
      {state === 'joining' && <><p>{left === 1 ? 'Falta 1 persona' : `Faltan ${left} personas`} para abrir el cuestionario. Ahí elegís con quién querés jugar.</p><p className="mute">Ya están: {list(activeOf(s).map(p => p.name))}.</p></>}
      {state === 'open' && <>
        <p>¡Listo, guardamos tus respuestas! {missing.length ? `Falta que ${missing.length > 1 ? 'respondan' : 'responda'} ${list(missing.map(p => p.name))}.` : ''} Cuando estén todas, se arman los grupos.</p>
        <button onClick={() => setAgain(true)}>Cambiar mis respuestas</button>
      </>}
      {state === 'done' && <button className="primary" onClick={() => go('grupos')}>Ver los grupos</button>}
      {(state === 'done' || state === 'off') && <><p>Cuando termine un partido tuyo, cargá el resultado en Partidos.</p><button onClick={() => go('partidos')}>Ir a los partidos</button></>}
      {out}
    </div>
  )
}

function Claim({ s, save }: Props) {
  const [name, setName] = useState('')
  const [busy, once] = useOnce()
  const free = activeOf(s).filter(p => !p.linked)
  const room = !s.tournament.closed_at && activeOf(s).length < s.tournament.survey_size
  const join = (player: string | null, text: string) => once(() => save(() => rpc('join_tournament', { p_slug: s.tournament.slug, p_player: player, p_name: text }), '¡Ya estás adentro!'))
  return (
    <div className="stack">
      <h2 className="flat">¿Quién sos?</h2>
      {free.length > 0 && <div className="who">{free.map(p => <button key={p.id} disabled={busy} onClick={() => join(p.id, '')}><Face index={indexOf(s, p.id)} size={48} />{p.name}</button>)}</div>}
      {room ? <form className="stack" onSubmit={(e: FormEvent) => { e.preventDefault(); if (name.trim()) join(null, name.trim()) }}>
        <label>{free.length ? 'Si no estás en la lista, tu nombre' : 'Tu nombre, como te dicen'}<input maxLength={24} required value={name} onChange={e => setName(e.target.value)} /></label>
        <button className="primary" disabled={busy}>Sumarme</button>
      </form> : !free.length && <p>Ya están los {activeOf(s).length} jugadores. Si falta lugar para vos, avisale a quien organiza.</p>}
    </div>
  )
}

const question = (g: Game) => g.team_size === 2 ? '¿Con quién querés hacer pareja?' : '¿Contra quién querés jugar?'

function Survey({ s, save, mine, onDone }: Props & { onDone: () => void }) {
  const games = s.games.filter(g => g.enabled)
  const others = activeOf(s).filter(p => p.id !== mine)
  const [choices, setChoices] = useState<Choices>(() => s.answers[mine] ?? {})
  const [step, setStep] = useState(0)
  const [busy, once] = useOnce()
  const at = Math.min(step, games.length - 1), g = games[at], last = at === games.length - 1
  const picked = (choices[g.id] ?? []).filter(id => others.some(p => p.id === id))
  const toggle = (id: string) => setChoices({ ...choices, [g.id]: picked.includes(id) ? picked.filter(x => x !== id) : [...picked.slice(0, 1), id] })
  const move = (to: number) => { setStep(to); scrollTo(0, 0) }
  const next = () => last
    ? once(async () => { if (await save(() => rpc('submit_survey', { p_tournament: s.tournament.id, p_choices: choices }), '¡Respuestas guardadas!')) onDone() })
    : move(at + 1)
  return (
    <div className={`play ${tint(s, g)}`}>
      <p>Juego {at + 1} de {games.length}</p>
      <h2>{g.name}</h2>
      <p className="ask">{question(g)}</p>
      <p>Tocá hasta dos, en orden.</p>
      <div className="who">{others.map(p => {
        const n = picked.indexOf(p.id)
        return <button key={p.id} type="button" aria-pressed={n >= 0} onClick={() => toggle(p.id)}><Face index={indexOf(s, p.id)} size={44} />{p.name}<small>{n < 0 ? '\u00a0' : n ? '2ª opción' : '1ª opción'}</small></button>
      })}</div>
      <button className="confirm" type="button" disabled={busy} onClick={next}>{!picked.length ? 'Me da igual' : last ? 'Enviar' : 'Siguiente'}{!picked.length && last ? ', enviar' : ''}</button>
      {at > 0 && <button type="button" className="link" onClick={() => move(at - 1)}>Volver al anterior</button>}
      <p><small>Cuando respondan todos, se va a ver qué eligió cada uno.</small></p>
    </div>
  )
}

/** El informe: grupos por juego y qué eligió cada uno. */
export function Report({ s, go, edit, draw }: Props & { draw: () => void }) {
  if (surveyState(s) !== 'done') return <p>Los grupos salen cuando todos respondan el cuestionario.</p>
  const games = s.games.filter(g => g.enabled), voted = games.filter(g => hasVotes(g, s.answers))
  const chose = (g: Game, x: string, y: string) => (s.answers[x]?.[g.id] ?? []).includes(y)
  const why = (g: Game, [x, y]: string[]) => chose(g, x, y) && chose(g, y, x) ? 'Se eligieron' : chose(g, x, y) ? `Lo pidió ${nameOf(s, x)}` : chose(g, y, x) ? `Lo pidió ${nameOf(s, y)}` : 'Por sorteo'
  const votes = (p: Player) => s.players.reduce((n, x) => n + games.filter(g => chose(g, x.id, p.id)).length, 0)
  const top = Math.max(0, ...activeOf(s).map(votes)), stars = activeOf(s).filter(p => votes(p) === top)
  const row = (ids: string[], note: string) => (
    <div className="group row" key={ids.join()}><span className="faces">{ids.map(id => <Face key={id} index={indexOf(s, id)} size={40} />)}</span><span className="grow"><b>{list(ids.map(id => nameOf(s, id)))}</b><small>{note}</small></span></div>
  )
  const undrawn = games.some(g => !s.matches.some(m => m.game_id === g.id))
  return (
    <>
      <h2 className="title">Los grupos</h2>
      {top > 0 && <p className="after-title">{stars.length > 1 ? 'Los más pedidos' : 'La persona más pedida'}: <b>{list(stars.map(p => p.name))}</b>, con {top} {top === 1 ? 'voto' : 'votos'}{stars.length > 1 ? ' cada uno' : ''}.</p>}
      {edit && undrawn && !s.tournament.closed_at && <button className="primary wide" onClick={draw}>Sortear los partidos</button>}
      {games.map(g => {
        const pairs = duels(g, s.players, s.answers)
        return (
          <section key={g.id} className={`report ${tint(s, g)}`}>
            <h2>{g.name}</h2>
            {!voted.includes(g) ? <p>Nadie pidió a nadie: va todo por sorteo.</p>
              : g.team_size === 2 ? groupsFor(g, s.players, s.answers).map(ids => row(ids, ids.length === 3 ? 'Grupo de tres: van rotando de a dos' : why(g, ids)))
              : <><p>Los duelos más pedidos tienen prioridad en el sorteo.</p>{pairs.slice(0, 5).map(d => row(d.pair, why(g, d.pair)))}</>}
            {voted.includes(g) && <details><summary>Qué eligió cada uno</summary>
              {s.players.filter(p => s.answers[p.id]).map(p => { const ids = (s.answers[p.id][g.id] ?? []).filter(id => s.players.some(x => x.id === id)); return <p key={p.id}><b>{p.name}:</b> {ids.length ? ids.map(id => nameOf(s, id)).join(', ') : 'le da igual'}</p> })}
            </details>}
          </section>
        )
      })}
      {s.matches.length > 0 && <button className="wide" onClick={() => go('partidos')}>Ver los partidos</button>}
    </>
  )
}
