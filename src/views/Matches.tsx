import { useState, type FormEvent } from 'react'
import { rpc, run, supabase } from '../lib/db'
import { isPlayed, needsTeams, nextFor, nextUp } from '../lib/rules'
import type { Match, Snapshot } from '../lib/types'
import { Face, type Mood } from './Face'
import { gameIcon, Icon } from './Icon'
import { Confetti } from './Story'
import { activeOf, Confirm, facing, gameOf, hasScore, indexOf, isDrawn, nameOf, names, Notice, peopleOf, redraw, sentence, side, surveyPending, tint, useOnce, type Props, type Save } from './shared'

/** Todos los partidos. Se toca uno y se abre su hoja. */
export function Matches({ s, edit, save, go, mine }: Props) {
  const on = s.matches.filter(m => gameOf(s, m)?.enabled), now = nextUp(s), closed = !!s.tournament.closed_at
  const later = on.filter(m => !isPlayed(m) && !now.includes(m))
  const played = on.filter(isPlayed).sort((a, b) => (b.played_at ?? '').localeCompare(a.played_at ?? ''))
  const undrawn = s.games.filter(g => g.enabled && !isDrawn(s, g)), waiting = surveyPending(s)
  const resting = now.length ? activeOf(s).filter(p => !now.some(m => peopleOf(m).includes(p.id))) : []
  const draw = (gs = undrawn) => save(() => redraw(s, gs, s.players), 'Sorteado')
  const enough = undrawn.filter(g => activeOf(s).length >= g.team_size * 2)
  const group = (title: string, list: Match[]) => list.length > 0 && <section><h2>{title}</h2>{list.map(m => <Ticket key={m.id} s={s} m={m} mine={mine} open={() => go('partido/' + m.id)} />)}</section>
  return (
    <>
      {group('Para jugar ya', now)}
      {resting.length > 0 && <p className="light">{resting.length === 1 ? 'Descansa' : 'Descansan'} {names(resting.map(p => p.name))}.</p>}
      {group('Después', later)}
      {!on.length && <div className="card stack">
        <h2>Todavía no hay partidos</h2>
        <p>{waiting ? 'Salen solos cuando todos respondan con quién quieren jugar.' : activeOf(s).length < 2 ? 'Primero se tienen que sumar los jugadores.' : 'Falta sortearlos.'}</p>
      </div>}
      {undrawn.length > 0 && !closed && <section><h2>Sin sortear</h2>
        {undrawn.map(g => <div key={g.id} className={`ticket plain ${tint(s, g)}`}><Icon name={gameIcon(g)} size={30} /><b className="grow name">{g.name}</b><small>{g.team_size === 2 ? 'Parejas' : 'Uno contra uno'}</small></div>)}
        {edit && enough.length > 0 && (waiting ? <Confirm onConfirm={() => draw(enough)}>Sortear sin esperar el cuestionario</Confirm> : <button className="wide" onClick={() => draw(enough)}>Sortear {names(enough.map(g => g.name))}</button>)}
      </section>}
      {group('Jugados', played)}
      {edit && !closed && <button className="wide after" onClick={() => go('nuevo')}>+ Agregar un juego</button>}
      {s.tournament.survey_done_at && on.length > 0 && <button className="link light" onClick={() => go('grupos')}>Ver quién juega con quién y qué eligió cada uno</button>}
    </>
  )
}

function Ticket({ s, m, mine, open }: { s: Snapshot; m: Match; mine: string; open: () => void }) {
  const g = gameOf(s, m), done = isPlayed(m), four = needsTeams(m)
  const won = (a: boolean) => done && (a ? m.score_a! > m.score_b! : m.score_b! > m.score_a!)
  const lost = (a: boolean) => done && won(!a)
  const team = (ids: string[], a: boolean) => (
    <span className={`team${lost(a) ? ' lost' : ''}`}>
      <span className="faces">{ids.map((id, i) => <Face key={id} index={indexOf(s, id)} size={ids.length > 1 ? 38 : 50} crown={won(a) && !i} mood={lost(a) ? 'sad' : 'happy'} />)}</span>
      <b>{side(s, ids)}</b>
    </span>
  )
  return (
    <button className={`ticket ${tint(s, g)}${done ? ' over' : ''}${mine && peopleOf(m).includes(mine) ? ' own' : ''}`} onClick={open} aria-label={`${g.name}: ${done ? sentence(s, m) : four ? names(peopleOf(m).map(id => nameOf(s, id))) : `${side(s, m.side_a)} contra ${side(s, m.side_b)}`}`}>
      <span className="game"><Icon name={gameIcon(g)} size={20} />{g.name}</span>
      {four ? <span className="four-up">{peopleOf(m).map(id => <span key={id}><Face index={indexOf(s, id)} size={42} /><b>{nameOf(s, id)}</b></span>)}</span>
        : <span className="teams">{team(m.side_a, true)}<b className="vs">{done ? hasScore(m) ? `${m.score_a}-${m.score_b}` : m.score_a === m.score_b ? 'empate' : 'vs' : 'vs'}</b>{team(m.side_b, false)}</span>}
    </button>
  )
}

