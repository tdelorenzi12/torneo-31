import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Notice, replacePending, rpc, run, supabase } from '../lib/db'
import { changeRounds, drawGames, hasFixedTeams, inDispute, isLeague, isPlayed, leagueRounds, needsTeams, pairsIn, sideOf, surveyState } from '../lib/rules'
import type { Game, Match, Player, Snapshot } from '../lib/types'
import { Icon } from './Icon'

/** Último resultado que se puede deshacer, y cómo. */
export type Undo = { match: string; run: () => Promise<unknown> }
/** Con `done` vacío guarda sin avisar: la pantalla ya muestra lo que pasó. */
export type Save = (action: () => Promise<unknown>, done?: string, undo?: Undo) => Promise<boolean>
export type Props = { s: Snapshot; edit: boolean; save: Save; undo: Undo | null
  /** Va a una sección o abre una pantalla encima; `back` la cierra. */
  go: (to: string) => void; back: () => void
  /** Jugador vinculado a la cuenta, si está en juego. */
  mine: string
  /** Mail de la cuenta que entró, o vacío. */
  email: string
}

export const money = (n: number) => '$' + Math.round(n).toLocaleString('es-AR')
export const num = (n: number, decimals = 1) => n.toLocaleString('es-AR', { maximumFractionDigits: decimals })
/** Los puntos llevan dos decimales: un partido de más puede valer 0,75. */
export const points = (n: number) => num(n, 2)
export const nameOf = (s: Snapshot, id: string) => s.players.find(p => p.id === id)?.name ?? '?'
/** "Ana, Fede y Tomi" */
export const names = (xs: string[]) => xs.length > 1 ? xs.slice(0, -1).join(', ') + ' y ' + xs.at(-1) : xs[0] ?? ''
/** "Fede vs. Ana", o los cuatro juntos si faltan sortear los equipos. */
export const versus = (s: Snapshot, m: Match) => needsTeams(m) ? names([...m.side_a, ...m.side_b].map(id => nameOf(s, id)).sort((a, b) => a.localeCompare(b, 'es'))) : `${side(s, m.side_a)} vs. ${side(s, m.side_b)}`
export const side = (s: Snapshot, ids: string[]) => ids.map(id => nameOf(s, id)).join(' y ')
export const indexOf = (s: Snapshot, id: string) => s.players.findIndex(p => p.id === id)
/** Color de cada juego, por su lugar en la lista. */
export const tint = (s: Snapshot, g: Game) => `tint tint-${s.games.findIndex(x => x.id === g.id) % 6}`
/** 1-0 y 0-0 son resultados cargados sin puntaje: se muestra solo quién ganó. */
export const hasScore = (m: Match) => isPlayed(m) && m.score_a! + m.score_b! > 1

export { Notice }

export { recall, remember } from '../lib/memory'

export const activeOf = (s: Snapshot) => s.players.filter(p => p.active)
export const gameOf = (s: Snapshot, m: Match) => s.games.find(g => g.id === m.game_id)!
export const peopleOf = (m: Match) => [...m.side_a, ...m.side_b]
/** El partido visto por una persona: "contra Ana", "con Juli contra Ana y Tomi", o los otros tres si faltan los equipos. */
export function facing(s: Snapshot, m: Match, id: string) {
  if (needsTeams(m)) return `con ${names(peopleOf(m).filter(x => x !== id).map(x => nameOf(s, x)))}`
  const [us, them] = m.side_a.includes(id) ? [m.side_a, m.side_b] : [m.side_b, m.side_a]
  const mates = us.filter(x => x !== id)
  return `${mates.length ? `con ${side(s, mates)} ` : ''}contra ${side(s, them)}`
}
/** "Fede le ganó a Ana 3 a 1" */
export function sentence(s: Snapshot, m: Match) {
  const [x, y] = m.score_a! >= m.score_b! ? [m.side_a, m.side_b] : [m.side_b, m.side_a]
  const hi = Math.max(m.score_a!, m.score_b!), lo = Math.min(m.score_a!, m.score_b!)
  const score = hasScore(m) ? ` ${hi} a ${lo}` : ''
  return hi === lo ? `${side(s, x)} y ${side(s, y)} empataron${score}` : `${side(s, x)} le ${x.length > 1 ? 'ganaron' : 'ganó'} a ${side(s, y)}${score}`
}

