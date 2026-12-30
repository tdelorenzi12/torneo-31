import { useEffect, useRef, useState, type FormEvent } from 'react'
import { rpc, run, supabase, useTournament } from '../lib/db'
import { isPlayed, needsTeams, nextFor, nextUp, outcome, parseAmount, sameRank, splitExpenses, standings } from '../lib/rules'
import type { Game, Match, Snapshot } from '../lib/types'
import { Face, Photos, type Mood } from './Face'
import { Join, NextStep, Report } from './Join'
import { NewGame, Organize, SECTIONS } from './Organize'
import { Confirm, firstDraw, hasScore, indexOf, money, nameOf, names, Notice, num, publicLink, redraw, side, surveyPending, tint, useOnce, versus, type Props, type Save } from './shared'

const TABS = [['tabla', 'Tabla'], ['partidos', 'Partidos'], ['cuentas', 'Cuentas'], ['novedades', 'Novedades']] as const

export function TournamentPage({ slug }: { slug: string }) {
  const { data: s, status, isOwner, email, photos, changed } = useTournament(slug)
  const [tab, setTab] = useState(() => location.hash.slice(1) || 'tabla')
  const [msg, setMsg] = useState('')
  // Lo último que se puede deshacer. Va fijo en Partidos, no en el aviso: un botón flotante tapa a otros.
  const [undo, setUndo] = useState<{ text: string; run: () => Promise<unknown> } | null>(null)
  // Quién mira: queda guardado solo en este teléfono.
  const [me, setMeState] = useState(() => { try { return localStorage.getItem('yo:' + slug) ?? '' } catch { return '' } })
  const setMe = (id: string) => { setMeState(id); try { localStorage.setItem('yo:' + slug, id) } catch { /* navegación privada */ } }
  useEffect(() => { if (s) document.title = s.tournament.name }, [s])
  useEffect(() => { if (msg) { const t = setTimeout(() => setMsg(''), 4000); return () => clearTimeout(t) } }, [msg])

  // Cuando responde el último, el primer teléfono de un jugador que se entera sortea los partidos.
  const drawing = useRef('')
  const due = s && s.me && s.tournament.survey_done_at && !s.tournament.closed_at && !s.matches.length ? s.tournament.survey_done_at : ''
  useEffect(() => {
    if (!s || !due || drawing.current === due) return
    drawing.current = due
    // Si falla se vuelve a probar con la próxima actualización.
    firstDraw(s).then(ok => ok && changed(), () => { drawing.current = '' })
  }, [s, due, changed])

  const save: Save = async (action, done = 'Guardado', back) => {
    try { await action(); await changed(); setMsg(done); setUndo(back ? { text: done, run: back } : null); return true }
    catch (e) {
      setMsg(e instanceof Notice ? e.message : 'No se pudo guardar. Revisá la conexión y probá de nuevo.')
      changed() // pudo guardarse una parte: mostrar lo que quedó
      return false
    }
  }
  const go = (t: string) => { setTab(t); history.replaceState(null, '', '#' + t); scrollTo(0, 0) }

  if (!s) return (
    <div className="page narrow"><p className="card">
      {status === 'missing' ? 'No encontramos este torneo. Fijate que el link esté completo.'
        : status === 'offline' ? 'No se pudo cargar. Revisá la conexión: volvemos a probar solos.' : 'Cargando el torneo…'}
    </p></div>
  )
  const playing = (id: string | null) => (id && s.players.some(p => p.active && p.id === id) ? id : '')
  const mine = playing(s.me)
  const props: Props = { s, edit: isOwner, save, go, me: mine || playing(me), setMe, mine, email }
  const on = s.matches.filter(m => s.games.some(g => g.enabled && g.id === m.game_id))
  const total = on.length, left = on.filter(m => !isPlayed(m)).length
  // La barra es igual para todos; organizar va aparte, en su propio botón.
  const organizing = isOwner && (tab === 'organizar' || tab in SECTIONS)
  const current = organizing || tab === 'jugar' || tab === 'grupos' || TABS.some(([k]) => k === tab) ? tab : 'tabla'
  return (
    <Photos value={s.players.map(p => photos[p.id])}>
    <div className="page" data-tab={current}>
      <header>
        {isOwner && <button className="organize" aria-pressed={organizing} onClick={() => go(organizing ? 'tabla' : 'organizar')}>{organizing ? 'Volver al torneo' : 'Organizar'}</button>}
        <div className="heading">
          <h1>{s.tournament.name}</h1>
          {total > 0 && <p>Van {total - left} de {total} partidos</p>}
          {status === 'offline' && <p>Sin conexión: puede estar desactualizado.</p>}
        </div>
      </header>
      <nav aria-label="Secciones">
        {TABS.map(([k, label]) => <button key={k} aria-current={k === current ? 'page' : undefined} onClick={() => go(k)}>{label}</button>)}
      </nav>
      <main>
        <section className="table"><Table {...props} /></section>
        <section className="detail sheet">
          {(current === 'partidos' || current === 'tabla') && <Matches {...props} undo={undo} />}
          {current === 'novedades' && <NewsView {...props} />}
          {current === 'cuentas' && <Expenses {...props} />}
          {current === 'jugar' && <Join {...props} />}
          {current === 'grupos' && <Report {...props} draw={() => { const left = s.games.filter(g => g.enabled && !s.matches.some(m => m.game_id === g.id)); save(() => redraw(s, left, s.players), 'Sorteado') }} />}
          {organizing && <Organize {...props} section={current} />}
        </section>
      </main>
      {msg && <div className="toast" role="status">{msg}</div>}
    </div>
    </Photos>
  )
}

