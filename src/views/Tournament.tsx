import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { replacePending, run, supabase, useTournament } from '../lib/db'
import { drawPending, isPlayed, nextUp, outcome, sameRank, splitExpenses, standings } from '../lib/rules'
import type { Game, Match, Player, Snapshot } from '../lib/types'

type Save = (action: () => Promise<unknown>, done?: string) => Promise<boolean>
type Props = { s: Snapshot; edit: boolean; save: Save }

const money = (n: number) => '$' + Math.round(n).toLocaleString('es-AR')
const num = (n: number) => n.toLocaleString('es-AR', { maximumFractionDigits: 1 })
const nameOf = (s: Snapshot, id: string) => s.players.find(p => p.id === id)?.name ?? '?'
const side = (s: Snapshot, ids: string[]) => ids.map(id => nameOf(s, id)).join(' + ')

const TABS = [['tabla', 'Tabla'], ['partidos', 'Partidos'], ['novedades', 'Novedades'], ['cuentas', 'Cuentas']] as const

export function TournamentPage({ slug }: { slug: string }) {
  const { data: s, status, isOwner, changed } = useTournament(slug)
  const [tab, setTab] = useState(() => location.hash.slice(1) || 'tabla')
  const [msg, setMsg] = useState('')
  useEffect(() => { if (s) document.title = s.tournament.name }, [s])
  useEffect(() => { if (msg) { const t = setTimeout(() => setMsg(''), 4000); return () => clearTimeout(t) } }, [msg])

  const save: Save = async (action, done = 'Guardado') => {
    try { await action(); await changed(); setMsg(done); return true }
    catch { setMsg('No se pudo guardar. Revisá la conexión y probá de nuevo.'); return false }
  }
  const go = (t: string) => { setTab(t); history.replaceState(null, '', '#' + t); scrollTo(0, 0) }

  if (!s) return (
    <div className="page narrow"><p className="card">
      {status === 'missing' ? 'No encontramos este torneo. Fijate que el link esté completo.'
        : status === 'offline' ? 'No se pudo cargar. Revisá la conexión: volvemos a probar solos.' : 'Cargando el torneo…'}
    </p></div>
  )
  const props = { s, edit: isOwner, save }
  const tabs = isOwner ? [...TABS, ['ajustes', 'Ajustes'] as const] : TABS
  const current = tabs.some(([k]) => k === tab) ? tab : 'tabla'
  return (
    <div className="page" data-tab={current}>
      <header>
        <h1>{s.tournament.name}</h1>
        <p className="mute">{s.games.filter(g => g.enabled).map(g => g.name).join(' · ')}</p>
        {status === 'offline' && <p className="mute">Sin conexión: puede estar desactualizado.</p>}
      </header>
      <nav aria-label="Secciones">
        {tabs.map(([k, label]) => <button key={k} aria-current={k === current ? 'page' : undefined} onClick={() => go(k)}>{label}</button>)}
      </nav>
      <main>
        <section className="table"><Table {...props} /></section>
        <section className="detail">
          {(current === 'partidos' || current === 'tabla') && <Matches {...props} />}
          {current === 'novedades' && <NewsView {...props} />}
          {current === 'cuentas' && <Expenses {...props} />}
          {current === 'ajustes' && <Settings {...props} />}
        </section>
      </main>
      {msg && <div className="toast" role="status">{msg}</div>}
    </div>
  )
}

/** Botón que pide un segundo toque para acciones que no se deshacen solas. */
function Confirm({ children, onConfirm, disabled }: { children: ReactNode; onConfirm: () => void; disabled?: boolean }) {
  const [armed, setArmed] = useState(false)
  useEffect(() => { if (armed) { const t = setTimeout(() => setArmed(false), 4000); return () => clearTimeout(t) } }, [armed])
  return <button type="button" disabled={disabled} className={armed ? 'danger' : ''} onClick={() => { if (armed) onConfirm(); setArmed(!armed) }}>{armed ? '¿Seguro? Tocá de nuevo' : children}</button>
}

