// Reglas del torneo. Sin red ni React: todo se prueba en rules.test.ts.
import type { Choices, Expense, Game, Match, Player, Snapshot } from './types'

export const WIN = 1, DRAW = 0.5
/**
 * Lo que suma ganar un partido de un juego de `rounds` por persona a quien le tocan `assigned`: 1.
 * A quien le toca alguno de más, cada uno le vale menos, así todos pueden llegar a lo mismo.
 */
export const winPoints = (rounds: number, assigned = rounds) => WIN * Math.min(1, rounds / assigned)
export const isPlayed = (m: Match) => m.score_a !== null && m.score_b !== null
/** Los dos lados cargaron cosas distintas. Se jugó, pero no suma hasta que alguien lo defina. */
export const inDispute = (m: Match) => isPlayed(m) && m.review === 'disputed'
/** El resultado cuenta para la tabla. Uno sin confirmar cuenta: si el otro lado no contesta, vale. */
export const settled = (m: Match) => isPlayed(m) && !inDispute(m)
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9

export type Row = {
  player: Player
  played: number; assigned: number
  won: number; drawn: number; lost: number
  points: number
  /** Puntos logrados sobre los posibles en lo que jugó, de 0 a 1. */
  rate: number
  /** Los puntos que se jugó hasta ahora. */
  possible: number
  /** Jugó al menos la mitad de sus partidos. */
  eligible: boolean
}

export type Outcome =
  | { kind: 'open'; undrawn: Game[]; pending: number; allPlayed: boolean }
  | { kind: 'tie'; players: Player[] }
  /** Con parejas fijas ganan los dos: `mate` es el compañero de `player`. */
  | { kind: 'champion'; player: Player; mate?: Player }

type Core = Pick<Snapshot, 'games' | 'players' | 'matches'>

/** Partidos que cuentan: los de juegos activos. */
function counted({ games, matches }: Core): Match[] {
  const on = new Set(games.filter(g => g.enabled).map(g => g.id))
  return matches.filter(m => on.has(m.game_id))
}

/** La marca de las parejas fijas, en `teams_at`: los equipos ya están y no salieron de un sorteo al jugar. Así la base deja cargar el resultado y nadie los vuelve a mezclar. */
const FIXED = '1970-01-01T00:00:00.000Z'
export const hasFixedTeams = (m: Pick<Match, 'teams_at'>) => !!m.teams_at && Date.parse(m.teams_at) === 0

/** El compañero de toda la noche, si todos los partidos de esa persona son de parejas fijas y siempre con la misma. */
export function mateOf(s: Core, id: string): Player | undefined {
  const mine = counted(s).filter(m => peopleIn(m).includes(id)), of = (m: Match) => (m.side_a.includes(id) ? m.side_a : m.side_b).find(x => x !== id)
  const mate = mine.length ? of(mine[0]) : undefined
  return mate && mine.every(m => hasFixedTeams(m) && of(m) === mate) ? s.players.find(p => p.id === mate && p.active) : undefined
}

/** Las parejas de toda la noche, cada una una vez. Vacío si no se juega así. */
export const teamsOf = (s: Core): [Player, Player][] => s.players.filter(p => p.active).flatMap(p => {
  const mate = mateOf(s, p.id)
  return mate && s.players.indexOf(p) < s.players.indexOf(mate) ? [[p, mate] as [Player, Player]] : []
})

/**
 * La tabla en orden. Con los mismos puntos va primero quien jugó menos (si el torneo se cerró antes de
 * terminar, quien sumó más); después, a quien le fue mejor en los partidos entre los empatados; y al final, por apodo.
 * `winner` es quien ganó la prueba del desempate. El campeón no sale de acá: lo define `outcome`.
 */