/** Lo primero que quiere saber un invitado: cuándo le toca. */
function MyTurn({ s, me, mine, setMe, go }: Props) {
  const [choosing, setChoosing] = useState(false)
  const players = s.players.filter(p => p.active)
  if (!players.length || !s.matches.length || s.tournament.closed_at) return null
  if (choosing) return (
    <div className="turn choose">
      <b>¿Quién sos?</b>
      <div className="who">{players.map(p => <button key={p.id} aria-pressed={p.id === me} onClick={() => { setMe(p.id); setChoosing(false) }}><Face index={indexOf(s, p.id)} size={40} />{p.name}</button>)}</div>
      <button className="link" onClick={() => setChoosing(false)}>Ahora no</button>
    </div>
  )
  if (!me) return <button className="turn" onClick={() => setChoosing(true)}><b className="grow">¿Quién sos? Mirá cuándo te toca</b><span>Elegir</span></button>
  const next = nextFor(s, me), m = next?.match
  const four = m && needsTeams(m)
  const mates = m && (m.side_a.includes(me) ? m.side_a : m.side_b).filter(id => id !== me)
  const rivals = m && (m.side_a.includes(me) ? m.side_b : m.side_a)
  return (
    <div className="turn">
      <Face index={indexOf(s, me)} size={44} />
      <button className="grow what" onClick={() => go('partidos')}>
        <small>{!next ? `${nameOf(s, me)}, por ahora` : next.now ? `${nameOf(s, me)}, podés jugar ya` : `${nameOf(s, me)}, después te toca`}</small>
        <b>{m ? `${s.games.find(g => g.id === m.game_id)?.name}${four ? ` con ${names([...m.side_a, ...m.side_b].filter(id => id !== me).map(id => nameOf(s, id)))}` : `${mates!.length ? ` con ${side(s, mates!)}` : ''} contra ${side(s, rivals!)}`}` : 'No te quedan partidos'}</b>
      </button>
      {mine ? <button className="link" onClick={() => go('jugar')}>Mi cuenta</button> : <button className="link" onClick={() => setChoosing(true)}>Cambiar</button>}
    </div>
  )
}