function Table({ s, edit, save }: Props) {
  const t = s.tournament, closed = !!t.closed_at
  const rows = standings(s, closed), result = outcome(s, closed, t.tiebreak_winner)
  const [challenge, setChallenge] = useState(t.tiebreak_challenge ?? '')
  const started = rows.some(r => r.played)
  const share = async () => {
    const text = [`🏆 ${t.name}`, ...rows.map((r, i) => `${i + 1}. ${r.player.name}: ${closed ? num(r.rate * 100) + '%' : num(r.points) + ' pts'}`), location.origin + location.pathname].join('\n')
    if (navigator.share) navigator.share({ text }).catch(() => {})
    else await save(() => navigator.clipboard.writeText(text), 'Copiado')
  }
  const setTie = (fields: object, done?: string) => save(() => run(supabase.from('tournaments').update(fields).eq('id', t.id)), done)

  let pos = 0
  return (
    <>
      {result.kind === 'champion' && <div className="card gold"><h2>🏆 {result.player.name}</h2><p>Campeón. Paga {num(Number(t.discount))}% menos.</p></div>}
      {result.kind === 'tie' && (
        <div className="card gold stack">
          <h2>Empate en la punta</h2>
          <p>{result.players.map(p => p.name).join(', ')} definen con una prueba. La elige el resto.</p>
          {edit ? <>
            <label>Prueba o prenda<input maxLength={200} value={challenge} onChange={e => setChallenge(e.target.value)} onBlur={() => challenge !== (t.tiebreak_challenge ?? '') && setTie({ tiebreak_challenge: challenge || null })} placeholder="Ej: flexiones de brazos" /></label>
            <p>¿Quién ganó?</p>
            <div className="chips">{result.players.map(p => <Confirm key={p.id} onConfirm={() => setTie({ tiebreak_winner: p.id, tiebreak_challenge: challenge || null }, '¡Hay campeón!')}>{p.name}</Confirm>)}</div>
          </> : t.tiebreak_challenge && <p><b>Prueba:</b> {t.tiebreak_challenge}</p>}
        </div>
      )}
      <h2>Posiciones</h2>
      {!rows.length && <p className="card">Todavía no hay jugadores cargados.</p>}
      <ol className="rank">
        {rows.map((r, i) => {
          if (!i || !sameRank(rows[i - 1], r, closed)) pos = i + 1
          return (
            <li key={r.player.id} className={started && pos === 1 ? 'first' : ''}>
              <span className="pos">{pos}</span>
              <span className="grow"><b>{r.player.name}</b><small>{r.played}/{r.assigned} jugados · {r.won} G · {r.drawn} E · {r.lost} P{closed && !r.eligible ? ' · no llegó a la mitad' : ''}</small></span>
              <span className="pts">{closed ? num(r.rate * 100) + '%' : num(r.points)}</span>
            </li>
          )
        })}
      </ol>
      <details>
        <summary>Cómo se puntúa</summary>
        <p>Ganar 3, empatar 1, perder 0. En parejas suman los dos. Cada juego da hasta 6 puntos: si en uno te tocan más de 2 partidos, cada uno vale proporcionalmente menos.</p>
        <p>Si se cierra antes de jugar todo, gana el mejor rendimiento (puntos logrados sobre posibles) entre quienes jugaron al menos la mitad de sus partidos.</p>
        <p>Si hay empate en la punta, el resto elige una prueba. Quien se va queda afuera.</p>
      </details>
      {rows.length > 0 && <button onClick={share}>Compartir posiciones</button>}
    </>
  )
}

