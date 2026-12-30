import { useState, type ChangeEvent, type FormEvent } from 'react'
import { rpc, supabase } from '../lib/db'
import { hasVotes, isPlayed, surveyState } from '../lib/rules'
import { squarePhoto } from '../lib/photo'
import type { Choices, Game, Player, Snapshot } from '../lib/types'
import { Face } from './Face'
import { Login } from './Login'
import { Confirm, indexOf, nameOf, names as list, tint, versus, useOnce, type Props } from './shared'

const activeOf = (s: Snapshot) => s.players.filter(p => p.active)
const waitingFor = (s: Snapshot) => activeOf(s).filter(p => !s.answered.includes(p.id))

/** En la tabla: el próximo paso de quien mira. */
export function NextStep({ s, mine, email, go }: Props) {
  if (s.tournament.closed_at) return null
  const state = surveyState(s), total = activeOf(s).length
  const [text, action, to]: string[] = !mine ? [email ? 'Ya entraste. ¿Quién sos?' : 'Entrá con tu mail para jugar', email ? 'Elegir' : 'Sumate', 'jugar']
    : state === 'open' && !s.answered.includes(mine) ? ['¿Con quién querés jugar?', 'Responder', 'jugar']
    : state === 'open' ? [`Respondieron ${total - waitingFor(s).length} de ${total}`, 'Ver', 'jugar']
    : state === 'joining' ? [`Ya son ${total} de ${s.tournament.survey_size}`, 'Ver', 'jugar']
    : state === 'done' && !s.matches.some(isPlayed) ? ['¡Ya se sabe quién juega con quién!', 'Ver', 'grupos'] : []
  return text ? <button className="turn step-up" onClick={() => go(to)}><b className="grow">{text}</b><span>{action}</span></button> : null
}

/** Entrar, decir quién sos y responder: un paso por pantalla. */
export function Join(props: Props) {
  const { s, email, mine, go } = props
  const [again, setAgain] = useState(false)
  const skipKey = 'sinfoto:' + s.tournament.slug
  const [skipped, setSkipped] = useState(() => { try { return !!localStorage.getItem(skipKey) } catch { return false } })
  const skip = () => { setSkipped(true); try { localStorage.setItem(skipKey, '1') } catch { /* navegación privada */ } }
  const state = surveyState(s)
  if (!email) return <Login first title="Sumate al torneo" hint="Con tu cuenta cargás los resultados de tus partidos y elegís con quién jugar." />
  const out = <p className="mute after">{email} · <button className="link" onClick={() => supabase.auth.signOut()}>Salir</button></p>
  if (!mine) return <>{s.me ? <p>Quien organiza marcó que te fuiste. Si volviste, avisale.</p> : <Claim {...props} />}{out}</>
  if (!skipped && !s.players.find(p => p.id === mine)?.photo_at) return (
    <div className="stack">
      <h2 className="flat">Sacate una selfie</h2>
      <p>Va a ser tu cara en todo el torneo. La ven todos los que tengan el link.</p>
      <Selfie {...props} onDone={() => scrollTo(0, 0)} />
      <button className="link" onClick={skip}>Ahora no</button>
    </div>
  )
  if (state === 'open' && (again || !s.answered.includes(mine))) return <Survey {...props} onDone={() => { setAgain(false); scrollTo(0, 0) }} />
  const missing = waitingFor(s), left = s.tournament.survey_size - activeOf(s).length
  return (
    <div className="stack">
      <div className="row"><Face index={indexOf(s, mine)} size={64} /><h2 className="grow flat">Hola, {nameOf(s, mine)}</h2></div>
      <Alias {...props} />
      <ChangePhoto {...props} />
      {state === 'joining' && <><p>{left === 1 ? 'Falta 1 persona' : `Faltan ${left} personas`} para abrir el cuestionario. Ahí elegís con quién querés jugar.</p><p className="mute">Ya están: {list(activeOf(s).map(p => p.name))}.</p></>}
      {state === 'open' && <>
        <p>¡Listo, guardamos tus respuestas! {missing.length ? `Falta que ${missing.length > 1 ? 'respondan' : 'responda'} ${list(missing.map(p => p.name))}.` : ''} Cuando estén todas, la app sortea los partidos.</p>
        <button onClick={() => setAgain(true)}>Cambiar mis respuestas</button>
      </>}
      {state === 'done' && <button className="primary" onClick={() => go('grupos')}>Ver quién juega con quién</button>}
      {(state === 'done' || state === 'off') && <><p>Cuando termine un partido tuyo, cargá el resultado en Partidos.</p><button onClick={() => go('partidos')}>Ir a los partidos</button></>}
      {out}
    </div>
  )
}

