import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { groupCode, invites, replacePending, rpc, run, supabase } from '../lib/db'
import { inDispute, isPlayed, leagueRounds, needsRedraw, outcome, surveyState, teamsOf, unplayed, WIN, notStarted } from '../lib/rules'
import type { Game, Idea, Player, Snapshot } from '../lib/types'
import { Face } from './Face'
import { GAME_ICONS, gameIcon, Icon, type GameIcon } from './Icon'
import { Votes } from './Votes'
import { notOpen } from './Waiting'
import { Confirm, indexOf, isDrawn, leagueOf, nameOf, names, Notice, planRounds, publicLink, redraw, ROUNDS, setActive, Share, startTournament, surveyPending, tint, useOnce, type Props, type Save } from './shared'

export const SECTIONS: Record<string, string> = { jugadores: 'Jugadores', juegos: 'Juegos', votar: 'Votos y propuestas', cuestionario: 'Cuestionario', invitar: 'Invitar', comienzo: 'Abrir y arrancar', cierre: 'Cerrar el torneo' }

/** Todo lo del organizador, una cosa por pantalla. */
export function Organize({ section, ...props }: Props & { section: string }) {
  const { s, go, save } = props, t = s.tournament
  if (section in SECTIONS) return (
    <>
      {section === 'jugadores' ? <Players {...props} /> : section === 'juegos' ? <Games {...props} /> : section === 'votar' ? <Votes {...props} /> : section === 'cuestionario' ? <SurveyAdmin {...props} /> : section === 'invitar' ? <Invite {...props} /> : section === 'comienzo' ? <Opening {...props} /> : <Closing {...props} />}
    </>
  )
  const active = s.players.filter(p => p.active).length
  const games = s.games.filter(g => g.enabled)
  const notes: Record<string, string> = {
    jugadores: active ? `${active} en juego` : 'Todavía no cargaste a nadie',
    juegos: games.length ? games.map(g => g.name).join(', ') : 'Agregá el primero',
    votar: notOpen(s) ? 'Qué quiere jugar cada uno' : 'Lo que votaron antes de abrir',
    cuestionario: { joining: `Se abre cuando sean ${t.survey_size}`, open: `Respondieron ${s.players.filter(p => p.active && s.answered.includes(p.id)).length} de ${active}`, done: 'Respondieron todos', off: 'No se usa' }[surveyState(s)],
    invitar: s.players.some(p => p.active && !p.linked) ? `Faltan entrar ${s.players.filter(p => p.active && !p.linked).length}` : 'Ya entraron todos',
    comienzo: notOpen(s) ? 'Los demás están en la sala de espera' : notStarted(s) ? 'La app está abierta. Falta sortear' : 'Ya empezó',
    cierre: t.closed_at ? 'Está cerrado' : 'Cuando quieras coronar al campeón',
  }
  return (
    <>
      <label>Nombre del torneo<input key={t.name} maxLength={60} defaultValue={t.name} onBlur={e => { const v = e.target.value.trim(); if (v && v !== t.name) save(() => run(supabase.from('tournaments').update({ name: v }).eq('id', t.id))) }} /></label>
      <div className="menu">
        {Object.entries(SECTIONS).map(([k, label]) => <button key={k} onClick={() => go(k)}><span className="name">{label}</span><span>{notes[k]}</span></button>)}
      </div>
      <p><a href="/">Ver mis otros torneos</a></p>
    </>
  )
}