function Table(props: Props) {
  const { s, edit, save, go, me } = props
  const t = s.tournament, result = outcome(s, !!t.closed_at, t.tiebreak_winner)
  // El porcentaje solo hace falta si se cerró con partidos sin jugar.
  const closed = !!t.closed_at && s.matches.some(m => !isPlayed(m) && s.games.some(g => g.enabled && g.id === m.game_id))
  const rows = standings(s, closed)
  const [challenge, setChallenge] = useState(t.tiebreak_challenge ?? '')
  const started = rows.some(r => r.played)
  const share = async () => {
    const text = [`🏆 ${t.name}`, ...rows.map((r, i) => `${i + 1}. ${r.player.name}: ${closed ? num(r.rate * 100) + '%' : num(r.points) + ' pts'}`), publicLink()].join('\n')
    if (navigator.share) navigator.share({ text }).catch(() => {})
    else await save(() => navigator.clipboard.writeText(text), 'Copiado')
  }
  const setTie = (fields: object, done?: string) => save(() => run(supabase.from('tournaments').update(fields).eq('id', t.id)), done)

  // Puesto de cada uno; los empatados comparten número.
  let pos = 0
  const ranked = rows.map((r, i) => {
    if (!i || !sameRank(rows[i - 1], r, closed)) pos = i + 1
    return { ...r, pos, score: closed ? num(r.rate * 100) + '%' : num(r.points), value: closed ? r.rate : r.points }
  })
  const podium = started && ranked.length >= 3 ? ranked.slice(0, 3) : []
  const rest = ranked.slice(podium.length)
  const best = Math.max(...ranked.map(r => r.value), 0)
  const lastPos = ranked.at(-1)?.pos
  const mood = (r: { pos: number }): Mood => (!started || r.pos <= 3 ? 'happy' : r.pos === lastPos ? 'sad' : 'calm')

  return (
    <>
      {result.kind === 'champion' && (
        <div className="champion">
          <div className="confetti" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} />)}</div>
          <Face index={indexOf(s, result.player.id)} size={132} crown />
          <h2>¡Ganó {result.player.name}!</h2>
          <p>Paga {num(Number(t.discount))}% menos</p>
        </div>
      )}
      {result.kind === 'tie' && (
        <div className="tie stack">
          <h2>¡Empate en la punta!</h2>
          <div className="faces">{result.players.map(p => <Face key={p.id} index={indexOf(s, p.id)} size={56} />)}</div>
          <p>{result.players.map(p => p.name).join(', ')} definen con una prueba. La elige el resto.</p>
          {edit ? <>
            <label>Prueba o prenda<input maxLength={200} value={challenge} onChange={e => setChallenge(e.target.value)} onBlur={() => challenge !== (t.tiebreak_challenge ?? '') && setTie({ tiebreak_challenge: challenge || null })} placeholder="Ej: flexiones de brazos" /></label>
            <p><b>¿Quién ganó?</b></p>
            <div className="chips wraps">{result.players.map(p => <Confirm key={p.id} onConfirm={() => setTie({ tiebreak_winner: p.id, tiebreak_challenge: challenge || null }, '¡Hay campeón!')}>{p.name}</Confirm>)}</div>
          </> : t.tiebreak_challenge && <p><b>Prueba:</b> {t.tiebreak_challenge}</p>}
        </div>
      )}
      <NextStep {...props} />
      <MyTurn {...props} />
      {podium.length > 0 && (
        <ol className="podium" aria-label="Podio">
          {podium.map((r, i) => (
            <li key={r.player.id} className={`step step-${Math.min(r.pos, 3)} place-${i + 1}`}>
              <Face index={indexOf(s, r.player.id)} size={i ? 72 : 92} crown={r.pos === 1 && result.kind !== 'champion'} />
              <b>{r.player.name}</b>
              <span className="block"><span className="pos">{r.pos}</span><span>{r.score}{!closed && ' pts'}</span><small>jugó {r.played} de {r.assigned}</small></span>
            </li>
          ))}
        </ol>
      )}
      <div className="sheet">
      {!rows.length && <div className="stack"><p>Todavía no hay jugadores.</p>{edit && <button className="primary" onClick={() => go('jugadores')}>Cargar jugadores</button>}</div>}
      <ol className="rank">
        {rest.map(r => (
          <li key={r.player.id} className={r.player.id === me ? 'mine' : undefined}>
            <span className="pos">{started ? r.pos : ''}</span>
            <Face index={indexOf(s, r.player.id)} mood={mood(r)} />
            <span className="grow">
              <span className="row"><b className="grow">{r.player.name}</b><b>{r.score}{!closed && ' pts'}</b></span>
              <span className="bar"><span style={{ width: `${best ? (r.value / best) * 100 : 0}%` }} /></span>
              {started && !closed && <small>Jugó {r.played} de {r.assigned}</small>}
              {closed && !r.eligible && <small>No llegó a la mitad de sus partidos</small>}
            </span>
          </li>
        ))}
      </ol>
      <details>
        <summary>Cómo se puntúa</summary>
        <p>Ganar 3, empatar 1, perder 0. En parejas suman los dos. Cada juego se juega una sola vez y da hasta 6 puntos. Si no da justo y te toca jugar dos partidos en uno, cada uno vale la mitad.</p>
        <p>El campeón se define cuando el organizador cierra el torneo. Si quedan partidos sin jugar, gana el mejor rendimiento (puntos logrados sobre posibles) entre quienes jugaron al menos la mitad de sus partidos.</p>
        <p>Si hay empate en la punta, el resto elige una prueba. Quien se va queda afuera.</p>
      </details>
      {rows.length > 0 && <button onClick={share}>Compartir posiciones</button>}
      </div>
    </>
  )
}