function Claim({ s, save }: Props) {
  const [pick, setPick] = useState<Player | null>(null)
  const [name, setName] = useState('')
  const [busy, once] = useOnce()
  const free = activeOf(s).filter(p => !p.linked)
  const room = !s.tournament.closed_at && activeOf(s).length < s.tournament.survey_size
  const join = (e: FormEvent) => {
    e.preventDefault()
    if (name.trim()) once(() => save(() => rpc('join_tournament', { p_slug: s.tournament.slug, p_player: pick?.id ?? null, p_name: name.trim() }), '¡Ya estás adentro!'))
  }
  const form = (label: string) => (
    <form className="stack" onSubmit={join}>
      <label>{label}<input maxLength={24} required value={name} onChange={e => setName(e.target.value)} /></label>
      <button className="primary" disabled={busy}>Sumarme</button>
    </form>
  )
  if (pick) return (
    <div className="stack">
      <h2 className="flat">Hola, {pick.name}</h2>
      {form('Tu apodo: así te va a ver todo el torneo')}
      <button className="link" onClick={() => { setPick(null); setName('') }}>No soy {pick.name}</button>
    </div>
  )
  return (
    <div className="stack">
      <h2 className="flat">¿Quién sos?</h2>
      {free.length > 0 && <div className="who">{free.map(p => <button key={p.id} onClick={() => { setPick(p); setName(p.name) }}><Face index={indexOf(s, p.id)} size={48} />{p.name}</button>)}</div>}
      {room ? form(free.length ? 'Si no estás en la lista, tu apodo' : 'Tu apodo: así te va a ver todo el torneo')
        : !free.length && <p>Ya están los {activeOf(s).length} jugadores. Si falta lugar para vos, avisale a quien organiza.</p>}
    </div>
  )
}

function Alias({ s, save, mine }: Props) {
  const [name, setName] = useState<string | null>(null)
  const [busy, once] = useOnce()
  if (name === null) return <button className="link" onClick={() => setName(nameOf(s, mine))}>Cambiar mi apodo</button>
  return (
    <form className="stack" onSubmit={e => { e.preventDefault(); if (name.trim()) once(async () => { if (await save(() => rpc('set_alias', { p_tournament: s.tournament.id, p_name: name.trim() }), 'Apodo cambiado')) setName(null) }) }}>
      <label>Tu apodo: así te ve todo el torneo<input autoFocus maxLength={24} required value={name} onChange={e => setName(e.target.value)} /></label>
      <button className="primary" disabled={busy}>Guardar apodo</button>
    </form>
  )
}

/** Dos entradas de archivo: con `capture` el teléfono abre directo la cámara de adelante; sin eso, las fotos guardadas. */
function Selfie({ s, save, mine, onDone }: Props & { onDone: () => void }) {
  const [photo, setPhoto] = useState('')
  const [error, setError] = useState('')
  const [busy, once] = useOnce()
  const read = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // así se puede volver a elegir la misma
    if (!file) return
    setError('')
    try { setPhoto(await squarePhoto(file)) } catch { setError('No pudimos abrir esa foto. Probá con otra.') }
  }
  const send = () => once(async () => { if (await save(() => rpc('set_photo', { p_tournament: s.tournament.id, p_image: photo }), '¡Foto guardada!')) onDone() })
  return (
    <>
      <div className="faces"><Face index={indexOf(s, mine)} size={150} photo={photo || undefined} /></div>
      {photo && <button className="primary" disabled={busy} onClick={send}>Usar esta foto</button>}
      <label className={`pick ${photo ? '' : 'primary'}`}>{photo ? 'Sacar otra' : 'Sacarme una selfie'}<input type="file" accept="image/*" capture="user" onChange={read} /></label>
      {!photo && <label className="pick">Elegir una de mis fotos<input type="file" accept="image/*" onChange={read} /></label>}
      {error && <p className="error" role="alert">{error}</p>}
    </>
  )
}

