import { useState, type FormEvent, type ReactNode } from 'react'
import { rpc } from '../lib/db'
import { askOf, inDispute, isPlayed, needsTeams, nextFor, nextUp, settled, sideOf, notStarted, teamsOf } from '../lib/rules'
import type { Match, Snapshot } from '../lib/types'
import { Face, type Mood } from './Face'
import { gameIcon, Icon } from './Icon'
import { Confetti } from './Story'
import { notOpen } from './Waiting'
import { activeOf, altOf, Confirm, facing, gameOf, hasScore, indexOf, isDrawn, judgeOf, nameOf, names, peopleOf, redraw, reviewNote, sentence, side, surveyPending, tint, useOnce, type Props, type Save } from './shared'

/** Todos los partidos. Se toca uno y se abre su hoja. */
export function Matches({ s, edit, save, go, mine }: Props) {
  const on = s.matches.filter(m => gameOf(s, m)?.enabled), now = nextUp(s), closed = !!s.tournament.closed_at
  const later = on.filter(m => !isPlayed(m) && !now.includes(m))
  const played = on.filter(isPlayed).sort((a, b) => (b.played_at ?? '').localeCompare(a.played_at ?? ''))
  const undrawn = s.games.filter(g => g.enabled && !isDrawn(s, g)), waiting = surveyPending(s), early = notStarted(s) && !on.length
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
        <p>{early ? 'Se sortean cuando arranque el torneo.' : waiting ? 'Salen solos cuando todos respondan con quién quieren jugar.' : activeOf(s).length < 2 ? 'Primero se tienen que sumar los jugadores.' : 'Falta sortearlos.'}</p>
      </div>}
      {undrawn.length > 0 && !closed && <section><h2>Sin sortear</h2>
        {undrawn.map(g => <div key={g.id} className={`ticket plain ${tint(s, g)}`}><Icon name={gameIcon(g)} size={30} /><b className="grow name">{g.name}</b><small>{g.team_size === 2 ? 'Parejas' : 'Uno contra uno'}</small></div>)}
        {edit && early && !notOpen(s) ? <button className="wide" onClick={() => go('comienzo')}>Sortear y arrancar</button> : edit && enough.length > 0 && (waiting ? <Confirm onConfirm={() => draw(enough)}>Sortear sin esperar el cuestionario</Confirm> : <button className="wide" onClick={() => draw(enough)}>Sortear {names(enough.map(g => g.name))}</button>)}
      </section>}
      {group('Jugados', played)}
      {edit && !closed && <button className="wide after" onClick={() => go('nuevo')}>+ Agregar un juego</button>}
      {s.tournament.survey_done_at && on.length > 0 && <button className="link light" onClick={() => go('grupos')}>Ver quién juega con quién{teamsOf(s).length ? '' : ' y qué eligió cada uno'}</button>}
    </>
  )
}

