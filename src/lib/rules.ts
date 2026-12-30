// Reglas del torneo. Sin red ni React: todo se prueba en rules.test.ts.
import type { Choices, Expense, Game, Match, Player, Snapshot } from './types'

export const GAME_POINTS = 6 // lo máximo que da cada juego a cada persona
export const isPlayed = (m: Match) => m.score_a !== null && m.score_b !== null
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9

export type Row = {
  player: Player
  played: number; assigned: number
  won: number; drawn: number; lost: number
  points: number
  /** Puntos logrados sobre los posibles en lo que jugó, de 0 a 1. */
  rate: number
  /** Jugó al menos la mitad de sus partidos. */
  eligible: boolean
}

export type Outcome =
  | { kind: 'open'; undrawn: Game[]; pending: number; allPlayed: boolean }
  | { kind: 'tie'; players: Player[] }
  | { kind: 'champion'; player: Player }

type Core = Pick<Snapshot, 'games' | 'players' | 'matches'>

/** Partidos que cuentan: los de juegos activos. */
function counted({ games, matches }: Core): Match[] {
  const on = new Set(games.filter(g => g.enabled).map(g => g.id))
  return matches.filter(m => on.has(m.game_id))
}

export function standings(s: Core, closed = false): Row[] {
  const matches = counted(s)
  const rows = s.players.filter(p => p.active).map((player): Row => {
    const byGame = new Map<string, { raw: number; played: number; assigned: number }>()
    let won = 0, drawn = 0, lost = 0
    for (const m of matches) {
      const onA = m.side_a.includes(player.id)
      if (!onA && !m.side_b.includes(player.id)) continue
      const g = byGame.get(m.game_id) ?? { raw: 0, played: 0, assigned: 0 }
      byGame.set(m.game_id, g)
      g.assigned++
      if (!isPlayed(m)) continue
      g.played++
      const diff = (m.score_a! - m.score_b!) * (onA ? 1 : -1)
      if (diff > 0) { won++; g.raw += 3 } else if (diff === 0) { drawn++; g.raw += 1 } else lost++
    }
    let points = 0, possible = 0, played = 0, assigned = 0
    for (const g of byGame.values()) {
      // Cada juego reparte hasta 6 puntos por persona, tenga los partidos que tenga.
      points += (GAME_POINTS * g.raw) / (3 * g.assigned)
      possible += (GAME_POINTS * g.played) / g.assigned
      played += g.played
      assigned += g.assigned
    }
    return {
      player, played, assigned, won, drawn, lost, points,
      rate: possible ? points / possible : 0,
      eligible: played > 0 && played * 2 >= assigned,
    }
  })
  const key = (r: Row) => (closed ? r.rate : r.points)
  return rows.sort((a, b) =>
    (closed ? Number(b.eligible) - Number(a.eligible) : 0) ||
    (near(key(a), key(b)) ? 0 : key(b) - key(a)) ||
    a.player.name.localeCompare(b.player.name, 'es'))
}

/** Misma posición en la tabla. */
export const sameRank = (a: Row, b: Row, closed: boolean) =>
  closed ? a.eligible === b.eligible && near(a.rate, b.rate) : near(a.points, b.points)

export function outcome(s: Core, closed: boolean, tiebreakWinner: string | null): Outcome {
  const matches = counted(s)
  const undrawn = s.games.filter(g => g.enabled && !matches.some(m => m.game_id === g.id))
  const pending = matches.filter(m => !isPlayed(m)).length
  const any = matches.some(isPlayed)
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
  if (top.length === 1) return { kind: 'champion', player: top[0] }
  const winner = top.find(p => p.id === tiebreakWinner)
  return winner ? { kind: 'champion', player: winner } : { kind: 'tie', players: top }
}

export type NewMatch = Pick<Match, 'game_id' | 'side_a' | 'side_b' | 'position'>