function Matches({ s, edit, save, go, me, mine: linked, undo }: Props & { undo: { text: string; run: () => Promise<unknown> } | null }) {
  const games = s.games.filter(g => g.enabled)
  const [pick, setPick] = useState('ahora')
  const game = games.find(g => g.id === pick)
  const canEdit = edit && !s.tournament.closed_at
  // El dueño carga todo; el resto, solo los partidos que juega con su cuenta.
  const canScore = (m: Match) => canEdit || (!s.tournament.closed_at && !!linked && [...m.side_a, ...m.side_b].includes(linked))
  const waiting = surveyPending(s)
  const mine = pick === 'mios' && !!me
  const list = game ? s.matches.filter(m => m.game_id === game.id)
    : mine ? s.matches.filter(m => [...m.side_a, ...m.side_b].includes(me) && games.some(g => g.id === m.game_id)) : nextUp(s)
  const draw = (g: Game) => save(() => redraw(s, [g], s.players), 'Sorteado')
  const enough = (g: Game) => s.players.filter(p => p.active).length >= g.team_size * 2
  const gameOf = (m: Match) => games.find(g => g.id === m.game_id)!
  const pending = list.filter(m => !isPlayed(m)), played = list.filter(isPlayed)
  // Uno grande y el resto en fila: se toca otro para agrandarlo.
  const [openId, setOpenId] = useState('')
  const main = pending.find(m => m.id === openId) ?? (mine ? nextFor(s, me)?.match : undefined) ?? pending[0]
  const resting = !game && !mine && list.length ? s.players.filter(p => p.active && !list.some(m => [...m.side_a, ...m.side_b].includes(p.id))) : []
  const undrawn = games.filter(g => !s.matches.some(m => m.game_id === g.id))
  const allPlayed = s.matches.length > 0 && !list.length && !undrawn.length
  const active = s.players.filter(p => p.active).length
  return (
    <>
      <div className="chips">
        <button aria-pressed={pick === 'ahora'} onClick={() => setPick('ahora')}>Para jugar ya</button>
        {me && <button aria-pressed={mine} onClick={() => setPick('mios')}>Los míos</button>}
        {games.map(g => <button key={g.id} aria-pressed={g.id === pick} onClick={() => setPick(g.id)}>{g.name}</button>)}
        {canEdit && <button className="add" aria-pressed={pick === 'nuevo'} onClick={() => setPick('nuevo')}>+ Juego</button>}
      </div>
      {pick === 'nuevo' && canEdit && <NewGame s={s} save={save} onDone={id => setPick(id)} />}
      {pick === 'ahora' && !list.length && (
        <div className="stack">
          <h2>{allPlayed ? '¡Se jugó todo!' : 'No hay partidos para jugar'}</h2>
          {canEdit && active < 2 && <button className="primary" onClick={() => go('jugadores')}>Cargar jugadores</button>}
          {waiting && <><p>Los partidos se sortean cuando todos respondan el cuestionario.</p><button className="primary" onClick={() => go('jugar')}>Ir al cuestionario</button></>}
          {canEdit && active >= 2 && undrawn.length > 0 && (waiting ? <Confirm onConfirm={() => save(() => redraw(s, undrawn, s.players), 'Sorteado')}>Sortear sin esperar</Confirm> : <button className="primary" onClick={() => save(() => redraw(s, undrawn, s.players), 'Sorteado')}>Sortear {undrawn.map(g => g.name).join(', ')}</button>)}
          {canEdit && allPlayed && <><p>¿Sumamos otro juego o coronamos al campeón?</p><button className="primary" onClick={() => setPick('nuevo')}>Agregar otro juego</button><button onClick={() => go('cierre')}>Cerrar y coronar</button></>}
        </div>
      )}
      {game && !list.length && <div className="stack"><p>Todavía no se sorteó {game.name}.</p>
        {waiting ? <p>Se sortea cuando todos respondan el cuestionario.</p> : canEdit && (enough(game) ? <button className="primary" onClick={() => draw(game)}>Sortear {game.name}</button> : <p>Hacen falta al menos {game.team_size * 2} jugadores.</p>)}</div>}
      {pick !== 'nuevo' && main && <PlayCard key={main.id} m={main} s={s} game={gameOf(main)} canEdit={canScore(main)} edit={edit} save={save} />}
      {(canEdit || linked) && undo && <div className="undo row"><span className="grow">{undo.text}</span><button onClick={() => save(undo.run, 'Deshecho')}>Deshacer</button></div>}
      {pick !== 'nuevo' && pending.length > 1 && <h2>{game || mine ? `Siguen (${pending.length - 1})` : 'También pueden jugar'}</h2>}
      {pick !== 'nuevo' && pending.filter(m => m !== main).map(m => (
        <button key={m.id} className={`next ${tint(s, gameOf(m))}`} onClick={() => { setOpenId(m.id); scrollTo({ top: 0, behavior: 'smooth' }) }}>
          {!game && <span className="name">{gameOf(m).name}</span>}<span className="grow">{versus(s, m)}</span>
        </button>
      ))}
      {pick === 'ahora' && resting.length > 0 && <p>{resting.length === 1 ? 'Descansa' : 'Descansan'}: {resting.map(p => p.name).join(', ')}.</p>}
      {mine && !list.length && <p>No tenés partidos sorteados.</p>}
      {played.length > 0 && <h2>Jugados</h2>}
      {played.map(m => <PlayedRow key={m.id} m={m} s={s} game={gameOf(m)} canEdit={canScore(m)} edit={edit} save={save} />)}
      {s.tournament.survey_done_at && <button className="link" onClick={() => go('grupos')}>Ver quién juega con quién y qué eligió cada uno</button>}
    </>
  )
}