/** La hoja de un partido: sortear equipos, decir quién ganó y festejar. Un paso por vez. */
export function MatchSheet(props: Props & { id: string }) {
  const { s, id, edit, save, undo, mine, go, back } = props
  const m = s.matches.find(x => x.id === id), g = m && gameOf(s, m)
  const [fixing, setFixing] = useState(false)
  const [fresh, setFresh] = useState(false) // recién cargado desde acá: se festeja
  if (!m || !g) return <div className="play tint-0"><h2>Ese partido ya no está</h2><p>Se sorteó de nuevo. Fijate cuál quedó.</p><button className="primary" onClick={() => go('partidos')}>Ver los partidos</button></div>
  // El dueño carga todo; el resto, solo los partidos que juega con su cuenta.
  const canEdit = !s.tournament.closed_at && (edit || (!!mine && peopleOf(m).includes(mine)))
  const head = <p className="game"><Icon name={gameIcon(g)} size={24} />{g.name}</p>

  if (isPlayed(m) && !fixing) {
    const draw = m.score_a === m.score_b, winners = m.score_a! > m.score_b! ? m.side_a : m.side_b
    const next = fresh && mine ? nextFor(s, mine) : null
    return (
      <div className={`play ${tint(s, g)}`}>
        {fresh && !draw && <Confetti />}
        {head}
        <h2>{draw ? '¡Empate!' : `¡${winners.length > 1 ? 'Ganaron' : 'Ganó'} ${side(s, winners)}!`}</h2>
        <div className="faces win">{(draw ? peopleOf(m) : winners).map((x, i) => <Face key={x} index={indexOf(s, x)} size={draw || winners.length > 1 ? 92 : 140} crown={!draw && !i} />)}</div>
        <p className="ask">{sentence(s, m)}</p>
        {next ? <button className="primary" onClick={() => go('partido/' + next.match.id)}>Seguir: {gameOf(s, next.match).name} {facing(s, next.match, mine)}</button> : fresh && <button className="primary" onClick={back}>Listo</button>}
        {canEdit && <div className="row center">
          {undo?.match === m.id && <button className="link" onClick={() => { setFresh(false); save(undo.run, 'Deshecho') }}>Deshacer</button>}
          <button className="link" onClick={() => setFixing(true)}>Corregir</button>
        </div>}
      </div>
    )
  }
  if (needsTeams(m)) return <DrawTeams {...props} m={m} canEdit={canEdit} />
  return (
    <>
      <Score key={String(fixing)} m={m} s={s} canEdit={canEdit} edit={edit} save={save} onDone={() => { setFixing(false); setFresh(true) }} />
      {fixing && <div className="row under-play"><button className="grow" onClick={() => setFixing(false)}>Cancelar</button>{edit && <Confirm onConfirm={async () => { if (await saveScore(s, m, null, null, save, edit)) setFixing(false) }}>Borrar resultado</Confirm>}</div>}
    </>
  )
}

function DrawTeams({ s, m, canEdit, save }: Props & { m: Match; canEdit: boolean }) {
  const g = gameOf(s, m), [busy, once] = useOnce()
  const four = peopleOf(m).sort((x, y) => nameOf(s, x).localeCompare(nameOf(s, y), 'es'))
  // El mezclado dura un poco aunque la base conteste enseguida: es el momento del sorteo.
  const shuffle = () => once(async () => { await new Promise(r => setTimeout(r, 900)); await save(() => rpc('draw_teams', { p_match: m.id }), '') })
  return (
    <div className={`play ${tint(s, g)}`}>
      <p className="game"><Icon name={gameIcon(g)} size={24} />{g.name}</p>
      <h2>{busy ? 'Mezclando…' : canEdit ? '¿Quién va con quién?' : 'Juegan estos cuatro'}</h2>
      {g.note && <p>{g.note}</p>}
      <div className={`four${busy ? ' mixing' : ''}`}>{four.map(id => <span key={id} className="player"><Face index={indexOf(s, id)} size={64} /><span className="name">{nameOf(s, id)}</span></span>)}</div>
      {canEdit ? <><p>Se sortea una sola vez, cuando estén los cuatro.</p><button className="primary" type="button" disabled={busy} onClick={shuffle}>Sortear equipos</button></>
        : <p>Los equipos se sortean al momento de jugar.</p>}
    </div>
  )
}