function Players({ s, save, go }: Props) {
  const t = s.tournament, closed = !!t.closed_at
  const [name, setName] = useState('')
  const [busy, once] = useOnce()
  const started = s.games.filter(g => isDrawn(s, g))
  const inMatch = (p: Player) => s.matches.some(m => [...m.side_a, ...m.side_b].includes(p.id))
  const missing = needsRedraw(s)
  const add = (e: FormEvent) => {
    e.preventDefault()
    // Se pueden cargar varios juntos, separados por comas.
    const typed = name.split(/[,\n]/).map(n => n.trim().slice(0, 24)).filter(Boolean)
    if (!typed.length) return
    once(async () => {
      if (await save(async () => {
        // Se lee la lista actual: si un intento anterior guardó al jugador pero no llegó a sortear, acá se completa.
        const { data: saved, error } = await supabase.from('players').select('id, name, active').eq('tournament_id', t.id)
        if (error) throw error
        let players = saved as Player[]
        const taken = new Set(players.map(p => p.name.toLowerCase()))
        const names = typed.filter(n => !taken.has(n.toLowerCase()) && taken.add(n.toLowerCase()))
        if (names.length) {
          const { data, error } = await supabase.from('players').insert(names.map(n => ({ tournament_id: t.id, name: n }))).select()
          if (error) throw error
          players = [...players, ...(data as Player[])]
        }
        const pending = names.length ? started : needsRedraw({ ...s, players })
        if (!names.length && !pending.length) throw new Notice('Ese nombre ya está')
        await redraw(s, pending, players)
      }, started.length ? 'Agregado: se sorteó de nuevo lo pendiente' : 'Agregado')) setName('')
    })
  }
  const mark = (p: Player, on: boolean) => save(() => setActive(s, p, on), on ? 'Volvió al torneo' : 'Quedó afuera')
  return (
    <>
      {closed ? <p>El torneo está cerrado. Reabrilo para cambiar jugadores.</p> : (
        <form className="stack form" onSubmit={add}>
          <label>Nombres, separados por comas<input maxLength={400} value={name} onChange={e => setName(e.target.value)} placeholder="Fede, Ana, Dani" /></label>
          <button className="primary" disabled={busy}>Agregar</button>
        </form>
      )}
      {started.length > 0 && !closed && <p className="mute">Si alguien se suma o se va, lo jugado queda y se sortea de nuevo solo lo pendiente.</p>}
      {missing.length > 0 && !closed && <div className="stack"><p>Los partidos no están al día con los jugadores en {missing.map(g => g.name).join(', ')}.</p><button className="primary" disabled={busy} onClick={() => once(() => save(() => redraw(s, missing, s.players), 'Sorteado'))}>Sortear lo pendiente</button></div>}
      {s.players.map(p => (
        <div className="line row item" key={p.id}>
          <Face index={indexOf(s, p.id)} mood={p.active ? 'happy' : 'sad'} />
          <span className="grow">{p.name}{!p.active && <small className="mute"> · se fue</small>}{p.linked && <small className="mute under">Con cuenta</small>}</span>
          {p.linked && !closed && <Confirm onConfirm={() => save(() => run(supabase.from('players').update({ user_id: null }).eq('id', p.id)), 'Listo: mandale su invitación nueva')}>Desvincular</Confirm>}
          {closed ? null : !p.active ? <button onClick={() => mark(p, true)}>Volvió</button>
            : inMatch(p) || s.expenses.some(x => x.paid_by === p.id || p.id in x.shares) ? <Confirm onConfirm={() => mark(p, false)}>Se va</Confirm>
            : <Confirm onConfirm={() => save(() => run(supabase.from('players').delete().eq('id', p.id)), 'Quitado')}>Quitar</Confirm>}
        </div>
      ))}
      {s.players.length >= 2 && !s.matches.length && <button className="primary wide after" onClick={() => go('juegos')}>Seguir con los juegos</button>}
    </>
  )
}

const IDEAS = ['Penales', 'Jueguitos', 'Fútbol tenis', 'Truco', 'Pulseada', 'Tejo']

const IconPicker = ({ value, onPick }: { value: GameIcon; onPick: (icon: GameIcon) => void }) => (
  <div className="icons" role="group" aria-label="Dibujo del juego">
    {(Object.keys(GAME_ICONS) as GameIcon[]).map(k => <button key={k} type="button" aria-label={GAME_ICONS[k]} aria-pressed={value === k} onClick={() => onPick(k)}><Icon name={k} size={28} /></button>)}
  </div>
)

const RoundsPicker = ({ value, onPick, disabled }: { value: number; onPick: (n: number) => void; disabled?: boolean }) => (
  <div className="stack"><b>Partidos por persona</b>
    <div className="rounds" role="group" aria-label="Partidos por persona">{ROUNDS.map(n => <button key={n} type="button" disabled={disabled} aria-pressed={value === n} onClick={() => onPick(n)}>{n}</button>)}</div>
  </div>
)

const League = ({ rounds }: { rounds: number }) => <p><b>Todas contra todas:</b> cada pareja juega una vez con cada una de las otras. Son {matches(rounds)} por persona, con la misma pareja toda la noche.</p>

const matches = (n: number) => n === 1 ? '1 partido' : `${n} partidos`