function Matches({ s, edit, save }: Props) {
  const games = s.games.filter(g => g.enabled)
  const [pick, setPick] = useState('ahora')
  const game = games.find(g => g.id === pick)
  const canEdit = edit && !s.tournament.closed_at
  const list = game ? s.matches.filter(m => m.game_id === game.id) : nextUp(s)
  const left = s.matches.filter(m => !isPlayed(m) && games.some(g => g.id === m.game_id)).length
  const draw = (g: Game) => save(async () => {
    const next = drawPending(g, s.players, s.matches.filter(m => m.game_id === g.id && isPlayed(m)))
    if (next) await run(replacePending(s.tournament.id, [g.id], next))
  }, 'Sorteado')
  const enough = (g: Game) => s.players.filter(p => p.active).length >= g.team_size * 2
  const card = (m: Match) => <MatchCard key={m.id} m={m} s={s} game={games.find(g => g.id === m.game_id)!} canEdit={canEdit} save={save} showGame={!game} />
  return (
    <>
      <h2>Partidos <span className="mute">{s.matches.length > 0 && `faltan ${left}`}</span></h2>
      <div className="chips">
        <button aria-pressed={!game} onClick={() => setPick('ahora')}>Para jugar ya</button>
        {games.map(g => <button key={g.id} aria-pressed={g.id === pick} onClick={() => setPick(g.id)}>{g.name}</button>)}
      </div>
      {game?.note && <p className="mute">{game.note}</p>}
      {!game && !list.length && <p className="card">{s.matches.length ? 'No quedan partidos por jugar.' : 'Todavía no se sortearon los partidos.'}</p>}
      {game && !list.length && <div className="card stack"><p>Todavía no se sorteó {game.name}.</p>
        {canEdit && (enough(game) ? <button className="primary" onClick={() => draw(game)}>Sortear {game.name}</button> : <p className="mute">Faltan jugadores: cargalos en Ajustes.</p>)}</div>}
      {game ? <>{list.filter(m => !isPlayed(m)).map(card)}{list.some(isPlayed) && <h3>Jugados</h3>}{list.filter(isPlayed).map(card)}</> : list.map(card)}
    </>
  )
}