function Ticket({ s, m, mine, open }: { s: Snapshot; m: Match; mine: string; open: () => void }) {
  const g = gameOf(s, m), done = isPlayed(m), four = needsTeams(m)
  const fight = inDispute(m)
  const won = (a: boolean) => settled(m) && (a ? m.score_a! > m.score_b! : m.score_b! > m.score_a!)
  const lost = (a: boolean) => won(!a)
  const team = (ids: string[], a: boolean) => (
    <span className={`team${lost(a) ? ' lost' : ''}`}>
      <span className="faces">{ids.map((id, i) => <Face key={id} index={indexOf(s, id)} size={ids.length > 1 ? 38 : 50} crown={won(a) && !i} mood={lost(a) ? 'sad' : 'happy'} />)}</span>
      <b>{side(s, ids)}</b>
    </span>
  )
  return (
    <button className={`ticket ${tint(s, g)}${done ? ' over' : ''}${mine && peopleOf(m).includes(mine) ? ' own' : ''}`} onClick={open} aria-label={`${g.name}: ${fight ? reviewNote(s, m) : done ? sentence(s, m) : four ? names(peopleOf(m).map(id => nameOf(s, id))) : `${side(s, m.side_a)} contra ${side(s, m.side_b)}`}`}>
      <span className="game"><Icon name={gameIcon(g)} size={20} />{g.name}</span>
      {four ? <span className="four-up">{peopleOf(m).map(id => <span key={id}><Face index={indexOf(s, id)} size={42} /><b>{nameOf(s, id)}</b></span>)}</span>
        : <span className="teams">{team(m.side_a, true)}<b className="vs">{settled(m) ? hasScore(m) ? `${m.score_a}-${m.score_b}` : m.score_a === m.score_b ? 'empate' : 'vs' : 'vs'}</b>{team(m.side_b, false)}</span>}
      {(fight || (done && m.review === 'pending')) && <small className={fight ? 'flag fight' : 'flag'}>{fight ? `No coinciden: define ${judgeOf(s, m)}` : 'A confirmar'}</small>}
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
  const open = !s.tournament.closed_at, plays = sideOf(m, mine)
  // El dueño carga todo; el resto, solo los partidos que juega con su cuenta.
  const canEdit = open && (edit || !!plays)
  // Lo cambia el lado que lo cargó mientras nadie contestó. Ya definido, solo quien organiza.
  const waiting = m.review === 'pending' && plays
  const canFix = open && (waiting ? plays === sideOf(m, m.loaded_by) : edit)
  const ask = open ? askOf(m, mine, edit) : null
  const head = <p className="game"><Icon name={gameIcon(g)} size={24} />{g.name}</p>
  const done = () => { setFixing(false); setFresh(true) }

  if (inDispute(m)) return <Dispute key={m.referee} {...props} m={m} head={head} decide={ask === 'decide'} onDone={done} />
  if (ask === 'confirm' && !fixing) return <Answer {...props} m={m} head={head} onDone={done} onDifferent={() => setFixing(true)} />
  if (isPlayed(m) && !(fixing && (canFix || ask))) {
    const draw = m.score_a === m.score_b, winners = m.score_a! > m.score_b! ? m.side_a : m.side_b
    const next = fresh && mine ? nextFor(s, mine) : null, note = reviewNote(s, m)
    return (
      <div className={`play ${tint(s, g)}`}>
        {fresh && !draw && <Confetti />}
        {head}
        <h2>{draw ? '¡Empate!' : `¡${winners.length > 1 ? 'Ganaron' : 'Ganó'} ${side(s, winners)}!`}</h2>
        <div className="faces win">{(draw ? peopleOf(m) : winners).map((x, i) => <Face key={x} index={indexOf(s, x)} size={draw || winners.length > 1 ? 92 : 140} crown={!draw && !i} />)}</div>
        <p className="ask">{sentence(s, m)}</p>
        {note && <p>{note}</p>}
        {next ? <button className="primary" onClick={() => go('partido/' + next.match.id)}>Seguir: {gameOf(s, next.match).name} {facing(s, next.match, mine)}</button> : fresh && <button className="primary" onClick={back}>Listo</button>}
        {canFix && <div className="row center">
          {undo?.match === m.id && <button className="link" onClick={() => { setFresh(false); save(undo.run, 'Deshecho') }}>Deshacer</button>}
          <button className="link" onClick={() => setFixing(true)}>Corregir</button>
        </div>}
      </div>
    )
  }
  if (needsTeams(m)) return <DrawTeams {...props} m={m} canEdit={canEdit} />
  return (
    <>
      <Score key={String(fixing)} m={m} s={s} canEdit={canEdit} title={ask ? '¿Cómo salió, entonces?' : ''} save={save} onDone={done} />
      {fixing && <div className="row under-play"><button className="grow" onClick={() => setFixing(false)}>Cancelar</button>{canFix && <Confirm onConfirm={async () => { if (await saveScore(m, null, null, save)) setFixing(false) }}>Borrar resultado</Confirm>}</div>}
    </>
  )
}

type Step = Props & { m: Match; head: ReactNode; onDone: () => void }

/** El otro lado cargó el resultado: alcanza con decir que sí. */
function Answer({ s, m, head, save, onDone, onDifferent }: Step & { onDifferent: () => void }) {
  const [busy, once] = useOnce()
  const draw = m.score_a === m.score_b, winners = m.score_a! > m.score_b! ? m.side_a : m.side_b
  const yes = () => once(async () => { if (await save(() => rpc('confirm_result', { p_match: m.id, p_a: m.score_a, p_b: m.score_b }), '')) onDone() })
  return (
    <div className={`play ${tint(s, gameOf(s, m))}`}>
      {head}
      <h2>¿Fue así?</h2>
      <div className="faces">{(draw ? peopleOf(m) : winners).map((x, i) => <Face key={x} index={indexOf(s, x)} size={draw || winners.length > 1 ? 84 : 120} crown={!draw && !i} />)}</div>
      <p className="ask">{sentence(s, m)}</p>
      <p>Lo cargó {nameOf(s, m.loaded_by ?? '')}.</p>
      <button className="primary" disabled={busy} onClick={yes}>Sí, fue así</button>
      <button disabled={busy} onClick={onDifferent}>No, salió distinto</button>
    </div>
  )
}

const PATIENCE = 3 * 60e3 // igual que en pass_referee

/** Los dos lados cargaron cosas distintas: elige el tercero; los que jugaron esperan o le dan la razón al otro. */
function Dispute({ s, m, edit, mine, save, head, decide, onDone }: Step & { decide: boolean }) {
  const [pick, setPick] = useState<Match | null>(null)
  const [taking, setTaking] = useState(false)
  const [busy, once] = useOnce()
  const plays = sideOf(m, mine), other = altOf(m), open = !s.tournament.closed_at
  const mineFirst = plays === sideOf(m, m.loaded_by), theirs = mineFirst ? other : m
  const choosing = open && (decide || taking)
  const act = (name: string, args: object, end?: () => void) => once(async () => { if (await save(() => rpc(name, { p_match: m.id, ...args }), '')) end?.() })
  const version = (v: Match, by: string | null | undefined) => {
    const body = <><b className="ask">{sentence(s, v)}</b><small>Según {nameOf(s, by ?? '')}</small></>
    return choosing ? <button type="button" className="version" aria-pressed={!!pick && pick.score_a === v.score_a && pick.score_b === v.score_b} onClick={() => setPick(v)}>{body}</button> : <div className="version">{body}</div>
  }
  const late = m.referee && Date.now() - Date.parse(m.review_at ?? '') > PATIENCE
  return (
    <div className={`play ${tint(s, gameOf(s, m))}`}>
      {head}
      <h2>{choosing ? '¿Cómo salió?' : 'No coinciden'}</h2>
      {decide && <p>No se ponen de acuerdo y te tocó definir a vos.</p>}
      {version(m, m.loaded_by)}
      {version(other, m.alt_by)}
      {choosing ? <>
        <button className="primary" disabled={busy || !pick} onClick={() => act('record_result', { p_a: pick!.score_a, p_b: pick!.score_b, p_fix: true }, onDone)}>{pick ? 'Fue así' : 'Tocá lo que pasó'}</button>
        {decide && m.referee && <button className="link" disabled={busy} onClick={() => act('pass_referee', { p_from: m.referee })}>No lo vi, que decida otro</button>}
      </> : <>
        <p>Lo define {judgeOf(s, m)}. Hasta entonces no suma.</p>
        {open && plays && <button disabled={busy} onClick={() => act('confirm_result', { p_a: theirs.score_a, p_b: theirs.score_b }, onDone)}>{(plays === 'a' ? m.side_b : m.side_a).length > 1 ? 'Tienen razón ellos' : `Tiene razón ${side(s, plays === 'a' ? m.side_b : m.side_a)}`}</button>}
        {open && edit && !plays && <button onClick={() => setTaking(true)}>Definirlo yo</button>}
        {open && late && (plays || edit) && <button className="link" disabled={busy} onClick={() => act('pass_referee', { p_from: m.referee })}>{judgeOf(s, m)} no contesta: que decida otro</button>}
      </>}
    </div>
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
function Score({ m, s, canEdit, title, save, onDone }: { m: Match; s: Snapshot; canEdit: boolean; title: string; save: Save; onDone: () => void }) {
  const game = gameOf(s, m)
  const [pick, setPick] = useState<'a' | 'b' | 'draw' | null>(null)
  const [detail, setDetail] = useState(hasScore(m))
  const [a, setA] = useState(hasScore(m) ? String(m.score_a) : '')
  const [b, setB] = useState(hasScore(m) ? String(m.score_b) : '')
  const [error, setError] = useState('')
  const [busy, once] = useOnce()

  const write = (score_a: number, score_b: number) => once(async () => { if (await saveScore(m, score_a, score_b, save)) onDone() })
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
      <h2>{!canEdit ? 'Todavía no se jugó' : title || (detail ? '¿Cómo salieron?' : '¿Quién ganó?')}</h2>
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

/** La base decide qué significa según quién lo manda: cargarlo, contestar o corregir. */
const saveScore = (m: Match, p_a: number | null, p_b: number | null, save: Save) => save(
  () => rpc('record_result', { p_match: m.id, p_a, p_b, p_fix: isPlayed(m) }), p_a === null ? 'Resultado borrado' : '',
  isPlayed(m) ? undefined : { match: m.id, run: () => rpc('record_result', { p_match: m.id, p_a: null, p_b: null, p_fix: true }) })