/** Cuántos partidos juega cada uno, igual para todos. Con el juego ya sorteado, primero cuenta qué cambia. */
function Rounds({ s, g, save }: { s: Snapshot; g: Game; save: Save }) {
  const [want, setWant] = useState(g.rounds)
  const [busy, once] = useOnce()
  const drawn = isDrawn(s, g)
  const plan = useMemo(() => want === g.rounds ? null : planRounds(s, g, want), [s, g, want])
  const ahead = plan?.extra.filter(x => x.ahead) ?? [], odd = plan?.extra.filter(x => !x.ahead) ?? []
  const pick = (n: number) => {
    setWant(n)
    if (!drawn && n !== g.rounds) once(async () => { if (!await save(planRounds(s, g, n).save, 'Guardado')) setWant(g.rounds) })
  }
  const change = () => once(() => save(plan!.save, `${g.name}: ${matches(want)} por persona`))
  return (
    <>
      <RoundsPicker value={want} onPick={pick} disabled={busy} />
      {drawn && plan && <div className="stack warn">
        <p><b>{matches(want)} para cada uno.</b> {plan.remove.length && plan.add.length ? 'Se sortea de nuevo lo que no empezó.'
          : plan.add.length ? `Se ${plan.add.length === 1 ? 'suma' : 'suman'} ${matches(plan.add.length)}.`
          : plan.remove.length ? `Se ${plan.remove.length === 1 ? 'saca' : 'sacan'} ${matches(plan.remove.length)} sin jugar.` : 'No cambia ningún partido.'} Lo jugado queda. Cada partido ganado suma {WIN}: en este juego se llega hasta {WIN * want}.</p>
        {odd.length > 0 && <p>No da justo: {names(odd.map(x => `${x.p.name} juega ${x.n}`))}. Cada partido {odd.length === 1 ? 'suyo' : 'de ellos'} vale menos, así nadie saca ventaja.</p>}
        {ahead.length > 0 && <p>{names(ahead.map(x => x.p.name))} ya {ahead.length === 1 ? 'jugó' : 'jugaron'} más que eso: cuentan todos y entre todos dan los mismos puntos.</p>}
        {plan.remove.length > 0 && g.team_size === 1 && <p>Si están jugando uno ahora, carguen antes el resultado.</p>}
        <button className="primary" disabled={busy} onClick={change}>Cambiar para todos</button>
        <button className="link" disabled={busy} onClick={() => setWant(g.rounds)}>Cancelar</button>
      </div>}
    </>
  )
}

/** Alta de un juego en el momento: se crea y se sortea de una. */
export function NewGame({ s, save, onDone, from }: { s: Snapshot; save: Save; onDone?: (id: string) => void; /** La propuesta que se está sumando. */ from?: Idea }) {
  const [name, setName] = useState(from?.name ?? '')
  const [size, setSize] = useState<1 | 2>(() => s.games.some(g => g.enabled && leagueOf(s, g)) ? 2 : 1)
  const [rounds, setRounds] = useState(1)
  const [draws, setDraws] = useState(false)
  // Mientras no toque ninguno, el dibujo sigue al nombre.
  const [icon, setIcon] = useState<GameIcon | null>(null)
  const [busy, once] = useOnce()
  const active = s.players.filter(p => p.active).length, enough = active >= size * 2 && !surveyPending(s) && (!notStarted(s) || s.matches.length > 0)
  const league = size === 2 ? leagueRounds(active) : null
  const used = new Set(s.games.map(g => g.name.toLowerCase()))
  const add = (e: FormEvent) => {
    e.preventDefault()
    const clean = name.trim()
    if (!clean) return
    if (used.has(clean.toLowerCase())) return void save(async () => {}, 'Ese juego ya está')
    let id = ''
    once(async () => { if (await save(async () => {
      const { data, error } = await supabase.from('games').insert({ tournament_id: s.tournament.id, name: clean, team_size: size, rounds: league ?? rounds, allow_draw: draws, icon, position: Math.max(-1, ...s.games.map(g => g.position)) + 1 }).select().single()
      if (error) throw error
      id = data.id
      if (from) await rpc('decide_idea', { p_idea: from.id, p_declined: false, p_game: id })
      if (enough) await redraw(s, [data as Game], s.players)
    }, enough ? '¡Juego listo y sorteado!' : 'Juego agregado')) { setName(''); setIcon(null); onDone?.(id) } })
  }
  return (
    <form className="stack form" onSubmit={add}>
      <label>¿A qué juegan?<input maxLength={40} value={name} onChange={e => setName(e.target.value)} placeholder="Inventen uno" /></label>
      {!from && <div className="chips wraps start">{IDEAS.filter(x => !used.has(x.toLowerCase())).map(x => <button key={x} type="button" aria-pressed={name === x} onClick={() => setName(x)}>{x}</button>)}</div>}
      <div className="stack"><b>Elegí el dibujo</b><IconPicker value={gameIcon({ name, icon })} onPick={setIcon} /></div>
      <div className="pair" role="group" aria-label="Formato">
        <button type="button" aria-pressed={size === 1} onClick={() => setSize(1)}>Uno contra uno</button>
        <button type="button" aria-pressed={size === 2} onClick={() => setSize(2)}>Parejas</button>
      </div>
      {league ? <League rounds={league} /> : <RoundsPicker value={rounds} onPick={setRounds} />}
      <label className="check"><input type="checkbox" checked={draws} onChange={e => setDraws(e.target.checked)} />Puede terminar empatado</label>
      <button className="primary" disabled={busy}>{enough ? 'Crear y sortear' : 'Crear juego'}</button>
    </form>
  )
}