function MatchCard({ m, s, game, canEdit, save, showGame }: { m: Match; s: Snapshot; game: Game; canEdit: boolean; save: Save; showGame: boolean }) {
  const [editing, setEditing] = useState(false)
  const [a, setA] = useState(m.score_a?.toString() ?? '')
  const [b, setB] = useState(m.score_b?.toString() ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const played = isPlayed(m), open = canEdit && (!played || editing)

  const write = async (score_a: number | null, score_b: number | null) => {
    setBusy(true)
    const ok = await save(() => run(
      supabase.from('matches').update({ score_a, score_b, played_at: score_a === null ? null : new Date().toISOString() }).eq('id', m.id),
      ...(s.tournament.tiebreak_winner ? [supabase.from('tournaments').update({ tiebreak_winner: null }).eq('id', s.tournament.id)] : []),
    ), score_a === null ? 'Resultado borrado' : 'Resultado guardado')
    setBusy(false)
    if (ok) setEditing(false)
    if (ok && score_a === null) { setA(''); setB('') }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const valid = (v: string) => /^\d{1,5}$/.test(v)
    if (!valid(a) || !valid(b)) return setError('Completá los dos resultados.')
    if (+a === +b && !game.allow_draw) return setError(`En ${game.name} no hay empate: tiene que haber un ganador.`)
    setError(''); write(+a, +b)
  }
  const line = (ids: string[], score: number | null, other: number | null, value: string, set: (v: string) => void) => (
    <div className={'row' + (played && score! > other! ? ' won' : '')}>
      <span className="grow">{side(s, ids)}</span>
      {open ? <input className="score" inputMode="numeric" pattern="[0-9]*" aria-label={`Resultado de ${side(s, ids)}`} value={value} onChange={e => set(e.target.value)} />
        : <span className="pts">{score ?? '–'}</span>}
    </div>
  )
  return (
    <form className="card match" onSubmit={submit}>
      {showGame && <small className="tag">{game.name}</small>}
      {line(m.side_a, m.score_a, m.score_b, a, setA)}
      {line(m.side_b, m.score_b, m.score_a, b, setB)}
      {error && <p className="error" role="alert">{error}</p>}
      {open && <div className="row"><button className="primary grow" disabled={busy}>Guardar</button>
        {played && <><Confirm onConfirm={() => write(null, null)}>Borrar</Confirm><button type="button" onClick={() => setEditing(false)}>Cancelar</button></>}</div>}
      {canEdit && played && !editing && <button type="button" className="link" onClick={() => { setA(String(m.score_a)); setB(String(m.score_b)); setEditing(true) }}>Corregir</button>}
    </form>
  )
}

function NewsView({ s, edit, save }: Props) {
  const [body, setBody] = useState('')
  const game = (id: string) => s.games.find(g => g.id === id)?.name
  const items = [
    ...s.news.map(n => ({ id: n.id, at: n.created_at, text: n.body, own: true })),
    ...s.matches.filter(isPlayed).map(m => ({ id: m.id, at: m.played_at ?? '', text: `${game(m.game_id)}: ${side(s, m.side_a)} ${m.score_a} – ${m.score_b} ${side(s, m.side_b)}`, own: false })),
  ].sort((x, y) => Date.parse(y.at) - Date.parse(x.at))
  const publish = async (e: FormEvent) => {
    e.preventDefault()
    if (body.trim() && await save(() => run(supabase.from('news').insert({ tournament_id: s.tournament.id, body: body.trim() })), 'Publicado')) setBody('')
  }
  return (
    <>
      <h2>Novedades</h2>
      {edit && <form className="card row" onSubmit={publish}><input aria-label="Novedad" maxLength={200} value={body} onChange={e => setBody(e.target.value)} placeholder="Ej: arranca el FIFA" /><button className="primary">Publicar</button></form>}
      {!items.length && <p className="card">Sin novedades todavía.</p>}
      {items.map(n => (
        <div className="card row" key={n.id}>
          <small className="mute">{new Date(n.at).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}</small>
          <span className="grow">{n.text}</span>
          {edit && n.own && <Confirm onConfirm={() => save(() => run(supabase.from('news').delete().eq('id', n.id)), 'Borrado')}>Borrar</Confirm>}
        </div>
      ))}
    </>
  )
}

function Expenses({ s, edit, save }: Props) {
  const t = s.tournament
  const [concept, setConcept] = useState('')
  const [amount, setAmount] = useState('')
  const bill = splitExpenses(s.expenses, t.payers ?? s.players.length, Number(t.discount))
  const result = outcome(s, !!t.closed_at, t.tiebreak_winner)
  const add = async (e: FormEvent) => {
    e.preventDefault()
    if (concept.trim() && +amount > 0 && await save(() => run(supabase.from('expenses').insert({ tournament_id: t.id, concept: concept.trim(), amount: +amount })))) { setConcept(''); setAmount('') }
  }
  return (
    <>
      <h2>Cuentas</h2>
      {bill ? <div className="card">
        <p className="mute">Total {money(bill.total)} entre {bill.payers}</p>
        <div className="row won"><span className="grow">🏆 {result.kind === 'champion' ? result.player.name : 'El campeón'}</span><span className="pts">{money(bill.champion)}</span></div>
        <div className="row"><span className="grow">Cada uno de los demás</span><span className="pts">{money(bill.others)}</span></div>
        <p className="mute">El campeón tiene {num(Number(t.discount))}% de descuento sobre su parte ({money(bill.share)}). Redondeado para arriba.</p>
      </div> : <p className="card">Cuando se carguen los gastos, acá se ve cuánto paga cada uno.</p>}
      {s.expenses.map(x => <div className="card row" key={x.id}><span className="grow">{x.concept}</span><b>{money(Number(x.amount))}</b>{edit && <Confirm onConfirm={() => save(() => run(supabase.from('expenses').delete().eq('id', x.id)), 'Borrado')}>Borrar</Confirm>}</div>)}
      {edit && <form className="card stack" onSubmit={add}>
        <label>Gasto<input maxLength={60} value={concept} onChange={e => setConcept(e.target.value)} placeholder="Ej: bebidas" /></label>
        <label>Monto<input type="number" min="1" inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value)} /></label>
        <button className="primary">Agregar gasto</button>
      </form>}
    </>
  )
}