export function standings(s: Core, closed = false, winner: string | null = null): Row[] {
  const matches = counted(s), rounds = new Map(s.games.map(g => [g.id, g.rounds]))
  const rows = s.players.filter(p => p.active).map((player): Row => {
    const byGame = new Map<string, { raw: number; played: number; assigned: number }>()
    let won = 0, drawn = 0, lost = 0
    for (const m of matches) {
      const onA = m.side_a.includes(player.id)
      if (!onA && !m.side_b.includes(player.id)) continue
      const g = byGame.get(m.game_id) ?? { raw: 0, played: 0, assigned: 0 }
      byGame.set(m.game_id, g)
      g.assigned++
      if (!settled(m)) continue
      g.played++
      const diff = (m.score_a! - m.score_b!) * (onA ? 1 : -1)
      if (diff > 0) { won++; g.raw += WIN } else if (diff === 0) { drawn++; g.raw += DRAW } else lost++
    }
    let points = 0, possible = 0, played = 0, assigned = 0
    for (const [id, g] of byGame) {
      const win = winPoints(rounds.get(id)!, g.assigned)
      points += (win * g.raw) / WIN
      possible += win * g.played
      played += g.played
      assigned += g.assigned
    }
    return {
      player, played, assigned, won, drawn, lost, points, possible,
      rate: possible ? points / possible : 0,
      eligible: played > 0 && played * 2 >= assigned,
    }
  })
  const desc = (x: number, y: number) => (near(x, y) ? 0 : y - x)
  const level = (a: Row, b: Row) => closed
    ? Number(b.eligible) - Number(a.eligible) || desc(a.rate, b.rate)
    : desc(a.points, b.points)
  const effort = (a: Row, b: Row) => (closed ? desc(a.points, b.points) : desc(b.possible, a.possible))
  // Lo que sumó cada uno en los partidos contra quienes están empatados con él en todo lo anterior.
  const duels = new Map(rows.map(r => {
    const tied = new Set(rows.filter(o => o !== r && !level(r, o) && !effort(r, o)).map(o => o.player.id))
    const id = r.player.id
    return [id, matches.filter(settled).reduce((sum, m) => {
      const side = sideOf(m, id)
      if (!side || !(side === 'a' ? m.side_b : m.side_a).some(x => tied.has(x))) return sum
      return sum + { won: WIN, drawn: DRAW, lost: 0 }[resultFor(m, id)]
    }, 0)]
  }))
  // Los compañeros de toda la noche suman igual: ganan juntos el desempate y van uno al lado del otro.
  const mates = new Map(rows.map(r => [r.player.id, mateOf(s, r.player.id)]))
  const won = (r: Row) => Number(!!winner && (r.player.id === winner || mates.get(r.player.id)?.id === winner))
  const team = (r: Row) => [r.player.name, mates.get(r.player.id)?.name ?? ''].sort((x, y) => x.localeCompare(y, 'es')).join(' ')
  return rows.sort((a, b) =>
    level(a, b) ||
    won(b) - won(a) ||
    effort(a, b) ||
    duels.get(b.player.id)! - duels.get(a.player.id)! ||
    (mates.get(a.player.id) && mates.get(b.player.id) ? team(a).localeCompare(team(b), 'es') : 0) ||
    a.player.name.localeCompare(b.player.name, 'es'))
}

export function outcome(s: Core, closed: boolean, tiebreakWinner: string | null): Outcome {
  const matches = counted(s)
  const undrawn = s.games.filter(g => g.enabled && !matches.some(m => m.game_id === g.id))
  const pending = matches.filter(m => !settled(m)).length
  const any = matches.some(settled)
  const open: Outcome = { kind: 'open', undrawn, pending, allPlayed: any && !pending && !undrawn.length }
  // Los juegos se agregan durante el día: solo el organizador sabe cuándo terminó.
  if (!closed || undrawn.length || !any) return open

  // Con todo jugado, el rendimiento y los puntos dan el mismo orden.
  const rows = standings(s, true).filter(r => r.played > 0)
  if (!rows.length) return open
  // Si nadie llegó a la mitad, compiten todos los que jugaron: siempre hay campeón.
  const pool = rows.some(r => r.eligible) ? rows.filter(r => r.eligible) : rows
  const best = Math.max(...pool.map(r => r.rate))
  const top = pool.filter(r => near(r.rate, best)).map(r => r.player)
  const crown = (player: Player): Outcome => { const mate = mateOf(s, player.id); return mate ? { kind: 'champion', player, mate } : { kind: 'champion', player } }
  // Dos compañeros de toda la noche no empatan entre ellos: ganaron juntos.
  if (top.length === 1 || (top.length === 2 && mateOf(s, top[0].id) === top[1])) return crown(top[0])
  const winner = top.find(p => p.id === tiebreakWinner)
  return winner ? crown(winner) : { kind: 'tie', players: top }
}

export type NewMatch = Pick<Match, 'game_id' | 'side_a' | 'side_b' | 'position' | 'teams_at'>