function Games({ s, save, go }: Props) {
  const closed = !!s.tournament.closed_at
  const [adding, setAdding] = useState(false)
  const active = s.players.filter(p => p.active).length
  const set = (g: Game, f: Partial<Game>, done?: string) => save(() => run(supabase.from('games').update(f).eq('id', g.id)), done)
  const undrawn = s.games.filter(g => g.enabled && !isDrawn(s, g))
  const remove = (g: Game) => s.matches.some(m => m.game_id === g.id && isPlayed(m))
    ? set(g, { enabled: false }, 'Ya no cuenta') : save(() => run(supabase.from('games').delete().eq('id', g.id)), 'Juego quitado')
  return (
    <>
      {closed ? <p>El torneo está cerrado. Reabrilo para cambiar los juegos.</p>
        : adding ? <><NewGame s={s} save={save} onDone={() => setAdding(false)} /><button className="link" onClick={() => setAdding(false)}>Cancelar</button></>
        : <button className="primary wide" onClick={() => setAdding(true)}>+ Agregar un juego</button>}
      {!closed && !adding && surveyPending(s) && <p>Los partidos se sortean cuando todos respondan el <button className="link" onClick={() => go('cuestionario')}>cuestionario</button>.</p>}
      {!closed && !adding && active >= 2 && undrawn.length > 0 && !surveyPending(s) && !(notStarted(s) && !notOpen(s) && !s.matches.length) && <button className="wide" onClick={() => save(() => redraw(s, undrawn, s.players), 'Sorteado')}>Sortear los que faltan ({undrawn.length})</button>}
      {!closed && !adding && !undrawn.length && s.matches.length > 0 && !s.matches.some(isPlayed) && <button className="wide" onClick={() => go('invitar')}>Todo sorteado: invitar a los demás</button>}
      {s.games.map(g => {
        const all = s.matches.filter(m => m.game_id === g.id), done = all.filter(isPlayed).length
        return (
          <details key={g.id} className={`game ${tint(s, g)}`}>
            <summary><Icon name={gameIcon(g)} size={30} /><span className="name grow">{g.name}</span><small>{!g.enabled ? 'No cuenta' : all.length ? `${done} de ${all.length}` : 'Sin sortear'}</small></summary>
            {closed ? null : !g.enabled ? <button onClick={() => set(g, { enabled: true })}>Volver a sumarlo</button> : <div className="stack">
              {!all.length && <label>Formato<select value={g.team_size} onChange={e => { const team_size = +e.target.value as 1 | 2; set(g, { team_size, rounds: (team_size === 2 && leagueRounds(active)) || 1 }) }}><option value={1}>Uno contra uno</option><option value={2}>Parejas</option></select></label>}
              {leagueOf(s, g) ? <League rounds={leagueOf(s, g)!} /> : <Rounds key={g.rounds} s={s} g={g} save={save} />}
              <div className="stack"><b>Dibujo</b><IconPicker value={gameIcon(g)} onPick={icon => set(g, { icon }, 'Dibujo cambiado')} /></div>
              <label className="check"><input type="checkbox" checked={g.allow_draw} onChange={e => set(g, { allow_draw: e.target.checked })} />Puede terminar empatado</label>
              {all.length > done && <Confirm onConfirm={() => save(() => redraw(s, [g], s.players), 'Sorteado')}>Sortear de nuevo lo pendiente</Confirm>}
              <Confirm onConfirm={() => remove(g)}>Quitar este juego</Confirm>
            </div>}
          </details>
        )
      })}
    </>
  )
}