function Side({ s, ids, size, mood }: { s: Snapshot; ids: string[]; size: number; mood?: Mood }) {
  return <><span className="faces">{ids.map(id => <Face key={id} index={indexOf(s, id)} size={ids.length > 1 ? size * 0.66 : size} mood={mood} />)}</span><span className="name">{side(s, ids)}</span></>
}

/** Carga de un partido: tocar al que ganó alcanza; el puntaje es opcional. */
function PlayCard({ m, s, game, canEdit, edit, save, onDone }: { m: Match; s: Snapshot; game: Game; canEdit: boolean; edit: boolean; save: Save; onDone?: () => void }) {
  const [pick, setPick] = useState<'a' | 'b' | 'draw' | null>(null)
  const [detail, setDetail] = useState(hasScore(m))
  const [a, setA] = useState(hasScore(m) ? String(m.score_a) : '')
  const [b, setB] = useState(hasScore(m) ? String(m.score_b) : '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const write = async (score_a: number, score_b: number) => {
    setBusy(true)
    const ok = await saveScore(s, m, score_a, score_b, save, edit)
    setBusy(false)
    if (ok) onDone?.()
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!detail) return pick && write(pick === 'a' ? 1 : 0, pick === 'b' ? 1 : 0)
    const valid = (v: string) => /^\d{1,5}$/.test(v)
    if (!valid(a) || !valid(b)) return setError('Completá los dos puntajes.')
    if (+a === +b && !game.allow_draw) return setError(`En ${game.name} no hay empate: tiene que haber un ganador.`)
    setError(''); write(+a, +b)
  }
  const player = (key: 'a' | 'b', ids: string[], value: string, set: (v: string) => void) => {
    const mood: Mood = pick && pick !== 'draw' && pick !== key ? 'sad' : 'happy'
    const body = <Side s={s} ids={ids} size={96} mood={mood} />
    if (!canEdit) return <div className="player">{body}</div>
    if (detail) return <label className="player">{body}<input className="score" inputMode="numeric" pattern="[0-9]*" aria-label={`Puntaje de ${side(s, ids)}`} value={value} onChange={e => set(e.target.value)} /></label>
    return <button type="button" className="player" aria-pressed={pick === key} onClick={() => setPick(key)}>{body}</button>
  }
  if (needsTeams(m)) return (
    <div className={`play ${tint(s, game)}`}>
      <h2>{game.name}</h2>
      {game.note && <p>{game.note}</p>}
      <p className="ask">{canEdit ? '¿Van a jugar? Sorteen los equipos' : 'Juegan estos cuatro'}</p>
      <div className="four">{[...m.side_a, ...m.side_b].sort((x, y) => nameOf(s, x).localeCompare(nameOf(s, y), 'es')).map(id => <span key={id} className="player"><Face index={indexOf(s, id)} size={64} /><span className="name">{nameOf(s, id)}</span></span>)}</div>
      {canEdit ? <button className="confirm" type="button" disabled={busy} onClick={async () => { setBusy(true); await save(() => rpc('draw_teams', { p_match: m.id }), '¡Equipos sorteados!'); setBusy(false) }}>Sortear equipos</button>
        : <p>Los equipos se sortean al momento de jugar.</p>}
    </div>
  )
  return (
    <form className={`play ${tint(s, game)}`} onSubmit={submit}>
      <h2>{game.name}</h2>
      {game.note && <p>{game.note}</p>}
      {canEdit && <p className="ask">{detail ? '¿Cómo salieron?' : '¿Quién ganó?'}</p>}
      <div className="versus">{player('a', m.side_a, a, setA)}{player('b', m.side_b, b, setB)}</div>
      {error && <p className="error" role="alert">{error}</p>}
      {canEdit && <>
        {!detail && game.allow_draw && <button type="button" aria-pressed={pick === 'draw'} onClick={() => setPick('draw')}>Empataron</button>}
        {(detail || pick) && <button className="confirm" disabled={busy}>{detail ? 'Guardar resultado' : pick === 'draw' ? 'Guardar empate' : `Guardar: ${side(s, pick === 'a' ? m.side_a : m.side_b)}`}</button>}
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
}, score_a === null ? 'Resultado borrado' : 'Resultado guardado',
  // Vuelve a como estaba antes de este cambio.
  () => !edit ? rpc('record_result', { p_match: m.id, p_a: m.score_a, p_b: m.score_b, p_fix: true }) : writeScore(m.id, { score_a: m.score_a, score_b: m.score_b, played_at: m.played_at }))