function shuffle<T>(xs: T[], rnd: () => number): T[] {
  const a = [...xs]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/**
 * Sortea lo que falta de un juego, respetando lo que se conserva (`played`).
 * Sirve para el sorteo inicial (played = []), para cuando alguien llega tarde o se va, y para cambiar los partidos por persona.
 * Cada uno juega `rounds` partidos, los mismos para todos. Si no da justo, se agregan los menos posibles: quien
 * juega de más es quien menos partidos tiene en los otros juegos (`load`), y cada uno le vale menos.
 */
export function drawPending(game: Game, players: Player[], played: Match[], rnd = Math.random, answers: Answers = {}, load = new Map<string, number>()): NewMatch[] | null {
  const ids = players.filter(p => p.active).map(p => p.id)
  const voted = hasVotes(game, answers)
  const size = game.team_size, need = size * 2, n = ids.length
  if (n < need) return null

  const done = new Map(ids.map(id => [id, 0]))
  for (const m of played) for (const id of [...m.side_a, ...m.side_b]) {
    if (done.has(id)) done.set(id, done.get(id)! + 1)
  }
  const left = new Map(ids.map(id => [id, Math.max(0, game.rounds - done.get(id)!)]))
  const sum = () => [...left.values()].reduce((a, b) => a + b, 0)
  if (!sum()) return []
  while (sum() % need || Math.max(...left.values()) > sum() / need) {
    const [pick] = shuffle(ids, rnd).sort((x, y) =>
      left.get(x)! - left.get(y)! || done.get(x)! - done.get(y)! || (load.get(x) ?? 0) - (load.get(y) ?? 0))
    left.set(pick, left.get(pick)! + 1)
  }

  const seen0 = new Map<string, number>()
  const pairKeys = (a: string[], b: string[]) => {
    const keys: string[] = []
    if (size === 2) keys.push('p' + [...a].sort().join(), 'p' + [...b].sort().join())
    for (const x of a) for (const y of b) keys.push('r' + [x, y].sort().join())
    return keys
  }
  for (const m of played) for (const k of pairKeys(m.side_a, m.side_b)) seen0.set(k, (seen0.get(k) ?? 0) + 1)

  const start = played.reduce((max, m) => Math.max(max, m.position + 1), 0)
  if (voted) return drawVoted(game, left, seen0, start, rnd, answers)
  let best: NewMatch[] = [], bestCost = Infinity
  for (let attempt = 0; attempt < 200 && bestCost > 0; attempt++) {
    const rest = new Map(left), seen = new Map(seen0), out: NewMatch[] = []
    let cost = 0
    const count = [...rest.values()].reduce((a, b) => a + b, 0) / need
    for (let i = 0; i < count; i++) {
      // Primero quienes más partidos tienen por jugar; el resto, al azar.
      const pick = shuffle([...rest.keys()].filter(id => rest.get(id)! > 0), rnd)
        .sort((x, y) => rest.get(y)! - rest.get(x)!).slice(0, need)
      const mixed = shuffle(pick, rnd)
      const side_a = mixed.slice(0, size), side_b = mixed.slice(size)
      for (const k of pairKeys(side_a, side_b)) {
        const times = seen.get(k) ?? 0
        cost += times * (k[0] === 'p' ? 5 : 1)
        seen.set(k, times + 1)
      }
      pick.forEach(id => rest.set(id, rest.get(id)! - 1))
      out.push({ game_id: game.id, side_a, side_b, position: start + i })
    }
    if (cost < bestCost) { bestCost = cost; best = out }
  }
  return best
}

/** Cuántos partidos juega cada uno si cada pareja enfrenta una vez a todas las otras. Nulo si no se puede con esa cantidad. */
export const leagueRounds = (n: number) => n >= 4 && n <= 14 && n % 2 === 0 ? n / 2 - 1 : null
/** Ese juego es de parejas fijas, todas contra todas. */
export const isLeague = (g: Pick<Game, 'team_size' | 'rounds'>, n: number) => g.team_size === 2 && g.rounds === leagueRounds(n)

/** Las parejas fijas de esos partidos, una vez por partido. */
export const pairsIn = (ms: Match[]): string[][] => ms.filter(hasFixedTeams).flatMap(m => [m.side_a, m.side_b])

/** Las parejas de toda la noche: las que ya están armadas siguen, y el resto sale al azar. Lo que se eligió en el cuestionario no cuenta. */
function drawTeams(ids: string[], pairs: string[][], rnd: () => number): string[][] {
  const worth = new Map<string, number>()
  for (const x of ids) for (const y of ids) if (x !== y) worth.set(x + y, pairs.filter(t => t.includes(x) && t.includes(y)).length)
  let best: string[][] = [], top = -1
  const visit = (rest: string[], out: string[][], sum: number) => {
    if (!rest.length) { if (sum > top) { top = sum; best = out } return }
    const [x, ...others] = rest
    for (const y of others) visit(others.filter(z => z !== y), [...out, [x, y]], sum + worth.get(x + y)!)
  }
  if (ids.length <= 10) visit(shuffle(ids, rnd), [], 0)
  else for (let i = 0; i < 5000; i++) { // con más gente son demasiadas combinaciones para probarlas todas
    const xs = shuffle(ids, rnd), out = xs.flatMap((x, k) => k % 2 ? [] : [[x, xs[k + 1]]]), sum = out.reduce((n, [x, y]) => n + worth.get(x + y)!, 0)
    if (sum > top) { top = sum; best = out }
  }
  return best
}

/** Los cruces que faltan entre esas parejas, uno por cada dos, ordenados por fechas: en cada fecha nadie repite. */
function leagueMatches(game: Game, teams: string[][], played: Match[], rnd: () => number): NewMatch[] {
  const key = (a: string[], b: string[]) => [[...a].sort().join(), [...b].sort().join()].sort().join(' ')
  const done = new Set(played.map(m => key(m.side_a, m.side_b))), start = played.reduce((max, m) => Math.max(max, m.position + 1), 0)
  let ring: (string[] | null)[] = shuffle(teams, rnd)
  if (ring.length % 2) ring.push(null)
  const days: [string[], string[]][][] = []
  for (let d = 1, n = ring.length; d < n; d++) {
    days.push(ring.slice(0, n / 2).flatMap((a, i) => { const b = ring[n - 1 - i]; return a && b ? [[a, b] as [string[], string[]]] : [] }))
    ring = [ring[0], ring[n - 1], ...ring.slice(1, n - 1)]
  }
  return shuffle(days, rnd).flatMap(d => shuffle(d, rnd)).filter(([a, b]) => !done.has(key(a, b))).map(([side_a, side_b], i) => ({ game_id: game.id, side_a, side_b, position: start + i, teams_at: FIXED }))
}

/** Sortea varios juegos juntos, repartiendo entre todos los partidos de más. `kept` es lo que no se vuelve a sortear y `pairs`, las parejas ya armadas. */
export function drawGames(games: Game[], players: Player[], kept: Match[], rnd = Math.random, answers: Answers = {}, pairs = pairsIn(kept)): NewMatch[] {
  const load = new Map<string, number>(), again = new Set(games.map(g => g.id))
  const add = (m: NewMatch) => [...m.side_a, ...m.side_b].forEach(id => load.set(id, (load.get(id) ?? 0) + 1))
  kept.filter(m => !again.has(m.game_id)).forEach(add)
  const ids = players.filter(p => p.active).map(p => p.id), league = games.filter(g => isLeague(g, ids.length) && kept.every(m => m.game_id !== g.id || hasFixedTeams(m)))
  const teams = league.length ? drawTeams(ids, pairs, rnd) : []
  return games.flatMap(g => {
    const own = kept.filter(m => m.game_id === g.id), next = league.includes(g) ? leagueMatches(g, teams, own, rnd) : drawPending(g, players, own, rnd, answers, load) ?? []
    ;[...own, ...next].forEach(add)
    return next
  })
}

/**
 * Cambia cuántos partidos por persona tiene un juego ya sorteado, moviendo lo menos posible: qué partidos se sacan y cuáles se suman.
 * Lo jugado y lo que ya tiene los equipos sorteados no se toca, aunque alguien quede con más que el resto.
 * Al subir se conserva todo y se suma lo que falta. Al bajar se sacan los que sobran, dejando para el final los que se proponen jugar ya;
 * si así alguien jugaría de más sin necesidad, se sortea de nuevo lo que no empezó.
 */
export function changeRounds(s: Core, game: Game, rounds: number, answers: Answers = {}, rnd = Math.random): { remove: Match[]; add: NewMatch[] } {
  const own = s.matches.filter(m => m.game_id === game.id), next = { ...game, rounds }
  if (!own.length || s.players.filter(p => p.active).length < game.team_size * 2) return { remove: [], add: [] }
  const plan = (remove: Match[]) => ({ remove, add: drawGames([next], s.players, s.matches.filter(m => !remove.includes(m)), rnd, answers, pairsIn(s.matches)) })
  const size = (p: { remove: Match[]; add: NewMatch[] }) => p.add.length - p.remove.length
  if (rounds >= game.rounds) return plan([])

  const loose = own.filter(m => !isPlayed(m) && !m.teams_at), now = new Set(nextUp(s).map(m => m.id))
  let most: Match[] = []
  for (let attempt = 0; attempt < 100; attempt++) {
    const count = new Map<string, number>(), out: Match[] = []
    own.flatMap(peopleIn).forEach(id => count.set(id, (count.get(id) ?? 0) + 1))
    for (const m of shuffle(loose, rnd).sort((a, b) => Number(now.has(a.id)) - Number(now.has(b.id)))) {
      if (peopleIn(m).some(id => count.get(id)! <= rounds)) continue
      peopleIn(m).forEach(id => count.set(id, count.get(id)! - 1))
      out.push(m)
    }
    if (out.length > most.length) most = out
  }
  const few = plan(most), all = plan(loose)
  return size(all) < size(few) ? all : few
}

/**
 * Sorteo con cuestionario: parte de uno al azar y va cambiando personas de lugar mientras mejore.
 * Los cambios nunca tocan cuántos partidos juega cada uno.
 */
function drawVoted(game: Game, left: Map<string, number>, seen0: Map<string, number>, start: number, rnd: () => number, answers: Answers): NewMatch[] {
  const size = game.team_size, need = size * 2
  const key = (x: string, y: string) => [x, y].sort().join()
  const costOf = (slots: string[]) => {
    const seen = new Map(seen0)
    let cost = 0
    for (let i = 0; i < slots.length; i += need) {
      const m = slots.slice(i, i + need)
      cost += (need - new Set(m).size) * 1000 // nadie dos veces en el mismo partido
      // En parejas cuenta quiénes comparten el partido: los equipos se sortean al jugarlo.
      for (let x = 0; x < need; x++) for (let y = x + 1; y < need; y++) {
        const k = 'r' + key(m[x], m[y]), n = seen.get(k) ?? 0
        cost += n ? n * (size === 2 ? 3 : 12) : -affinity(game, answers, m[x], m[y]) / size // el pedido cuenta la primera vez
        seen.set(k, n + 1)
      }
    }
    return cost
  }
  let best: string[] = [], bestCost = Infinity
  for (let attempt = 0; attempt < 12; attempt++) {
    const slots = shuffle([...left].flatMap(([id, n]) => Array<string>(n).fill(id)), rnd)
    let cost = costOf(slots)
    for (let better = true; better;) {
      better = false
      for (let i = 0; i < slots.length; i++) for (let j = i + 1; j < slots.length; j++) {
        if (slots[i] === slots[j]) continue
        [slots[i], slots[j]] = [slots[j], slots[i]]
        const next = costOf(slots)
        if (next < cost - 1e-9) { cost = next; better = true } else [slots[i], slots[j]] = [slots[j], slots[i]]
      }
    }
    if (cost < bestCost) { bestCost = cost; best = slots }
  }
  const out: NewMatch[] = []
  for (let i = 0; i < best.length; i += need) out.push({ game_id: game.id, side_a: best.slice(i, i + size), side_b: best.slice(i + size, i + need), position: 0 })
  return shuffle(out, rnd).map((m, i) => ({ ...m, position: start + i }))
}

/** Respuestas del cuestionario por jugador. */
export type Answers = Record<string, Choices>
const chosen = (g: Game, answers: Answers, from: string) => answers[from]?.[g.id] ?? []
export const hasVotes = (g: Game, answers: Answers) => Object.keys(answers).some(id => chosen(g, answers, id).length > 0)

/** Cuánto quieren jugar juntos: 3 por primera opción, 2 por segunda, y 2 más si se eligieron los dos. */
export function affinity(g: Game, answers: Answers, x: string, y: string): number {
  const vote = (from: string, to: string) => [3, 2][chosen(g, answers, from).indexOf(to)] ?? 0
  const a = vote(x, y), b = vote(y, x)
  return a + b + (a && b ? 2 : 0)
}

/** Están jugando: en parejas, sortear los equipos es empezar. Con parejas fijas no hay cómo saberlo hasta que cargan el resultado. */
export const started = (m: Match) => m.side_a.length === 2 && !!m.teams_at && !hasFixedTeams(m)

/** En parejas, si todavía falta sortear quién juega con quién. */
export const needsTeams = (m: Match) => m.side_a.length === 2 && !m.teams_at && !isPlayed(m)

/** En qué anda el cuestionario. Si se sortea sin esperarlo, deja de existir. */
export function surveyState(s: Pick<Snapshot, 'tournament' | 'players' | 'matches' | 'games' | 'answered' | 'drawn'>): 'joining' | 'open' | 'done' | 'off' {
  const t = s.tournament
  if (t.survey_done_at) return 'done'
  if (t.closed_at || s.matches.length || s.drawn || !s.games.some(g => g.enabled)) return 'off'
  return s.players.filter(p => p.active).length < t.survey_size ? 'joining' : 'open'
}

/** Todavía no arrancó: no se sortea ni se cargan resultados, aunque la app ya esté abierta. Lo mismo decide la base. */
export const notStarted = (s: Pick<Snapshot, 'tournament'>) => s.tournament.opened_at === null || s.tournament.started_at === null

/** Juegos que se sumaron después de que esa persona contestó: le falta decir con quién. Lo que le da igual queda guardado vacío. */
export function newGames(s: Pick<Snapshot, 'tournament' | 'matches' | 'games' | 'answered' | 'answers' | 'drawn'>, id: string): Game[] {
  const said = s.answers[id], t = s.tournament
  if (!said || !s.answered.includes(id) || !notStarted(s) || t.closed_at || s.matches.length || s.drawn) return []
  return s.games.filter(g => g.enabled && !(g.id in said))
}

/** Juegos ya sorteados donde a alguien activo le faltan partidos o quedó pendiente alguien que se fue: hay que sortear de nuevo. */
export function needsRedraw(s: Core): Game[] {
  const active = s.players.filter(p => p.active).map(p => p.id)
  return s.games.filter(g => {
    const all = s.matches.filter(m => m.game_id === g.id)
    if (!g.enabled || !all.length || active.length < g.team_size * 2) return false
    const people = (ms: Match[]) => new Set(ms.flatMap(m => [...m.side_a, ...m.side_b]))
    return active.some(id => all.filter(m => peopleIn(m).includes(id)).length < g.rounds) || [...people(all.filter(m => !isPlayed(m)))].some(id => !active.includes(id))
  })
}

/** A quién le falta jugar todavía cada juego que cuenta. Todos tienen que jugar todo al menos una vez. */
export function unplayed(s: Core): { game: Game; players: Player[] }[] {
  return s.games.filter(g => g.enabled).map(game => {
    const done = new Set(s.matches.filter(m => m.game_id === game.id && isPlayed(m)).flatMap(m => [...m.side_a, ...m.side_b]))
    return { game, players: s.players.filter(p => p.active && !done.has(p.id)) }
  }).filter(x => x.players.length)
}

/**
 * Qué jugar ahora. Repasa en orden lo que pasó para que un partido sugerido siga sugerido hasta que se juegue:
 * si no, cargar un resultado podía cambiar los partidos en curso. Sale todo de los datos, así todos ven lo mismo.
 * Sortear los equipos es empezar a jugar: ese partido pasa al frente, aunque no fuera el sugerido, y a esos cuatro no se los llama a otro.
 */
export function nextUp(s: Core): Match[] {
  const all = counted(s), done = new Set<string>(), begun = new Set<string>()
  const steps = [
    ...all.filter(started).map(m => ({ m, at: m.teams_at!, start: true })),
    ...all.filter(isPlayed).map(m => ({ m, at: m.played_at ?? '', start: false })),
  ].sort((a, b) => a.at.localeCompare(b.at) || Number(b.start) - Number(a.start) || a.m.position - b.m.position)
  const step = (keep: Match[]) => suggest({
    ...s, matches: s.matches.map(m => ({ ...m, teams_at: begun.has(m.id) ? m.teams_at : null, ...(done.has(m.id) ? {} : { score_a: null, score_b: null }) })),
  }, keep)
  let now = step([])
  for (const { m, start } of steps) {
    if (start) { begun.add(m.id); if (!done.has(m.id)) now = [m, ...now.filter(x => !peopleIn(x).some(id => peopleIn(m).includes(id)))] }
    else done.add(m.id)
    now = step(now)
  }
  const ids = new Set(now.map(m => m.id))
  return s.matches.filter(m => ids.has(m.id)).sort((a, b) => now.findIndex(m => m.id === a.id) - now.findIndex(m => m.id === b.id))
}

const peopleIn = (m: Match) => [...m.side_a, ...m.side_b]

/** Un partido pendiente por juego, sin repetir personas y con la mayor cantidad de gente jugando; después, prioridad a lo empezado y a quien jugó menos. Los de `keep` se mantienen. */
function suggest(s: Core, keep: Match[]): Match[] {
  const matches = counted(s), load = new Map<string, number>()
  for (const m of matches) if (isPlayed(m)) for (const id of peopleIn(m)) load.set(id, (load.get(id) ?? 0) + 1)
  const weight = (m: Match) => peopleIn(m).reduce((sum, id) => sum + (load.get(id) ?? 0), 0) / peopleIn(m).length
  const pending = matches.filter(m => !isPlayed(m)).sort((a, b) => Number(!!b.teams_at) - Number(!!a.teams_at) || weight(a) - weight(b) || a.position - b.position)
  const kept = pending.filter(m => keep.some(k => k.id === m.id))
  // Primero los de parejas: son los más difíciles de armar.
  const games = s.games.filter(g => g.enabled).sort((a, b) => b.team_size - a.team_size)
  const fill = (out: Match[]) => {
    const busy = new Set(out.flatMap(peopleIn))
    for (const g of games) {
      if (out.some(m => m.game_id === g.id)) continue
      const m = pending.find(m => m.game_id === g.id && !peopleIn(m).some(id => busy.has(id)))
      if (!m) continue
      out.push(m)
      peopleIn(m).forEach(id => busy.add(id))
    }
    return { out, busy: busy.size }
  }
  // Se prueba empezar por cada partido posible y queda lo que deja a menos gente mirando.
  let best = fill([...kept])
  const taken = new Set(kept.flatMap(peopleIn)), on = new Set(kept.map(m => m.game_id))
  for (const m of pending) {
    if (on.has(m.game_id) || peopleIn(m).some(id => taken.has(id))) continue
    const other = fill([...kept, m])
    if (other.busy > best.busy) best = other
  }
  return best.out
}

/** Lo próximo de una persona: `now` si está entre los que se proponen jugar ya. */
export function nextFor(s: Core, playerId: string): { match: Match; now: boolean } | null {
  const mine = (m: Match) => m.side_a.includes(playerId) || m.side_b.includes(playerId)
  const ready = nextUp(s).find(mine)
  if (ready) return { match: ready, now: true }
  const later = counted(s).filter(m => !isPlayed(m) && mine(m)).sort((a, b) => a.position - b.position)[0]
  return later ? { match: later, now: false } : null
}

/** Todos los partidos de una persona, en el orden en que se cuentan: lo jugado, lo que le toca y lo que sigue. */
export function dayOf(s: Core, playerId: string): Match[] {
  const mine = counted(s).filter(m => [...m.side_a, ...m.side_b].includes(playerId))
  const played = mine.filter(isPlayed).sort((a, b) => (a.played_at ?? '').localeCompare(b.played_at ?? '') || a.position - b.position)
  const next = nextFor(s, playerId)?.match
  // El orden de los juegos es el de la lista; `position` solo ordena dentro de cada juego.
  const place = (m: Match) => s.games.findIndex(g => g.id === m.game_id) * 1000 + m.position
  const later = mine.filter(m => !isPlayed(m) && m.id !== next?.id).sort((a, b) => place(a) - place(b))
  return [...played, ...(next ? [next] : []), ...later]
}

/** Ya no falta que nadie lo confirme ni lo defina. */
export const isFinal = (m: Match) => isPlayed(m) && m.review !== 'pending' && m.review !== 'disputed'

/** Resultados que quedaron firmes, o se corrigieron, entre una lectura y la siguiente. Igual que announce_result en la base. */
export const announced = (before: Match[], now: Match[]) => now.filter(m => {
  const old = before.find(x => x.id === m.id)
  return isFinal(m) && !(old && isFinal(old) && old.score_a === m.score_a && old.score_b === m.score_b)
}).sort((a, b) => Date.parse(a.review_at ?? a.played_at ?? '') - Date.parse(b.review_at ?? b.played_at ?? ''))

/** De qué lado juega una persona, o nulo si no juega ese partido. */
export const sideOf = (m: Match, id: string | null | undefined) => id && m.side_a.includes(id) ? 'a' : id && m.side_b.includes(id) ? 'b' : null

/** Qué espera un partido de esta persona: que confirme lo que cargó el otro lado, que defina una discusión, o nada. */
export function askOf(m: Match, me: string, owner: boolean): 'confirm' | 'decide' | null {
  if (inDispute(m)) return (m.referee ? m.referee === me : owner) ? 'decide' : null
  const mine = sideOf(m, me)
  return isPlayed(m) && m.review === 'pending' && mine && mine !== sideOf(m, m.loaded_by) ? 'confirm' : null
}

/** Todo lo que se espera de esta persona, primero lo que más tiempo lleva. */
export const asksFor = (s: Core, me: string, owner: boolean) =>
  counted(s).filter(m => askOf(m, me, owner)).sort((a, b) => (a.review_at ?? '').localeCompare(b.review_at ?? ''))

/** Cómo le fue a una persona en un partido jugado. */
export function resultFor(m: Match, playerId: string): 'won' | 'lost' | 'drawn' {
  const diff = (m.score_a! - m.score_b!) * (m.side_a.includes(playerId) ? 1 : -1)
  return diff > 0 ? 'won' : diff < 0 ? 'lost' : 'drawn'
}

/** La tabla con el puesto de cada uno. Nadie comparte número, aunque tengan los mismos puntos, salvo los compañeros de toda la noche. */
export const ranking = (s: Core, closed = false, winner: string | null = null): (Row & { pos: number; mate?: Player })[] => {
  let pos = 0, last: Player | undefined
  return standings(s, closed, winner).map(r => {
    const mate = mateOf(s, r.player.id)
    if (!mate || last !== mate) pos++
    last = r.player
    return { ...r, pos, mate }
  })
}

/** Lee un monto como se escribe acá: 15.000 son quince mil y la coma separa centavos. Null si no se entiende. */
export function parseAmount(text: string): number | null {
  const t = text.replace(/[$\s]/g, '')
  const n = /^[1-9]\d{0,2}(\.\d{3})+(,\d{1,2})?$/.test(t) ? Number(t.replace(/\./g, '').replace(',', '.'))
    : /^\d+([.,]\d{1,2})?$/.test(t) ? Number(t.replace(',', '.')) : 0
  return n > 0 ? n : null
}

/** Reparte pesos enteros según el peso de cada uno, sin que sobre ni falte uno. `turn` rota a quién le toca el peso suelto. */
function deal(amount: number, weights: [string, number][], turn: number): Record<string, number> {
  const all = weights.reduce((sum, [, w]) => sum + w, 0), n = weights.length
  const parts = weights.map(([id, w], i) => { const exact = amount * w / all, base = Math.floor(exact + 1e-6); return { id, base, rest: exact - base, order: (i + turn) % n } })
  const left = amount - parts.reduce((sum, x) => sum + x.base, 0)
  const extra = new Set([...parts].sort((x, y) => Math.abs(y.rest - x.rest) > 1e-6 ? y.rest - x.rest : x.order - y.order).slice(0, left).map(x => x.id))
  return Object.fromEntries(parts.map(x => [x.id, x.base + (extra.has(x.id) ? 1 : 0)]))
}

/** Cuánto le toca a cada uno de un gasto. Siempre suma justo el total.
 * Cuando hay campeón, en lo que se divide en partes iguales paga `discount`% menos y esa diferencia la ponen los demás de ese gasto.
 * Si ganó una pareja, pagan menos los dos. */
export function owed(x: Pick<Expense, 'id' | 'amount' | 'kind' | 'shares'>, champion: string | string[] = '', discount = 0): Record<string, number> {
  const entries = Object.entries(x.shares).map(([id, w]): [string, number] => [id, Number(w)]).sort(([a], [b]) => (a < b ? -1 : 1)), n = entries.length
  if (x.kind === 'exact' || x.kind === 'payment') return Object.fromEntries(entries)
  const winners = [champion].flat().filter(id => id in x.shares), k = winners.length
  const off = x.kind === 'equal' && k && n > k ? discount : 0
  const turn = [...x.id].reduce((sum, c) => sum + c.charCodeAt(0), 0)
  return deal(Number(x.amount), off ? entries.map(([id]) => [id, winners.includes(id) ? (100 - off) * (n - k) : 100 * (n - k) + off * k]) : entries, turn)
}

/** Lo que puso menos lo que le toca a cada uno: positivo le deben, negativo debe. La suma da siempre cero. */
export function balances(s: Pick<Snapshot, 'expenses' | 'players'>, champion: string | string[] = '', discount = 0): Record<string, number> {
  const net: Record<string, number> = Object.fromEntries(s.players.map(p => [p.id, 0]))
  for (const x of s.expenses) {
    net[x.paid_by] = (net[x.paid_by] ?? 0) + Number(x.amount)
    for (const [id, part] of Object.entries(owed(x, champion, discount))) net[id] = (net[id] ?? 0) - part
  }
  return net
}

export type Transfer = { from: string; to: string; amount: number }
/** Quién le paga a quién para quedar a mano, con pocos pagos: a lo sumo uno menos que la cantidad de personas. */
export function settleUp(net: Record<string, number>): Transfer[] {
  const by = (sign: 1 | -1) => Object.entries(net).filter(([, n]) => n * sign > 0).map(([id, n]) => ({ id, left: n * sign })).sort((a, b) => b.left - a.left || (a.id < b.id ? -1 : 1))
  const debts = by(-1), dues = by(1), out: Transfer[] = []
  const pay = (d: { id: string; left: number }, c: { id: string; left: number }) => { const amount = Math.min(d.left, c.left); d.left -= amount; c.left -= amount; if (amount) out.push({ from: d.id, to: c.id, amount }) }
  // Primero quienes se cancelan justo entre ellos: ahorra pagos.
  for (const d of debts) { const c = dues.find(c => c.left === d.left); if (c) pay(d, c) }
  for (const d of debts) for (const c of dues) pay(d, c)
  return out
}

/** Mira con una invitación, la suya o la del grupo, y todavía no se sumó. */
export const isGuest = (s: Snapshot) => !!s.invited || !!s.group