function SurveyAdmin({ s, save, go }: Props) {
  const t = s.tournament, state = surveyState(s), active = s.players.filter(p => p.active)
  const set = (f: object, done: string) => save(() => run(supabase.from('tournaments').update(f).eq('id', t.id)), done)
  const played = s.matches.some(isPlayed)
  // Al reabrir se borran los partidos sorteados, que salieron de las respuestas anteriores.
  const reopen = () => save(async () => {
    // Primero se reabre: con el cuestionario terminado y sin partidos, los teléfonos volverían a sortear solos.
    await run(supabase.from('tournaments').update({ survey_done_at: null }).eq('id', t.id))
    if (s.matches.length) await run(replacePending(t.id, s.games.map(g => g.id), []))
  }, 'Cuestionario abierto')
  return (
    <div className="stack">
      <p>Cada uno elige con quién quiere jugar cada juego. Los partidos se sortean cuando arranques el torneo. {s.games.some(g => g.enabled && leagueOf(s, g)) ? 'Las parejas no salen de acá: las armás vos o se sortean al arrancar, y son las mismas toda la noche.' : 'En parejas, los equipos se sortean al momento de jugar cada partido.'}</p>
      {(state === 'joining' || state === 'open') && <>
        <label>¿Cuántos van a jugar?<input key={t.survey_size} type="number" min="2" max="30" inputMode="numeric" defaultValue={t.survey_size} onBlur={e => { const v = Math.min(30, Math.max(2, Math.round(+e.target.value || t.survey_size))); e.target.value = String(v); if (v !== t.survey_size) set({ survey_size: v }, 'Guardado') }} /></label>
        {state === 'joining' && <p>Hay {active.length} de {t.survey_size}. Si cargás los nombres que faltan en <button className="link" onClick={() => go('jugadores')}>Jugadores</button>, se abre ya mismo.</p>}
        {active.map(p => <div className="line row" key={p.id}><Face index={indexOf(s, p.id)} size={36} /><span className="grow">{p.name}</span><small>{s.answered.includes(p.id) ? 'Respondió' : p.linked ? 'Falta que responda' : 'Falta que entre'}</small></div>)}
        {s.answered.length > 0 && <Confirm onConfirm={() => set({ survey_done_at: new Date().toISOString() }, '¡Listo!')}>{notStarted(s) ? 'Cerrarlo con las respuestas que hay' : 'Sortear con las respuestas que hay'}</Confirm>}
      </>}
      {state === 'done' && <button className="primary" onClick={() => go('grupos')}>Ver quién juega con quién</button>}
      {(state === 'done' || state === 'off') && !t.closed_at && (played ? <p>Ya hay resultados cargados, así que no se puede volver a abrir.</p>
        : s.games.some(g => g.enabled) ? <Confirm onConfirm={reopen}>{s.matches.length ? 'Borrar el sorteo y abrir el cuestionario' : 'Volver a abrir el cuestionario'}</Confirm> : <p>Primero agregá un juego.</p>)}
    </div>
  )
}