function Settings({ s, save }: Props) {
  const t = s.tournament, closed = !!t.closed_at
  const [name, setName] = useState('')
  const [gameName, setGameName] = useState('')
  const drawn = (g: Game) => s.matches.some(m => m.game_id === g.id)
  const inMatch = (p: Player) => s.matches.some(m => [...m.side_a, ...m.side_b].includes(p.id))
  const active = s.players.filter(p => p.active).length
  const result = outcome(s, true, null)
  const undrawn = s.games.filter(g => g.enabled && !drawn(g))

  /** Vuelve a sortear lo pendiente de esos juegos con estos jugadores. Lo jugado queda. */
  const redraw = (games: Game[], players: Player[]) => {
    if (!games.length) return Promise.resolve()
    const next = games.flatMap(g => drawPending(g, players, s.matches.filter(m => m.game_id === g.id && isPlayed(m))) ?? [])
    return run(replacePending(t.id, games.map(g => g.id), next))
  }
  const started = s.games.filter(drawn)
  const addPlayer = async (e: FormEvent) => {
    e.preventDefault()
    const clean = name.trim()
    if (!clean) return
    if (s.players.some(p => p.name.toLowerCase() === clean.toLowerCase())) return void save(async () => {}, 'Ese nombre ya está')
    if (await save(async () => {
      const { data, error } = await supabase.from('players').insert({ tournament_id: t.id, name: clean }).select().single()
      if (error) throw error
      await redraw(started, [...s.players, data as Player])
    }, started.length ? 'Agregado: se sorteó de nuevo lo pendiente' : 'Agregado')) setName('')
  }
  const setActive = (p: Player, on: boolean) => save(async () => {
    await run(supabase.from('players').update({ active: on }).eq('id', p.id))
    await redraw(started, s.players.map(x => (x.id === p.id ? { ...x, active: on } : x)))
  }, on ? 'Volvió al torneo' : 'Quedó afuera')
  const setGame = (g: Game, f: Partial<Game>) => save(() => run(supabase.from('games').update(f).eq('id', g.id)))
  const setT = (f: object, done?: string) => save(() => run(supabase.from('tournaments').update(f).eq('id', t.id)), done)
  const link = location.origin + location.pathname

  return (
    <>
      <h2>Link para los chicos</h2>
      <div className="card row"><span className="grow wrap">{link}</span><button className="primary" onClick={() => save(() => navigator.clipboard.writeText(link), 'Link copiado')}>Copiar</button></div>

      <h2>Jugadores ({active})</h2>
      <form className="card row" onSubmit={addPlayer}><input aria-label="Nombre del jugador" maxLength={24} value={name} onChange={e => setName(e.target.value)} placeholder="Nombre" /><button className="primary" disabled={closed}>Agregar</button></form>
      {started.length > 0 && <p className="mute">Si alguien se suma o se va, lo jugado queda y se sortea de nuevo solo lo pendiente.</p>}
      {s.players.map(p => (
        <div className="card row" key={p.id}>
          <span className="grow">{p.name}{!p.active && <small className="mute"> · se fue</small>}</span>
          {!p.active ? <button disabled={closed} onClick={() => setActive(p, true)}>Volvió</button>
            : inMatch(p) ? <Confirm disabled={closed} onConfirm={() => setActive(p, false)}>Se va</Confirm>
            : <Confirm onConfirm={() => save(() => run(supabase.from('players').delete().eq('id', p.id)), 'Quitado')}>Quitar</Confirm>}
        </div>
      ))}

      <h2>Juegos</h2>
      {undrawn.length > 0 && active >= 2 && !closed && <button className="primary wide" onClick={() => save(() => redraw(undrawn, s.players), 'Sorteado')}>Sortear lo que falta ({undrawn.length})</button>}
      {s.games.map(g => (
        <div className="card stack" key={g.id}>
          <div className="row"><b className="grow">{g.name}</b><label className="check"><input type="checkbox" checked={g.enabled} disabled={closed} onChange={e => setGame(g, { enabled: e.target.checked })} />Se juega</label></div>
          {g.enabled && <div className="options">
            <label>Formato<select value={g.team_size} disabled={drawn(g)} onChange={e => setGame(g, { team_size: +e.target.value as 1 | 2 })}><option value={1}>Uno contra uno</option><option value={2}>Parejas</option></select></label>
            <label>Partidos por persona<select value={g.rounds} disabled={closed} onChange={e => setGame(g, { rounds: +e.target.value })}>{[1, 2, 3, 4, 5, 6].map(n => <option key={n} value={n}>{n} o más</option>)}</select></label>
            <label className="check"><input type="checkbox" checked={g.allow_draw} onChange={e => setGame(g, { allow_draw: e.target.checked })} />Puede haber empate</label>
            {drawn(g) && <Confirm disabled={closed} onConfirm={() => redraw1(g)}>Sortear de nuevo lo pendiente</Confirm>}
          </div>}
        </div>
      ))}
      <form className="card row" onSubmit={async e => { e.preventDefault(); if (gameName.trim() && await save(() => run(supabase.from('games').insert({ tournament_id: t.id, name: gameName.trim(), position: s.games.length })), 'Juego agregado')) setGameName('') }}>
        <input aria-label="Juego nuevo" maxLength={40} value={gameName} onChange={e => setGameName(e.target.value)} placeholder="Otro juego" /><button disabled={closed}>Agregar</button>
      </form>

      <h2>Cuentas</h2>
      <div className="card options">
        <label>Personas que pagan<input key={t.payers} type="number" min="2" inputMode="numeric" defaultValue={t.payers ?? ''} placeholder={String(s.players.length)} onBlur={e => { const v = e.target.value ? Math.max(2, +e.target.value) : null; if (v !== t.payers) setT({ payers: v }) }} /></label>
        <label>Descuento del campeón (%)<input key={'d' + t.discount} type="number" min="0" max="100" inputMode="numeric" defaultValue={t.discount} onBlur={e => { const v = Math.min(100, Math.max(0, +e.target.value)); if (v !== Number(t.discount)) setT({ discount: v }) }} /></label>
      </div>

      <h2>Cierre</h2>
      <div className="card stack">
        {closed ? <><p>El torneo está cerrado. Para corregir algo, abrilo de nuevo.</p><Confirm onConfirm={() => setT({ closed_at: null, tiebreak_winner: null }, 'Abierto de nuevo')}>Reabrir torneo</Confirm></>
          : <><p>Cerralo cuando quieras: lo que falta jugar no cuenta y gana el mejor rendimiento. Si se juega todo, se define solo.</p>
            {result.kind === 'open' && <p className="mute">{result.undrawn.length ? `Falta sortear: ${result.undrawn.map(g => g.name).join(', ')}. Si no se van a jugar, destildalos arriba.` : 'Todavía no hay resultados.'}</p>}
            <Confirm disabled={result.kind === 'open'} onConfirm={() => setT({ closed_at: new Date().toISOString() }, 'Torneo cerrado')}>Cerrar torneo ahora</Confirm></>}
      </div>
      <p><a href="/">Mis torneos</a></p>
    </>
  )

  function redraw1(g: Game) { return save(() => redraw([g], s.players), 'Sorteado') }
}