/** "Fede le ganó a Ana 3 a 1" */
function sentence(s: Snapshot, m: Match) {
  const [x, y] = m.score_a! >= m.score_b! ? [m.side_a, m.side_b] : [m.side_b, m.side_a]
  const hi = Math.max(m.score_a!, m.score_b!), lo = Math.min(m.score_a!, m.score_b!)
  const score = hasScore(m) ? ` ${hi} a ${lo}` : ''
  return hi === lo ? `${side(s, x)} y ${side(s, y)} empataron${score}` : `${side(s, x)} le ${x.length > 1 ? 'ganaron' : 'ganó'} a ${side(s, y)}${score}`
}

function PlayedRow({ m, s, game, canEdit, edit, save }: { m: Match; s: Snapshot; game: Game; canEdit: boolean; edit: boolean; save: Save }) {
  const [editing, setEditing] = useState(false)
  if (editing && canEdit) return (
    <div className="stack">
      <PlayCard m={m} s={s} game={game} canEdit edit={edit} save={save} onDone={() => setEditing(false)} />
      <div className="row"><button className="grow" onClick={() => setEditing(false)}>Cancelar</button>{edit && <Confirm onConfirm={() => saveScore(s, m, null, null, save, edit)}>Borrar resultado</Confirm>}</div>
    </div>
  )
  return <div className="line row"><span className="grow">{sentence(s, m)}</span>{canEdit && <button className="link" onClick={() => setEditing(true)}>Corregir</button>}</div>
}