/** Un link para todos: quien lo abre elige su nombre entre los que faltan. Se puede cambiar o apagar. */
function GroupLink({ s, save }: Props) {
  const [code, setCode] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [turn, setTurn] = useState(0)
  const t = s.tournament
  useEffect(() => {
    let current = true, retry: ReturnType<typeof setTimeout> | undefined
    const load = () => groupCode(t.id).then(x => { if (current) { setCode(x); setFailed(false) } }, () => { if (current) { setFailed(true); retry = setTimeout(load, 5000) } })
    load()
    return () => { current = false; clearTimeout(retry) }
  }, [t.id, turn])
  // El código lo pone la base: cambiarlo es borrar el anterior y crear otro. Aunque falle a la mitad, se vuelve a leer cómo quedó.
  const off = () => supabase.from('group_invites').delete().eq('tournament_id', t.id), on = () => supabase.from('group_invites').insert({ tournament_id: t.id })
  const change = async (action: () => Promise<void>, done: string) => { await save(action, done); setTurn(n => n + 1) }
  const send = () => {
    const text = `¡Sumate a ${t.name}! Abrí este link en tu celular, instalá la app, creá tu cuenta con tu mail y elegí tu nombre:`, url = `${publicLink()}#i=${code}`
    if (navigator.share) navigator.share({ text, url }).catch(() => {})
    else save(() => navigator.clipboard.writeText(`${text} ${url}`), 'Link del grupo copiado')
  }
  if (code === null) return failed ? <p className="error" role="status">No se pudo cargar el link del grupo. Volvemos a probar solos.</p> : null
  if (!code) return <><p>El link del grupo está apagado.</p><button className="primary" onClick={() => change(() => run(on()), 'Link nuevo listo')}>Crear un link para el grupo</button></>
  return (
    <>
      <div className="line row"><span className="grow"><b>Link para el grupo</b><small className="mute under">El mismo para todos</small></span><Share primary label="Compartir el link del grupo" onClick={send} /></div>
      <p>Cada uno instala la app, crea su cuenta y elige su nombre entre los que faltan. Mandalo solo donde estén los que juegan: quien lo tenga puede ocupar un lugar. Cuando entraron todos, deja de servir.</p>
      <details className="paste"><summary>Cambiar o apagar el link</summary><div className="stack">
        <p>El link que ya mandaste deja de servir. Quienes ya entraron siguen adentro.</p>
        <Confirm onConfirm={() => change(() => run(off(), on()), 'Link nuevo listo: mandalo de nuevo')}>Cambiar el link</Confirm>
        <Confirm onConfirm={() => change(() => run(off()), 'Link apagado')}>Apagar el link</Confirm>
      </div></details>
    </>
  )
}

/** El link del grupo y, además, una invitación por persona: sirve una sola vez y entra como ese jugador. */
function Invite(props: Props) {
  const { s, save, go } = props
  const [codes, setCodes] = useState<Record<string, string>>({})
  const [failed, setFailed] = useState(false)
  const active = s.players.filter(p => p.active)
  // Al desvincular a alguien su código cambia: se vuelven a leer.
  const pending = active.filter(p => !p.linked).map(p => p.id).join()
  useEffect(() => {
    let current = true, retry: ReturnType<typeof setTimeout> | undefined
    const load = () => invites().then(x => { if (current) { setCodes(x); setFailed(false) } }, () => { if (current) { setFailed(true); retry = setTimeout(load, 5000) } })
    load()
    return () => { current = false; clearTimeout(retry) }
  }, [pending])
  const send = (p: Player) => {
    const text = `${p.name}, esta es tu invitación para ${s.tournament.name}. Es solo tuya y sirve una sola vez. Abrila en tu celular e instalá la app:`, url = `${publicLink()}#i=${codes[p.id]}`
    if (navigator.share) navigator.share({ text, url }).catch(() => {})
    else save(() => navigator.clipboard.writeText(`${text} ${url}`), `Invitación de ${p.name} copiada`)
  }
  return (
    <div className="stack">
      {pending && !s.tournament.closed_at && <GroupLink {...props} />}
      {pending && <h2>O una para cada uno</h2>}
      {pending && <p className="with-icon">Con <Icon name="compartir" size={20} /> le mandás a cada uno la suya: ya dice quién es y sirve una sola vez.</p>}
      {failed && <p className="error" role="status">No se pudieron cargar las invitaciones. Volvemos a probar solos.</p>}
      {active.map(p => (
        <div className="line row" key={p.id}>
          <Face index={indexOf(s, p.id)} size={40} /><span className="grow">{p.name}</span>
          {p.linked ? <small>Ya entró</small> : <Share primary label={`Compartir la invitación de ${p.name}`} disabled={!codes[p.id]} onClick={() => send(p)} />}
        </div>
      ))}
      {!active.length && <button className="primary" onClick={() => go('jugadores')}>Anotar a los jugadores</button>}
      <p className="small">Si alguien pierde su contraseña o entró otra persona, tocá Desvincular en <button className="link" onClick={() => go('jugadores')}>Jugadores</button> y mandale su invitación.</p>
    </div>
  )
}