function ChangePhoto(props: Props) {
  const { s, save, mine } = props
  const [open, setOpen] = useState(false)
  const has = !!s.players.find(p => p.id === mine)?.photo_at
  if (!open) return <button className="link" onClick={() => setOpen(true)}>{has ? 'Cambiar mi foto' : 'Ponerme una foto'}</button>
  return (
    <div className="stack">
      <Selfie {...props} onDone={() => setOpen(false)} />
      {has && <Confirm onConfirm={async () => { if (await save(() => rpc('set_photo', { p_tournament: s.tournament.id, p_image: null }), 'Foto borrada')) setOpen(false) }}>Borrar mi foto</Confirm>}
      <button className="link" onClick={() => setOpen(false)}>Cancelar</button>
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
      <p>Tocá hasta dos, en orden.{g.team_size === 2 && ' La pareja se sortea al jugar, y a quien elijas le da más chances.'}</p>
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

/** El informe: quiénes juegan cada partido y qué eligió cada uno. */
export function Report({ s, go, edit, draw }: Props & { draw: () => void }) {
  if (surveyState(s) !== 'done') return <p>Los partidos salen cuando todos respondan el cuestionario.</p>
  const games = s.games.filter(g => g.enabled)
  const chose = (g: Game, x: string, y: string) => (s.answers[x]?.[g.id] ?? []).includes(y)
  const why = (g: Game, x: string, y: string) => chose(g, x, y) && chose(g, y, x) ? 'Se eligieron' : chose(g, x, y) ? `Lo pidió ${nameOf(s, x)}` : chose(g, y, x) ? `Lo pidió ${nameOf(s, y)}` : 'Por sorteo'
  const votes = (p: Player) => s.players.reduce((n, x) => n + games.filter(g => chose(g, x.id, p.id)).length, 0)
  const top = Math.max(0, ...activeOf(s).map(votes)), stars = activeOf(s).filter(p => votes(p) === top)
  const undrawn = games.some(g => !s.matches.some(m => m.game_id === g.id))
  return (
    <>
      <h2 className="title">Quién juega con quién</h2>
      {top > 0 && <p className="after-title">{stars.length > 1 ? 'Los más pedidos' : 'La persona más pedida'}: <b>{list(stars.map(p => p.name))}</b>, con {top} {top === 1 ? 'voto' : 'votos'}{stars.length > 1 ? ' cada uno' : ''}.</p>}
      {edit && undrawn && !s.tournament.closed_at && <button className="primary wide" onClick={draw}>Sortear los que faltan</button>}
      {games.map(g => {
        const matches = s.matches.filter(m => m.game_id === g.id)
        return (
          <section key={g.id} className={`report ${tint(s, g)}`}>
            <h2>{g.name}</h2>
            {g.team_size === 2 && <p>En cada partido, los equipos se sortean al momento de jugar.</p>}
            {!matches.length && <p>Todavía no se sorteó.</p>}
            {matches.map(m => <div className="group row" key={m.id}>
              <span className="faces">{[...m.side_a, ...m.side_b].map(id => <Face key={id} index={indexOf(s, id)} size={g.team_size === 2 ? 28 : 40} />)}</span>
              <span className="grow"><b>{versus(s, m)}</b>{g.team_size === 1 && <small>{why(g, m.side_a[0], m.side_b[0])}</small>}</span>
            </div>)}
            {hasVotes(g, s.answers) && <details><summary>Qué eligió cada uno</summary>
              {s.players.filter(p => s.answers[p.id]).map(p => { const ids = (s.answers[p.id][g.id] ?? []).filter(id => s.players.some(x => x.id === id)); return <p key={p.id}><b>{p.name}:</b> {ids.length ? ids.map(id => nameOf(s, id)).join(', ') : 'le da igual'}</p> })}
            </details>}
          </section>
        )
      })}
      {s.matches.length > 0 && <button className="wide" onClick={() => go('partidos')}>Ir a los partidos</button>}
    </>
  )
}