/** Carga de un partido: tocar al que ganó alcanza; el puntaje es opcional. */
function Score({ m, s, canEdit, edit, save, onDone }: { m: Match; s: Snapshot; canEdit: boolean; edit: boolean; save: Save; onDone: () => void }) {
  const game = gameOf(s, m)
  const [pick, setPick] = useState<'a' | 'b' | 'draw' | null>(null)
  const [detail, setDetail] = useState(hasScore(m))
  const [a, setA] = useState(hasScore(m) ? String(m.score_a) : '')
  const [b, setB] = useState(hasScore(m) ? String(m.score_b) : '')
  const [error, setError] = useState('')
  const [busy, once] = useOnce()

  const write = (score_a: number, score_b: number) => once(async () => { if (await saveScore(s, m, score_a, score_b, save, edit)) onDone() })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!detail) return void (pick && write(pick === 'a' ? 1 : 0, pick === 'b' ? 1 : 0))
    const valid = (v: string) => /^\d{1,5}$/.test(v)
    if (!valid(a) || !valid(b)) return setError('Completá los dos puntajes.')
    if (+a === +b && !game.allow_draw) return setError(`En ${game.name} no hay empate: tiene que haber un ganador.`)
    setError(''); write(+a, +b)
  }
  const player = (key: 'a' | 'b', ids: string[], value: string, set: (v: string) => void) => {
    const mood: Mood = pick && pick !== 'draw' && pick !== key ? 'sad' : 'happy'
    const body = <><span className="faces">{ids.map(id => <Face key={id} index={indexOf(s, id)} size={ids.length > 1 ? 64 : 100} mood={mood} />)}</span><span className="name">{side(s, ids)}</span></>
    if (!canEdit) return <div className="player">{body}</div>
    if (detail) return <label className="player">{body}<input className="score" inputMode="numeric" pattern="[0-9]*" aria-label={`Puntaje de ${side(s, ids)}`} value={value} onChange={e => set(e.target.value)} /></label>
    return <button type="button" className="player" aria-pressed={pick === key} onClick={() => setPick(key)}>{body}</button>
  }
  return (
    <form className={`play ${tint(s, game)}`} onSubmit={submit}>
      <p className="game"><Icon name={gameIcon(game)} size={24} />{game.name}</p>
      <h2>{!canEdit ? 'Todavía no se jugó' : detail ? '¿Cómo salieron?' : '¿Quién ganó?'}</h2>
      {game.note && <p>{game.note}</p>}
      <div className="versus">{player('a', m.side_a, a, setA)}<b className="vs" aria-hidden="true">vs</b>{player('b', m.side_b, b, setB)}</div>
      {error && <p className="error" role="alert">{error}</p>}
      {canEdit && <>
        {!detail && game.allow_draw && <button type="button" aria-pressed={pick === 'draw'} onClick={() => setPick('draw')}>Empataron</button>}
        <button className="primary" disabled={busy || (!detail && !pick)}>{detail ? 'Guardar resultado' : !pick ? 'Tocá a quien ganó' : pick === 'draw' ? 'Guardar empate' : `Guardar: ${side(s, pick === 'a' ? m.side_a : m.side_b)}`}</button>
        <button type="button" className="link" onClick={() => { setDetail(!detail); setPick(null); setError('') }}>{detail ? 'Cargar solo quién ganó' : 'Anotar el puntaje'}</button>
      </>}
    </form>
  )
}

/** Guarda un resultado y comprueba que el partido siga existiendo: si se volvió a sortear, el cambio no toca nada. */
async function writeScore(id: string, fields: Pick<Match, 'score_a' | 'score_b' | 'played_at'>) {
  const { data, error } = await supabase.from('matches').update(fields).eq('id', id).select('id')
  if (error) throw error
  if (!data.length) throw new Notice('No se guardó: ese partido se volvió a sortear. Fijate cuál quedó.')
}

const saveScore = (s: Snapshot, m: Match, score_a: number | null, score_b: number | null, save: Save, edit: boolean) => save(async () => {
  // Quien no organiza pasa por la base, que comprueba que el partido sea suyo.
  if (!edit) return rpc('record_result', { p_match: m.id, p_a: score_a, p_b: score_b, p_fix: isPlayed(m) })
  // Corregir conserva la hora original: de ese orden salen los partidos sugeridos.
  await writeScore(m.id, { score_a, score_b, played_at: score_a === null ? null : m.played_at ?? new Date().toISOString() })
  if (s.tournament.tiebreak_winner) await run(supabase.from('tournaments').update({ tiebreak_winner: null }).eq('id', s.tournament.id))
}, score_a === null ? 'Resultado borrado' : '',
  // Vuelve a como estaba antes de este cambio.
  { match: m.id, run: () => !edit ? rpc('record_result', { p_match: m.id, p_a: m.score_a, p_b: m.score_b, p_fix: true }) : writeScore(m.id, { score_a: m.score_a, score_b: m.score_b, played_at: m.played_at }) })