/** Las dos órdenes, en dos momentos: abrir la app para todos y, cuando se empieza a jugar, sortear y arrancar. */
function Opening({ s, save, go }: Props) {
  const t = s.tournament, active = s.players.filter(p => p.active), played = s.matches.some(isPlayed), waiting = notOpen(s)
  const set = (f: object, done: string) => save(() => run(supabase.from('tournaments').update(f).eq('id', t.id)), done)
  const back = <Confirm onConfirm={() => set({ opened_at: null, started_at: null }, 'Todos volvieron a la sala de espera')}>Volver a la sala de espera</Confirm>
  const open = async () => { if (await set({ opened_at: new Date().toISOString() }, '¡La app está abierta!')) go('hoy') }
  // Termina el cuestionario con las respuestas que haya y sortea con quienes están.
  const start = async () => {
    if (await save(() => startTournament(s, league ? pairs : null), '¡Arrancó el torneo!')) go('hoy')
  }
  const [busy, once] = useOnce(), league = s.games.filter(g => g.enabled).map(g => leagueOf(s, g)).find(Boolean) || teamsOf(s).length > 0
  // Las parejas que armó a mano. Nulo mientras no toque nada: se ven las que ya estén guardadas.
  const [mine, setMine] = useState<string[][] | null>(null), [one, setOne] = useState('')
  const pairs = mine?.filter(t => t.every(id => active.some(p => p.id === id))) ?? null, shown = pairs ?? teamsOf(s).map(t => t.map(p => p.id))
  const loose = active.filter(p => !shown.some(t => t.includes(p.id))), half = shown.length > 0 && loose.length > 0
  const pick = (id: string) => { if (!one || one === id) return setOne(one ? '' : id); setMine([...shown, [one, id]]); setOne('') }
  // Vuelve todo a antes del sorteo. Lo que cada uno contestó queda.
  const clear = () => save(() => run(
    supabase.from('tournaments').update({ survey_done_at: null, tiebreak_winner: null }).eq('id', t.id),
    supabase.from('matches').delete().eq('tournament_id', t.id)), 'Partidos de prueba borrados')
  if (!notStarted(s)) return (
    <div className="stack">
      <p>El torneo ya empezó y todos pueden usar la app.</p>
      {!t.closed_at && (played ? <p>Ya hay resultados cargados, así que no se puede volver a la sala de espera.</p> : back)}
    </div>
  )
  const slow = active.filter(p => !s.answered.includes(p.id)), gone = s.players.filter(p => !p.active)
  return (
    <div className="stack">
      {waiting ? <>
        <p><b>Primero abrís la app.</b> Entran todos y les llega un aviso a quienes los activaron. Todavía no hay partidos ni se cargan resultados.</p>
        <p>Al abrirla termina la votación de juegos. Podés seguir sumando juegos y sacar a quien no venga.</p>
        <Confirm primary disabled={!!t.closed_at || played || active.length < 2} onConfirm={open}>Abrir la app</Confirm>
        <button onClick={() => go('espera')}>Ver la sala de espera</button>
      </> : <>
        <p><b>La app está abierta para todos.</b> Nadie puede cargar resultados hasta que arranques.</p>
        <p>{shown.length && league ? half ? `Falta armar ${loose.length / 2 > 1 ? `${loose.length / 2} parejas` : 'una pareja'}.` : 'Al arrancar, en cada juego de a dos juegan todas contra todas estas parejas' : s.matches.length ? 'Al arrancar se ven los partidos ya sorteados' : `Al arrancar se sortean ${league ? `${active.length / 2} parejas para toda la noche, y en cada juego de a dos juegan todas contra todas` : `los partidos entre los ${active.length}`}${slow.length ? `. Falta que respondan ${names(slow.map(p => p.name))}: si no llegan, igual juegan` : ''}`}{half ? '' : '.'} Les llega otro aviso.</p>
        {league && <Pairs s={s} pairs={shown} loose={loose} one={one} pick={pick} undo={t => { setMine(shown.filter(x => x !== t)); setOne('') }} />}
        <Confirm primary disabled={!!t.closed_at || played || busy || half || active.length < 2} onConfirm={() => once(start)}>{busy ? 'Guardando…' : shown.length && league ? 'Arrancar con estas parejas' : 'Sortear y arrancar'}</Confirm>
      </>}
      {played && <p className="error">Primero borrá los partidos de prueba: si no, esos resultados cuentan.</p>}
      {s.matches.length > 0 && (played || !teamsOf(s).length) && <div className="stack warn">
        <p><b>Hay {s.matches.length} partidos ya sorteados{played && ', con resultados'}.</b> Mientras estén, nadie puede contestar el cuestionario. Los demás no los ven.</p>
        <Confirm onConfirm={clear}>Borrar los partidos de prueba</Confirm>
      </div>}
      <h2>¿Quiénes juegan?</h2>
      {active.map(p => <div className="line row item" key={p.id}><Face index={indexOf(s, p.id)} size={36} /><span className="grow">{p.name}<small className="mute under">{!p.linked ? 'Falta que entre' : slow.includes(p) ? 'Falta que responda' : 'Listo'}</small></span>
        {active.length > 2 && <Confirm onConfirm={() => save(() => setActive(s, p, false), `${p.name} no juega`)}>No viene</Confirm>}</div>)}
      {gone.map(p => <div className="line row item" key={p.id}><Face index={indexOf(s, p.id)} size={36} mood="sad" /><span className="grow">{p.name}<small className="mute under">No viene</small></span><button onClick={() => save(() => setActive(s, p, true), `${p.name} juega`)}>Al final viene</button></div>)}
      {active.some(p => !p.linked) && <button onClick={() => go('invitar')}>Mandar las invitaciones</button>}
      {!waiting && !t.closed_at && back}
    </div>
  )
}