/** La otra versión de un partido en discusión, como si fuera su resultado. */
export const altOf = (m: Match): Match => ({ ...m, score_a: m.alt_a ?? 0, score_b: m.alt_b ?? 0 })
/** Quién define una discusión. */
export const judgeOf = (s: Snapshot, m: Match) => m.referee ? nameOf(s, m.referee) : 'quien organiza'
/** En qué quedó un resultado, en una línea. Vacío si no hay nada que aclarar. */
export function reviewNote(s: Snapshot, m: Match) {
  if (inDispute(m)) return `No coinciden. Lo define ${judgeOf(s, m)}.`
  if (!isPlayed(m)) return ''
  if (m.review === 'pending') return `Falta que lo confirme ${(sideOf(m, m.loaded_by) === 'a' ? m.side_b : m.side_a).map(id => nameOf(s, id)).join(' o ')}. Mientras tanto, suma.`
  return m.review === 'ok' ? 'Confirmado por los dos lados.' : m.review === 'ruled' ? `Lo definió ${judgeOf(s, m)}.` : ''
}

/** Evita que un doble toque guarde dos veces: mientras corre, ignora los envíos siguientes. */
export function useOnce() {
  const running = useRef(false)
  const [busy, setBusy] = useState(false)
  const once = async (action: () => Promise<unknown>) => {
    if (running.current) return
    running.current = true; setBusy(true)
    try { await action() } finally { running.current = false; setBusy(false) }
  }
  return [busy, once] as const
}

/** Primer sorteo después del cuestionario, desde el teléfono de cualquier jugador. Si otro ya lo hizo, no cambia nada. */
export async function firstDraw(s: Snapshot, edit: boolean) {
  const games = s.games.filter(g => g.enabled)
  // Las parejas fijas las guarda solo el teléfono de quien organiza: los demás esperan.
  if (games.some(g => leagueOf(s, g))) return edit && redraw(s, games, s.players).then(() => true)
  const matches = drawGames(s.games.filter(g => g.enabled), s.players, [], Math.random, s.answers)
  return matches.length ? rpc('first_draw', { p_tournament: s.tournament.id, p_matches: matches }) : Promise.resolve(false)
}

/** Vuelve a sortear lo pendiente de esos juegos con estos jugadores. Lo jugado queda, y las parejas ya armadas también. */
export async function redraw(s: Snapshot, chosen: Game[], players: Player[], pairs = pairsIn(s.matches)) {
  if (!chosen.length) return
  // Mientras no se jugó, un juego en parejas pasa a ser de todas contra todas.
  const all = leagueRounds(players.filter(p => p.active).length)
  const games = chosen.map(g => all && g.team_size === 2 && !s.matches.some(m => m.game_id === g.id && isPlayed(m)) ? { ...g, rounds: all } : g)
  await run(...games.filter((g, i) => g.rounds !== chosen[i].rounds).map(g => supabase.from('games').update({ rounds: g.rounds }).eq('id', g.id)))
  const next = drawGames(games, players, s.matches.filter(m => isPlayed(m) || !games.some(g => g.id === m.game_id)), Math.random, s.tournament.survey_done_at ? s.answers : {}, pairs)
  if (!next.some(m => m.teams_at)) return run(replacePending(s.tournament.id, games.map(g => g.id), next))
  // `replace_pending` no guarda las parejas. El id va de acá: si el pedido llega dos veces, no se duplica. Si se corta entre borrar y sumar, Inicio pide volver a sortear.
  await run(
    supabase.from('matches').delete().eq('tournament_id', s.tournament.id).in('game_id', games.map(g => g.id)).is('score_a', null),
    supabase.from('matches').insert(next.map(m => ({ id: crypto.randomUUID(), ...m, teams_at: m.teams_at ?? null, tournament_id: s.tournament.id }))),
    supabase.from('tournaments').update({ tiebreak_winner: null }).eq('id', s.tournament.id))
}
/** Da la orden de arrancar. Los partidos se guardan antes: al arrancar ya están, y ningún otro teléfono sortea por su cuenta.
 * `pairs` son las parejas armadas a mano; nulo si no las tocó: valen las que ya estén guardadas y, si no hay, salen al azar. */