function NewsView({ s, edit, save }: Props) {
  const [body, setBody] = useState('')
  const [busy, once] = useOnce()
  const game = (id: string) => s.games.find(g => g.id === id)?.name
  const items = [
    ...s.news.map(n => ({ id: n.id, at: n.created_at, text: n.body, own: true })),
    ...s.matches.filter(isPlayed).map(m => ({ id: m.id, at: m.played_at ?? '', text: `${game(m.game_id)}: ${sentence(s, m)}`, own: false })),
  ].sort((x, y) => Date.parse(y.at) - Date.parse(x.at))
  const publish = (e: FormEvent) => {
    e.preventDefault()
    if (body.trim()) once(async () => { if (await save(() => run(supabase.from('news').insert({ tournament_id: s.tournament.id, body: body.trim() })), 'Publicado')) setBody('') })
  }
  return (
    <>
      {edit && <form className="line row" onSubmit={publish}><input aria-label="Novedad" maxLength={200} value={body} onChange={e => setBody(e.target.value)} placeholder="Ej: arranca el FIFA" /><button className="primary" disabled={busy}>Publicar</button></form>}
      {!items.length && <p>Sin novedades todavía.</p>}
      {items.map(n => (
        <div className="line row" key={n.id}>
          <small className="mute">{new Date(n.at).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })}</small>
          <span className="grow">{n.text}</span>
          {edit && n.own && <Confirm onConfirm={() => save(() => run(supabase.from('news').delete().eq('id', n.id)), 'Borrado')}>Borrar</Confirm>}
        </div>
      ))}
    </>
  )
}