function shuffle<T>(xs: T[], rnd: () => number): T[] {
  const a = [...xs]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/**
 * Sortea lo que falta de un juego, respetando lo ya jugado.
 * Sirve para el sorteo inicial (played = []) y para cuando alguien llega tarde o se va.
 * Todos quedan con la misma cantidad de partidos; si es imposible, algunos juegan de más
 * y cada partido les vale proporcionalmente menos.
 */
export function drawPending(game: Game, players: Player[], played: Match[], rnd = Math.random, answers: Answers = {}): NewMatch[] | null {
  const ids = players.filter(p => p.active).map(p => p.id)
  const voted = hasVotes(game, answers)
  const size = game.team_size, need = size * 2, n = ids.length
  if (n < need) return null

  const done = new Map(ids.map(id => [id, 0]))
  for (const m of played) for (const id of [...m.side_a, ...m.side_b]) {
    if (done.has(id)) done.set(id, done.get(id)! + 1)
  }
  const floor = Math.max(game.rounds, ...done.values())
  const total = (t: number) => ids.reduce((sum, id) => sum + t - done.get(id)!, 0)
  const fits = (left: Map<string, number>) => {
    const sum = [...left.values()].reduce((a, b) => a + b, 0)
    return sum % need === 0 && Math.max(0, ...left.values()) <= sum / need
  }
  // Primero, la menor cantidad pareja para todos.
  let left: Map<string, number> | null = null
  if (total(floor) === 0) return []
  for (let t = floor; t < floor + need && !left; t++) {
    const even = new Map(ids.map(id => [id, t - done.get(id)!]))
    if (fits(even)) left = even
    if (played.length) break // con partidos jugados, mejor sumar pocos extras que una vuelta entera
  }
  // Si no se puede, se agregan partidos extra de a uno a quienes menos tienen por jugar.
  if (!left) {
    left = new Map(ids.map(id => [id, floor - done.get(id)!]))
    while (!fits(left)) {
      const min = Math.min(...left.values())
      const [pick] = shuffle([...left.keys()].filter(id => left!.get(id) === min), rnd)
      left.set(pick, min + 1)
    }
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
  if (voted) return drawVoted(game, players, left, seen0, start, rnd, answers)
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

/**
 * Sorteo con cuestionario: parte de uno al azar y va cambiando personas de lugar mientras mejore.
 * Los cambios nunca tocan cuántos partidos juega cada uno.
 */
function drawVoted(game: Game, players: Player[], left: Map<string, number>, seen0: Map<string, number>, start: number, rnd: () => number, answers: Answers): NewMatch[] {
  const size = game.team_size, need = size * 2
  const group = new Map(size === 2 ? groupsFor(game, players, answers).flatMap((g, i) => g.map(id => [id, i] as const)) : [])
  const key = (x: string, y: string) => [x, y].sort().join()
  const costOf = (slots: string[]) => {
    const seen = new Map(seen0)
    let cost = 0
    const add = (k: string, each: (times: number) => number) => { const n = seen.get(k) ?? 0; cost += each(n); seen.set(k, n + 1) }
    for (let i = 0; i < slots.length; i += need) {
      const m = slots.slice(i, i + need)
      cost += (need - new Set(m).size) * 1000 // nadie dos veces en el mismo partido
      if (size === 2) {
        for (const [x, y] of [[m[0], m[1]], [m[2], m[3]]]) add('p' + key(x, y), n => (group.get(x) === group.get(y) ? n * 0.3 : 40 + n * 5))
        for (const x of m.slice(0, 2)) for (const y of m.slice(2)) add('r' + key(x, y), n => n)
      } else add('r' + key(m[0], m[1]), n => (n ? n * 12 : -affinity(game, answers, m[0], m[1]))) // el pedido cuenta la primera vez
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

/** Azar fijo: el mismo en todos los teléfonos. Solo desempata. */
function hash(text: string) {
  let h = 2166136261
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296
}

/**
 * Parejas de un juego según el cuestionario. Si son impares, queda un grupo de tres que va rotando.
 * Sale todo de las respuestas, así todos ven lo mismo. Si alguien se va o se suma, solo se rearma lo que hace falta.
 */
export function groupsFor(game: Game, players: Player[], answers: Answers): string[][] {
  const active = players.filter(p => p.active).map(p => p.id)
  // Primero con todos los del cuestionario, aunque después se hayan ido: así las demás parejas no cambian.
  const asked = new Set([...Object.keys(answers), ...Object.keys(answers).flatMap(id => chosen(game, answers, id))])
  const first = match(game, players.map(p => p.id).filter(id => asked.has(id)), answers)
  const kept = first.map(g => g.filter(id => active.includes(id)))
  const groups = kept.filter(g => g.length > 1)
  const alone = active.filter(id => !groups.some(g => g.includes(id)))
  if (alone.length === 1) {
    const pair = groups.filter(g => g.length === 2).sort((a, b) => pull(b) - pull(a))[0]
    const trio = groups.find(g => g.length === 3)
    if (trio) groups.push([trio.pop()!, alone[0]])
    else if (pair) pair.push(alone[0])
  } else if (alone.length) {
    // Con un trío de antes y otro nuevo quedarían dos: del primero sale uno y se arma con los sueltos.
    const trio = alone.length % 2 ? groups.find(g => g.length === 3) : undefined
    groups.push(...match(game, trio ? [trio.pop()!, ...alone] : alone, answers))
  }
  return groups
  function pull(g: string[]) { return g.reduce((sum, id) => sum + affinity(game, answers, id, alone[0]), 0) }
}

/** La mejor forma de repartir en parejas (y un trío si son impares), sumando lo que pidió cada uno. */
function match(game: Game, ids: string[], answers: Answers): string[][] {
  if (ids.length < 2) return ids.length ? [ids] : []
  const w = (i: number, j: number) => affinity(game, answers, ids[i], ids[j]) + hash(game.id + [ids[i], ids[j]].sort().join()) * 0.01
  if (ids.length > 14) { // muchos para probar todo: de a una, la pareja que más se pidió
    const rest = new Set(ids.map((_, i) => i)), out: string[][] = []
    const all = ids.flatMap((_, i) => ids.slice(i + 1).map((_, k) => [i, i + 1 + k])).sort((a, b) => w(b[0], b[1]) - w(a[0], a[1]))
    for (const [i, j] of all) if (rest.has(i) && rest.has(j)) { rest.delete(i); rest.delete(j); out.push([ids[i], ids[j]]) }
    for (const i of rest) out[out.length - 1].push(ids[i])
    return out
  }
  const memo = new Map<number, { score: number; groups: number[][] }>()
  const solve = (mask: number): { score: number; groups: number[][] } => {
    if (!mask) return { score: 0, groups: [] }
    const known = memo.get(mask)
    if (known) return known
    const left = ids.map((_, i) => i).filter(i => mask & (1 << i)), [i, ...others] = left
    let best = { score: -Infinity, groups: [] as number[][] }
    const attempt = (g: number[], score: number) => {
      const rest = solve(g.reduce((m, x) => m & ~(1 << x), mask))
      if (rest.score + score > best.score) best = { score: rest.score + score, groups: [g, ...rest.groups] }
    }
    if (left.length > 1) for (const j of others) attempt([i, j], w(i, j))
    // En un trío cada par juega junto la mitad de las veces.
    if (left.length % 2) for (const j of others) for (const k of others) if (j < k) attempt([i, j, k], (w(i, j) + w(i, k) + w(j, k)) / 2)
    memo.set(mask, best)
    return best
  }
  return solve((1 << ids.length) - 1).groups.map(g => g.map(i => ids[i]))
}

/** En qué anda el cuestionario. Si se sortea sin esperarlo, deja de existir. */
export function surveyState(s: Pick<Snapshot, 'tournament' | 'players' | 'matches' | 'games' | 'answered'>): 'joining' | 'open' | 'done' | 'off' {
  const t = s.tournament
  if (t.survey_done_at) return 'done'
  if (t.closed_at || s.matches.length || !s.games.some(g => g.enabled)) return 'off'
  return s.players.filter(p => p.active).length < t.survey_size ? 'joining' : 'open'
}

/** Pares de un juego uno contra uno que se pidieron, del más pedido al menos. */
export function duels(game: Game, players: Player[], answers: Answers) {
  const ids = players.filter(p => p.active).map(p => p.id)
  return ids.flatMap((x, i) => ids.slice(i + 1).map(y => ({
    pair: [x, y], weight: affinity(game, answers, x, y),
    mutual: chosen(game, answers, x).includes(y) && chosen(game, answers, y).includes(x),
  }))).filter(d => d.weight > 0).sort((a, b) => Number(b.mutual) - Number(a.mutual) || b.weight - a.weight)
}

/** Juegos ya sorteados donde falta alguien activo o quedó pendiente alguien que se fue: hay que sortear de nuevo. */
export function needsRedraw(s: Core): Game[] {
  const active = s.players.filter(p => p.active).map(p => p.id)
  return s.games.filter(g => {
    const all = s.matches.filter(m => m.game_id === g.id)
    if (!g.enabled || !all.length || active.length < g.team_size * 2) return false
    const people = (ms: Match[]) => new Set(ms.flatMap(m => [...m.side_a, ...m.side_b]))
    const drawn = people(all)
    return active.some(id => !drawn.has(id)) || [...people(all.filter(m => !isPlayed(m)))].some(id => !active.includes(id))
  })
}

/**
 * Qué jugar ahora. Repasa los resultados en orden para que un partido sugerido siga sugerido hasta que se juegue:
 * si no, cargar un resultado podía cambiar los partidos en curso. Sale todo de los datos, así todos ven lo mismo.
 */
export function nextUp(s: Core): Match[] {
  const played = counted(s).filter(isPlayed)
    .sort((a, b) => (a.played_at ?? '').localeCompare(b.played_at ?? '') || a.position - b.position)
  const waiting = new Set(played.map(m => m.id))
  const step = (keep: Match[]) => suggest({
    ...s, matches: s.matches.map(m => (waiting.has(m.id) ? { ...m, score_a: null, score_b: null } : m)),
  }, keep)
  let now = step([])
  for (const m of played) { waiting.delete(m.id); now = step(now) }
  return now
}

/** Un partido pendiente por juego, sin repetir personas y dando prioridad a quien jugó menos. Los de `keep` se mantienen. */
function suggest(s: Core, keep: Match[]): Match[] {
  const matches = counted(s), load = new Map<string, number>()
  for (const m of matches) if (isPlayed(m)) for (const id of [...m.side_a, ...m.side_b]) load.set(id, (load.get(id) ?? 0) + 1)
  const people = (m: Match) => [...m.side_a, ...m.side_b]
  const weight = (m: Match) => people(m).reduce((sum, id) => sum + (load.get(id) ?? 0), 0) / people(m).length
  const pending = matches.filter(m => !isPlayed(m)).sort((a, b) => weight(a) - weight(b) || a.position - b.position)
  const out = pending.filter(m => keep.some(k => k.id === m.id))
  const busy = new Set(out.flatMap(people))
  // Primero los de parejas: son los más difíciles de armar.
  for (const g of s.games.filter(g => g.enabled).sort((a, b) => b.team_size - a.team_size)) {
    if (out.some(m => m.game_id === g.id)) continue
    const m = pending.find(m => m.game_id === g.id && !people(m).some(id => busy.has(id)))
    if (!m) continue
    out.push(m)
    people(m).forEach(id => busy.add(id))
  }
  return out
}

/** Lo próximo de una persona: `now` si está entre los que se proponen jugar ya. */
export function nextFor(s: Core, playerId: string): { match: Match; now: boolean } | null {
  const mine = (m: Match) => m.side_a.includes(playerId) || m.side_b.includes(playerId)
  const ready = nextUp(s).find(mine)
  if (ready) return { match: ready, now: true }
  const later = counted(s).filter(m => !isPlayed(m) && mine(m)).sort((a, b) => a.position - b.position)[0]
  return later ? { match: later, now: false } : null
}

/** Lee un monto como se escribe acá: 15.000 son quince mil y la coma separa centavos. Null si no se entiende. */
export function parseAmount(text: string): number | null {
  const t = text.replace(/[$\s]/g, '')
  const n = /^[1-9]\d{0,2}(\.\d{3})+(,\d{1,2})?$/.test(t) ? Number(t.replace(/\./g, '').replace(',', '.'))
    : /^\d+([.,]\d{1,2})?$/.test(t) ? Number(t.replace(',', '.')) : 0
  return n > 0 ? n : null
}

export function splitExpenses(expenses: Expense[], payers: number, discount: number) {
  const total = expenses.reduce((sum, e) => sum + Number(e.amount), 0)
  if (!total || payers < 2) return null
  const share = total / payers
  const champion = share * (1 - discount / 100)
  return {
    total, payers, share,
    champion: Math.ceil(champion - 1e-9),
    others: Math.ceil((total - champion) / (payers - 1) - 1e-9),
  }
}