export async function startTournament(s: Snapshot, pairs: string[][] | null) {
  const t = s.tournament, now = new Date().toISOString()
  if (!t.survey_done_at) await run(supabase.from('tournaments').update({ survey_done_at: now }).eq('id', t.id))
  // Se lee de nuevo: trae las últimas respuestas y dice si un intento anterior ya había sorteado.
  const fresh = await rpc('get_tournament', { p_slug: t.slug }) as Snapshot | null
  if (!fresh) throw new Error('sin datos')
  const games = fresh.games.filter(g => g.enabled), all = leagueRounds(activeOf(fresh).length)
  if (pairs || !fresh.matches.length) await redraw(fresh, games, fresh.players, pairs ?? [])
  // Si las parejas se cargaron de antes, falta anotar cuántos partidos son: de eso depende cuánto vale ganar.
  else await run(...games.filter(g => all && g.rounds !== all && isDrawn(fresh, g) && fresh.matches.every(m => m.game_id !== g.id || hasFixedTeams(m))).map(g => supabase.from('games').update({ rounds: all! }).eq('id', g.id)))
  await run(supabase.from('tournaments').update({ started_at: now }).eq('id', t.id))
}
/** Cuántos partidos por persona son si ese juego es de parejas fijas, todas contra todas. Nulo si se juega de otra manera. */
export const leagueOf = (s: Snapshot, g: Game) => {
  const n = activeOf(s).length
  return g.team_size === 2 && (!isDrawn(s, g) || isLeague(g, n)) ? leagueRounds(n) : null
}
/** Los partidos por persona que se pueden elegir. La base admite hasta 6. */
export const ROUNDS = [1, 2, 3, 4]
/** Qué cambia si ese juego pasa a tener esos partidos por persona, y cómo guardarlo todo junto. */
export function planRounds(s: Snapshot, g: Game, rounds: number) {
  const { remove, add } = changeRounds(s, g, rounds, s.tournament.survey_done_at ? s.answers : {})
  const seen = s.matches.filter(m => m.game_id === g.id), after = [...seen.filter(m => !remove.includes(m)), ...add]
  const inOf = (ms: { side_a: string[]; side_b: string[] }[], p: Player) => ms.filter(m => [...m.side_a, ...m.side_b].includes(p.id)).length
  // Quiénes quedan con más que el resto: `ahead`, porque ya los jugaron; los demás, porque no da justo.
  const extra = activeOf(s).map(p => ({ p, n: inOf(after, p), ahead: inOf(seen.filter(m => isPlayed(m) || m.teams_at), p) > rounds })).filter(x => x.n > rounds)
  return { remove, add, extra, save: () => rpc('set_rounds', { p_game: g.id, p_rounds: rounds, p_seen: seen.map(m => m.id), p_remove: remove.map(m => m.id), p_add: add }) }
}
/** Marca que alguien no juega, o que volvió. Lo jugado queda y se sortea de nuevo lo pendiente.
 * Antes del sorteo cambia también cuántos se esperan: si no, el cuestionario quedaría cerrado para los demás. */
export async function setActive(s: Snapshot, p: Player, on: boolean) {
  const t = s.tournament, players = s.players.map(x => (x.id === p.id ? { ...x, active: on } : x)), n = players.filter(x => x.active).length
  const size = on ? Math.max(t.survey_size, n) : activeOf(s).length >= t.survey_size ? Math.max(2, n) : t.survey_size
  await run(supabase.from('players').update({ active: on }).eq('id', p.id))
  if (!s.matches.length && size !== t.survey_size) await run(supabase.from('tournaments').update({ survey_size: size }).eq('id', t.id))
  await redraw(s, s.games.filter(g => isDrawn(s, g)), players)
}
/** Link para compartir. Las otras direcciones de Vercel pueden pedir iniciar sesión, así que siempre se pasa la pública. */
export const publicLink = () => (location.hostname.endsWith('.vercel.app') ? 'https://boni-day.vercel.app' : location.origin) + location.pathname
/** Todavía se espera el cuestionario: sortear ahora lo dejaría sin efecto. */
export const surveyPending = (s: Snapshot) => ['joining', 'open'].includes(surveyState(s))
export const isDrawn = (s: Snapshot, g: Game) => s.matches.some(m => m.game_id === g.id)

/** Compartir o guardar con el menú del celular: siempre el ícono solo. `label` lo dice el lector de pantalla. */
export const Share = ({ label, onClick, disabled, primary }: { label: string; onClick: () => void; disabled?: boolean; primary?: boolean }) => (
  <button type="button" className={`round share${primary ? ' primary' : ''}`} aria-label={label} title={label} disabled={disabled} onClick={onClick}><Icon name="compartir" size={26} /></button>
)

/** Botón que pide un segundo toque para acciones que no se deshacen solas. */
export function Confirm({ children, onConfirm, disabled, primary }: { children: ReactNode; onConfirm: () => void; disabled?: boolean; primary?: boolean }) {
  const [armed, setArmed] = useState(false)
  useEffect(() => { if (armed) { const t = setTimeout(() => setArmed(false), 4000); return () => clearTimeout(t) } }, [armed])
  return <button type="button" disabled={disabled} className={armed ? 'danger' : primary ? 'primary' : ''} onClick={() => { if (armed) onConfirm(); setArmed(!armed) }}>{armed ? '¿Seguro? Tocá de nuevo' : children}</button>
}