function Expenses({ s, edit, save }: Props) {
  const t = s.tournament
  const [part, setPart] = useState<'pagos' | 'gastos' | 'reparto'>('pagos')
  const [concept, setConcept] = useState('')
  const [amount, setAmount] = useState('')
  const [error, setError] = useState('')
  const [busy, once] = useOnce()
  const bill = splitExpenses(s.expenses, t.payers ?? s.players.length, Number(t.discount))
  const total = s.expenses.reduce((sum, x) => sum + Number(x.amount), 0)
  const result = outcome(s, !!t.closed_at, t.tiebreak_winner)
  const setT = (f: object) => save(() => run(supabase.from('tournaments').update(f).eq('id', t.id)))
  const add = (e: FormEvent) => {
    e.preventDefault()
    const value = parseAmount(amount)
    if (!concept.trim()) return setError('Poné qué se compró.')
    if (!value) return setError('Escribí el monto así: 15000 o 15.000.')
    setError('')
    once(async () => { if (await save(() => run(supabase.from('expenses').insert({ tournament_id: t.id, concept: concept.trim(), amount: value })), `Gasto agregado: ${money(value)}`)) { setConcept(''); setAmount('') } })
  }
  const parts = [['pagos', 'Quién paga qué'], ['gastos', 'Gastos'], ...(edit ? [['reparto', 'Reparto']] : [])] as ['pagos' | 'gastos' | 'reparto', string][]
  return (
    <>
      <div className="chips">{parts.map(([k, label]) => <button key={k} aria-pressed={part === k} onClick={() => setPart(k)}>{label}</button>)}</div>
      {part === 'pagos' && (bill ? <>
        <div className="pay winner">
          {result.kind === 'champion' ? <Face index={indexOf(s, result.player.id)} size={64} /> : null}
          <span className="grow">{result.kind === 'champion' ? result.player.name : 'El campeón'} paga</span><span className="pts">{money(bill.champion)}</span>
        </div>
        <div className="pay"><span className="grow">Los demás, cada uno</span><span className="pts">{money(bill.others)}</span></div>
        <p className="mute">{money(bill.total)} entre {bill.payers}. El campeón tiene {num(Number(t.discount))}% menos sobre su parte. Redondeado para arriba.</p>
      </> : <div className="stack"><p>Cuando haya gastos cargados, acá se ve cuánto paga cada uno.</p>{edit && <button className="primary" onClick={() => setPart('gastos')}>Cargar un gasto</button>}</div>)}
      {part === 'gastos' && <>
        {edit && <form className="stack form" onSubmit={add}>
          <label>¿Qué se compró?<input maxLength={60} value={concept} onChange={e => setConcept(e.target.value)} placeholder="Bebidas" /></label>
          <label>¿Cuánto salió?<input inputMode="decimal" autoComplete="off" value={amount} onChange={e => setAmount(e.target.value)} /></label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary" disabled={busy}>Agregar gasto</button>
        </form>}
        {!s.expenses.length && !edit && <p>Todavía no hay gastos cargados.</p>}
        {s.expenses.map(x => <div className="line row" key={x.id}><span className="grow">{x.concept}</span><b>{money(Number(x.amount))}</b>{edit && <Confirm onConfirm={() => save(() => run(supabase.from('expenses').delete().eq('id', x.id)), 'Borrado')}>Borrar</Confirm>}</div>)}
        {total > 0 && <div className="row total"><span className="grow">Total</span><b>{money(total)}</b></div>}
      </>}
      {part === 'reparto' && edit && <div className="stack">
        <label>Personas que pagan<input key={t.payers} type="number" min="2" inputMode="numeric" defaultValue={t.payers ?? ''} placeholder={`${s.players.length} (todos los jugadores)`} onBlur={e => { const v = e.target.value ? Math.max(2, +e.target.value) : null; if (v !== t.payers) setT({ payers: v }) }} /></label>
        <label>Descuento del campeón (%)<input key={'d' + t.discount} type="number" min="0" max="100" inputMode="numeric" defaultValue={t.discount} onBlur={e => { if (!e.target.value) return void (e.target.value = String(t.discount)); const v = Math.min(100, Math.max(0, +e.target.value)); if (v !== Number(t.discount)) setT({ discount: v }) }} /></label>
      </div>}
    </>
  )
}