/** Armar las parejas a mano: se tocan dos y quedan juntos. */
function Pairs({ s, pairs, loose, one, pick, undo }: { s: Snapshot; pairs: string[][]; loose: Player[]; one: string; pick: (id: string) => void; undo: (t: string[]) => void }) {
  return <>
    <h2>Las parejas</h2>
    {pairs.map(t => <div className="line row item" key={t.join()}><span className="faces">{t.map(id => <Face key={id} index={indexOf(s, id)} size={36} />)}</span><span className="grow">{names(t.map(id => nameOf(s, id)))}</span><button onClick={() => undo(t)}>Separar</button></div>)}
    {loose.length > 0 && <>
      <p>{one ? `Ahora tocá a la pareja de ${nameOf(s, one)}.` : pairs.length ? 'Tocá a los dos de la pareja que sigue.' : '¿Ya las sortearon ustedes? Tocá de a dos para armarlas. Si no, salen al azar.'}</p>
      <div className="who">{loose.map(p => <button key={p.id} type="button" aria-pressed={one === p.id} onClick={() => pick(p.id)}><Face index={indexOf(s, p.id)} size={56} />{p.name}</button>)}</div>
    </>}
  </>
}

function Closing({ s, save, go }: Props) {
  const t = s.tournament, now = outcome(s, false, null), result = outcome(s, true, null)
  const set = (f: object, done: string) => save(() => run(supabase.from('tournaments').update(f).eq('id', t.id)), done)
  if (t.closed_at) return <div className="stack"><p>El torneo está cerrado. Para corregir algo o sumar otro juego, abrilo de nuevo.</p><Confirm onConfirm={() => set({ closed_at: null, tiebreak_winner: null }, 'Abierto de nuevo')}>Reabrir el torneo</Confirm></div>
  const undrawn = result.kind === 'open' ? result.undrawn : [], disputes = s.matches.filter(inDispute).length
  return (
    <div className="stack">
      {undrawn.length ? <><p>Falta sortear: {undrawn.map(g => g.name).join(', ')}. Si no se van a jugar, quitalos.</p><button onClick={() => go('juegos')}>Ir a los juegos</button></>
        : result.kind === 'open' ? <p>Todavía no hay resultados cargados.</p>
        : now.kind === 'open' && now.pending ? <p>Quedan {now.pending} partidos sin jugar{disputes > 0 && ` o sin definir (${disputes} en discusión)`}. Si cerrás ahora no cuentan, y gana quien tenga el mejor rendimiento.</p>
        : <p>¡Se jugó todo! Al cerrar se corona al campeón.</p>}
      {!undrawn.length && result.kind !== 'open' && unplayed(s).map(({ game, players }) => <p key={game.id}><b>{game.name}:</b> {players.length === 1 ? 'todavía no jugó' : 'todavía no jugaron'} {names(players.map(p => p.name))}.</p>)}
      <Confirm disabled={result.kind === 'open'} onConfirm={async () => { if (await set({ closed_at: new Date().toISOString() }, 'Torneo cerrado')) go('tabla') }}>Cerrar y coronar</Confirm>
    </div>
  )
}
