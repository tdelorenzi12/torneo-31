import { describe, expect, it } from 'vitest'
import { announced, askOf, asksFor, balances, dayOf, drawGames, drawPending, isPlayed, needsRedraw, needsTeams, newGames, nextFor, nextUp, outcome, owed, parseAmount, ranking, resultFor, settleUp, standings, surveyState } from './rules'
import type { Answers } from './rules'
import type { Expense, Game, Match, Player, Snapshot } from './types'

let seed = 7
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const game = (id: string, team_size: 1 | 2, allow_draw = false): Game =>
  ({ id, name: id, team_size, allow_draw, rounds: 1, enabled: true, note: '', position: 0 })
const GAMES = [game('fifa', 1, true), game('ping', 1), game('ftenis', 2), game('metegol', 2), game('jueguitos', 1)]
const people = (n: number): Player[] => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'J' + i, active: true }))
let uid = 0
const draw = (g: Game, ps: Player[], done: Match[] = []): Match[] =>
  drawPending(g, ps, done, rnd)!.map(m => ({ ...m, id: 'm' + uid++, score_a: null, score_b: null, played_at: null }))
const play = (m: Match, games = GAMES) => {
  const r = rnd()
  if (games.find(g => g.id === m.game_id)!.allow_draw && r < 0.2) [m.score_a, m.score_b] = [1, 1]
  else [m.score_a, m.score_b] = r < 0.6 ? [2, 0] : [0, 2]
}
// Unos pocos sorteos por cantidad de jugadores, reutilizados: lo que varía en cada caso son los resultados.
const pool = new Map<string, Match[]>()
const full = (n: number, variant = 0) => {
  const players = people(n), key = n + '/' + variant
  if (!pool.has(key)) pool.set(key, GAMES.flatMap(g => draw(g, players)))
  return { games: GAMES, players, matches: pool.get(key)!.map(m => ({ ...m })) }
}
const counts = (ps: Player[], ms: Match[]) => ps.map(p => ms.filter(m => [...m.side_a, ...m.side_b].includes(p.id)).length)
const valid = (ms: Match[]) => ms.every(m => new Set([...m.side_a, ...m.side_b]).size === m.side_a.length * 2)

describe('sorteo', () => {
  it('de 4 a 16 jugadores, cada uno juega una vez y solo repiten los que faltan para completar', () => {
    for (let n = 4; n <= 16; n++) for (const g of GAMES) for (let i = 0; i < 5; i++) {
      const ps = people(n), ms = draw(g, ps)
      const need = g.team_size * 2, c = counts(ps, ms)
      expect(ms.length).toBe(Math.ceil(n / need))
      expect(Math.min(...c)).toBe(1)
      expect(Math.max(...c)).toBe(n % need ? 2 : 1)
      expect(valid(ms)).toBe(true)
    }
  })
  it('con 7, el partido de más le toca a alguien distinto en cada juego y nadie repite rival', () => {
    for (let i = 0; i < 50; i++) for (const votes of [{}, { p0: { fifa: ['p1'], ping: ['p1'] } }] as Answers[]) {
      const ps = people(7), games = GAMES.slice(0, 4), all = drawGames(games, ps, [], rnd, votes) as Match[]
      const twice = games.map(g => { const c = counts(ps, all.filter(m => m.game_id === g.id)); return c.indexOf(2) })
      expect(all.length).toBe(4 + 4 + 2 + 2)
      expect(new Set(twice).size).toBe(4)
      for (const g of games.filter(g => g.team_size === 1)) {
        const duels = all.filter(m => m.game_id === g.id).map(m => [...m.side_a, ...m.side_b].sort().join())
        expect(new Set(duels).size).toBe(duels.length)
      }
    }
  })
  it('sortear de nuevo un juego no toca los demás ni lo jugado', () => {
    const s = full(7), done = s.matches.find(m => m.game_id === 'fifa')!
    play(done)
    const next = drawGames([GAMES[0]], s.players, s.matches.filter(m => m === done || m.game_id !== 'fifa'), rnd) as Match[]
    expect(next.every(m => m.game_id === 'fifa')).toBe(true)
    expect(next.length).toBe(3)
    expect(Math.min(...counts(s.players, [done, ...next]))).toBe(1)
  })
  it('avisa si faltan jugadores', () => {
    expect(drawPending(GAMES[2], people(3), [], rnd)).toBeNull()
  })
  it('si alguien llega tarde o se va, conserva lo jugado y todos llegan al mínimo', () => {
    for (let n = 5; n <= 12; n++) for (const g of GAMES) for (let i = 0; i < 20; i++) {
      const ps = people(n), ms = draw(g, ps)
      const done = ms.slice(0, Math.floor(rnd() * (ms.length + 1)))
      done.forEach(m => play(m))
      const now = i % 2 ? [...ps, { id: 'tarde', name: 'Tarde', active: true }] : ps.map((p, k) => (k ? p : { ...p, active: false }))
      const next = draw(g, now, done), all = [...done, ...next]
      expect(valid(next)).toBe(true)
      const c = counts(now.filter(p => p.active), all)
      expect(Math.min(...c)).toBeGreaterThanOrEqual(1)
      expect(next.some(m => [...m.side_a, ...m.side_b].some(id => !now.find(p => p.id === id)!.active))).toBe(false)
    }
  })
})

describe('campeón', () => {
  it('siempre termina en un campeón o en un empate que se puede resolver', () => {
    let ties = 0
    for (let i = 0; i < 1500; i++) {
      const s = full(4 + (i % 9), i % 4)
      s.matches.forEach(m => play(m))
      expect(outcome(s, false, null)).toMatchObject({ kind: 'open', allPlayed: true })
      const o = outcome(s, true, null)
      expect(o.kind).not.toBe('open')
      if (o.kind === 'tie') {
        ties++
        expect(outcome(s, true, o.players[1].id)).toEqual({ kind: 'champion', player: o.players[1] })
        expect(outcome(s, true, 'otro').kind).toBe('tie')
      }
    }
    expect(ties).toBeGreaterThan(0)
  })
  it('cerrado en cualquier momento también se define', () => {
    for (let i = 0; i < 1500; i++) {
      const s = full(4 + (i % 9), i % 4)
      s.matches.filter(() => rnd() < (i % 10) / 10 + 0.02).forEach(m => play(m))
      if (!s.matches.some(isPlayed)) continue
      expect(outcome(s, true, null).kind).not.toBe('open')
      expect(outcome(s, false, null).kind).toBe('open')
    }
  })
  it('no hay campeón si falta sortear un juego, ni siquiera cerrado', () => {
    const s = full(8)
    s.matches = s.matches.filter(m => m.game_id === 'fifa')
    s.matches.forEach(m => play(m))
    expect(outcome(s, false, null).kind).toBe('open')
    expect(outcome(s, true, null).kind).toBe('open')
    s.games = s.games.map(g => ({ ...g, enabled: g.id === 'fifa' }))
    expect(outcome(s, true, null).kind).not.toBe('open')
  })
  it('con cualquier cantidad de juegos, y sumando uno nuevo a mitad del día', () => {
    for (let count = 1; count <= 8; count++) {
      const games = Array.from({ length: count }, (_, i) => game('g' + i, i % 2 ? 2 : 1))
      const players = people(7), matches = games.flatMap(g => draw(g, players))
      matches.forEach(m => play(m, games))
      expect(outcome({ games, players, matches }, true, null).kind).not.toBe('open')
      const extra = game('nuevo', 1), all = [...games, extra]
      expect(outcome({ games: all, players, matches }, true, null)).toMatchObject({ kind: 'open', undrawn: [extra] })
      const more = draw(extra, players)
      more.forEach(m => play(m, all))
      expect(outcome({ games: all, players, matches: [...matches, ...more] }, true, null).kind).not.toBe('open')
    }
  })
  it('quien se fue no puede ganar', () => {
    const s = full(8)
    s.matches.forEach(m => {
      const a = m.side_a.includes('p0');
      [m.score_a, m.score_b] = a ? [2, 0] : [0, 2]
    })
    expect(outcome(s, true, null)).toMatchObject({ kind: 'champion', player: { id: 'p0' } })
    s.players = s.players.map(p => (p.id === 'p0' ? { ...p, active: false } : p))
    const o = outcome(s, true, 'p0')
    expect(o.kind === 'champion' ? o.player.id : o.kind).not.toBe('p0')
  })
  it('al cerrar, quien jugó menos de la mitad no gana aunque tenga 100%', () => {
    const s = full(8)
    const one = s.matches.find(m => m.game_id === 'fifa')!
    const lucky = one.side_a[0]
    for (const m of s.matches) if (m === one || ![...m.side_a, ...m.side_b].includes(lucky)) play(m);
    [one.score_a, one.score_b] = [5, 0]
    expect(standings(s, true).find(r => r.player.id === lucky)!.rate).toBe(1)
    const o = outcome(s, true, null)
    const winners = o.kind === 'champion' ? [o.player] : o.kind === 'tie' ? o.players : []
    expect(winners.length).toBeGreaterThan(0)
    expect(winners.map(p => p.id)).not.toContain(lucky)
  })
})

describe('puntos', () => {
  const uno = (rounds: number, ...results: [number, number][]) => standings({
    games: [{ ...GAMES[0], rounds }], players: people(2),
    matches: results.map(([score_a, score_b]) => ({ id: 'x' + uid++, game_id: 'fifa', side_a: ['p0'], side_b: ['p1'], score_a, score_b, played_at: null, position: 0 })),
  }).find(r => r.player.id === 'p0')!.points
  it('ganar suma 1 y empatar la mitad, tenga el juego uno o dos partidos por persona', () => {
    expect(uno(1, [1, 0])).toBeCloseTo(1)
    expect(uno(1, [1, 1])).toBeCloseTo(0.5)
    expect(uno(2, [1, 0], [0, 1])).toBeCloseTo(1)
    expect(uno(2, [1, 0], [1, 0])).toBeCloseTo(2)
    expect(uno(2, [1, 1], [0, 1])).toBeCloseTo(0.5)
  })
  it('a quien le toca un partido de más, cada uno le vale la mitad', () => {
    expect(uno(1, [1, 0], [0, 1])).toBeCloseTo(0.5)
    expect(uno(1, [1, 0], [1, 0])).toBeCloseTo(1)
  })
  it('subir los partidos de un juego no le baja a nadie lo que ya sumó, tampoco antes de sortear los nuevos', () => {
    expect(uno(2, [1, 0])).toBeCloseTo(1)
  })
  it('ganando todo cualquiera llega al mismo máximo, con 7, 8 o 9 y distintos partidos por persona', () => {
    for (const n of [7, 8, 9]) for (const rounds of [[1, 1, 1, 1, 1], [2, 1, 1, 2, 1]]) {
      const games = GAMES.map((g, i) => ({ ...g, rounds: rounds[i] })), players = people(n)
      const matches = games.flatMap(g => draw(g, players)), max = rounds.reduce((a, b) => a + b, 0)
      for (const { id } of players) {
        const played = matches.map(m => ({ ...m, score_a: m.side_a.includes(id) ? 1 : 0, score_b: m.side_a.includes(id) ? 0 : 1 }))
        const first = standings({ games, players, matches: played }).find(r => r.player.id === id)!
        expect(first.points).toBeCloseTo(max)
        expect(first.rate).toBeCloseTo(1)
      }
    }
  })
})

describe('qué se juega ahora', () => {
  it('propone un partido por juego sin repetir personas', () => {
    const s = full(9)
    const next = nextUp(s)
    const ids = next.flatMap(m => [...m.side_a, ...m.side_b])
    expect(next.length).toBeGreaterThan(1)
    expect(new Set(ids).size).toBe(ids.length)
    expect(new Set(next.map(m => m.game_id)).size).toBe(next.length)
  })
  it('cargar un resultado no cambia los otros partidos sugeridos, y se llega a jugar todo', () => {
    for (let n = 4; n <= 12; n++) {
      const s = full(n)
      let clock = 0, now = nextUp(s)
      while (now.length) {
        const m = now[Math.floor(rnd() * now.length)], others = now.filter(x => x.id !== m.id).map(x => x.id)
        play(m); m.played_at = new Date(++clock * 1000).toISOString()
        s.matches = s.matches.map(x => (x.id === m.id ? m : x))
        now = nextUp(s)
        expect(now.map(x => x.id)).toEqual(expect.arrayContaining(others))
        const ids = now.flatMap(x => [...x.side_a, ...x.side_b])
        expect(new Set(ids).size).toBe(ids.length)
      }
      expect(s.matches.every(isPlayed)).toBe(true)
    }
  })
})

describe('partidos a la vez y pausas', () => {
  const ids = (m: Match) => [...m.side_a, ...m.side_b]
  const GAMES7 = [game('fifa', 2, true), game('ping', 1), game('ftenis', 2), game('metegol', 2), game('dardos', 2)]
  const day = () => {
    const players = people(7)
    return { games: GAMES7, players, matches: (drawGames(GAMES7, players, [], rnd) as Match[]).map((m): Match => ({ ...m, id: 'm' + uid++, score_a: null, score_b: null, played_at: null })) }
  }
  it('mientras cuatro juegan en parejas, propone otro partido para los demás si lo hay', () => {
    for (let i = 0; i < 60; i++) {
      const s = day(), now = nextUp(s)
      const possible = s.matches.some(a => s.matches.some(b => a.game_id !== b.game_id && !ids(a).some(id => ids(b).includes(id))))
      if (possible) expect(now.length).toBe(2)
    }
  })
  it('sortear los equipos fuera de orden pone ese partido al frente, y nadie que está jugando recibe otro', () => {
    let outOfOrder = 0
    for (let i = 0; i < 40; i++) {
      const s = day()
      let clock = 0
      const tick = () => new Date(++clock * 1000).toISOString()
      for (;;) {
        const left = s.matches.filter(m => !isPlayed(m))
        if (!left.length) break
        // Arranca cualquiera en parejas con gente libre, aunque no sea el propuesto.
        const busy = new Set(left.filter(m => m.teams_at).flatMap(ids))
        const start = left.find(m => m.side_a.length === 2 && !m.teams_at && !ids(m).some(id => busy.has(id)) && rnd() < 0.5)
        if (start) { if (!nextUp(s).some(m => m.id === start.id)) outOfOrder++; start.teams_at = tick() }
        const now = nextUp(s), playing = s.matches.filter(m => m.teams_at && !isPlayed(m))
        expect(now.map(m => m.id)).toEqual(expect.arrayContaining(playing.map(m => m.id)))
        expect(new Set(now.flatMap(ids)).size).toBe(now.flatMap(ids).length)
        const m = now[Math.floor(rnd() * now.length)], others = now.filter(x => x.id !== m.id).map(x => x.id)
        play(m, GAMES7); m.played_at = tick()
        expect(nextUp(s).map(x => x.id)).toEqual(expect.arrayContaining(others))
      }
    }
    expect(outOfOrder).toBeGreaterThan(0)
  })
  it('una pausa de horas no cambia lo que sigue', () => {
    const at = (gap: number) => {
      seed = 99
      const s = day()
      const order: string[] = []
      for (let now = nextUp(s), t = 0; now.length; now = nextUp(s)) { const m = now[0]; play(m, GAMES7); m.played_at = new Date(t += gap).toISOString(); order.push(String(s.matches.indexOf(m))) }
      return order
    }
    expect(at(9 * 3600e3)).toEqual(at(60e3))
  })
  it('se calcula rápido aunque sean muchos', () => {
    const s = full(16), t = Date.now()
    s.matches.slice(0, 20).forEach((m, i) => { play(m); m.played_at = new Date((i + 1) * 1000).toISOString() })
    nextUp(s)
    expect(Date.now() - t).toBeLessThan(200)
  })
})

describe('partidos al día con los jugadores', () => {
  it('avisa si falta alguien o quedó alguien que se fue, y se resuelve sorteando', () => {
    const s = full(8)
    expect(needsRedraw(s)).toEqual([])
    const late = { id: 'tarde', name: 'Tarde', active: true }
    const more = { ...s, players: [...s.players, late] }
    expect(needsRedraw(more)).toEqual(GAMES)
    expect(needsRedraw({ ...more, matches: GAMES.flatMap(g => draw(g, more.players)) })).toEqual([])
    expect(needsRedraw({ ...s, players: s.players.map((p, i) => (i ? p : { ...p, active: false })) })).toEqual(GAMES)
    expect(needsRedraw({ ...s, matches: [] })).toEqual([])
  })
})

describe('lo próximo de cada uno', () => {
  it('coincide con lo que se propone jugar ya, y si no, da un partido pendiente propio', () => {
    const s = full(9), ready = nextUp(s)
    for (const p of s.players) {
      const mine = (m: Match) => [...m.side_a, ...m.side_b].includes(p.id)
      const next = nextFor(s, p.id)!
      expect(mine(next.match)).toBe(true)
      expect(isPlayed(next.match)).toBe(false)
      expect(next.now).toBe(ready.some(mine))
    }
  })
  it('no da nada si ya jugó todo', () => {
    const s = full(8)
    s.matches.filter(m => [...m.side_a, ...m.side_b].includes('p0')).forEach(m => play(m))
    expect(nextFor(s, 'p0')).toBeNull()
  })
  it('no cuenta los juegos quitados', () => {
    const s = full(8)
    s.games = s.games.map(g => ({ ...g, enabled: false }))
    expect(nextFor(s, 'p0')).toBeNull()
  })
})

describe('cuentas', () => {
  it('lee los montos como se escriben acá', () => {
    for (const [text, value] of [['15000', 15000], ['15.000', 15000], ['$ 1.250.000', 1250000], ['1500,50', 1500.5], ['15.5', 15.5]] as const) expect(parseAmount(text)).toBe(value)
    for (const text of ['', '0', '-5', 'abc', '15,000', '1.50.000', '0.500']) expect(parseAmount(text)).toBeNull()
  })
  const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0)
  const spent = (id: string, amount: number, paid_by: string, shares: Record<string, number>, kind: Expense['kind'] = 'equal'): Expense =>
    ({ id, concept: id, amount, kind, paid_by, shares, created_by: paid_by, updated_by: null, created_at: '', updated_at: '' })
  const all = (n: number) => Object.fromEntries(people(n).map(p => [p.id, 1]))

  it('divide en partes iguales, por partes y por montos sin perder un peso', () => {
    const r = owed(spent('a', 100, 'p0', all(3)))
    expect(Object.values(r).sort()).toEqual([33, 33, 34])
    expect(owed(spent('a', 900, 'p0', { p0: 2, p1: 1 }, 'parts'))).toEqual({ p0: 600, p1: 300 })
    expect(owed(spent('a', 900, 'p0', { p0: 850, p1: 50 }, 'exact'))).toEqual({ p0: 850, p1: 50 })
    // El peso que sobra no le toca siempre al mismo.
    expect(new Set(['a', 'b', 'c'].map(id => Object.entries(owed(spent(id, 100, 'p0', all(3)))).find(([, n]) => n === 34)![0])).size).toBe(3)
  })
  it('el campeón paga 20% menos en lo que se divide en partes iguales, y el resto pone la diferencia', () => {
    const x = spent('a', 400000, 'p1', all(8)), r = owed(x, 'p0', 20)
    expect(r.p0).toBe(40000)
    expect(sum(r)).toBe(400000)
    expect(Math.max(...Object.values(r)) - r.p1).toBeLessThanOrEqual(1)
    expect(owed({ ...x, shares: { p1: 1, p2: 1 } }, 'p0', 20)).toEqual({ p1: 200000, p2: 200000 })
    expect(owed({ ...x, shares: { p0: 1 } }, 'p0', 20)).toEqual({ p0: 400000 })
    expect(owed(spent('b', 900, 'p1', { p0: 1, p1: 2 }, 'parts'), 'p0', 20)).toEqual({ p0: 300, p1: 600 })
    expect(owed(x, 'p0', 100).p0).toBe(0)
  })
  it('los saldos dan cero, y pagando lo que se propone todos quedan a mano', () => {
    for (let round = 0; round < 400; round++) {
      const n = 2 + Math.floor(rnd() * 11), players = people(n), pick = () => players[Math.floor(rnd() * n)].id
      const expenses = Array.from({ length: Math.floor(rnd() * 25) }, (_, i) => {
        const amount = 1 + Math.floor(rnd() * 10 ** (1 + Math.floor(rnd() * 8))), kind = (['equal', 'parts', 'exact', 'payment'] as const)[Math.floor(rnd() * 4)]
        if (kind === 'payment') { const from = pick(), to = pick(); return from === to ? spent('g' + i, amount, from, { [from]: 1 }) : spent('g' + i, amount, from, { [to]: amount }, kind) }
        const who = players.filter(() => rnd() < 0.7).map(p => p.id); if (!who.length) who.push(pick())
        const shares = kind === 'exact' ? owed(spent('x' + i, amount, 'p0', Object.fromEntries(who.map(id => [id, 1])))) : Object.fromEntries(who.map(id => [id, kind === 'parts' ? 1 + Math.floor(rnd() * 9) : 1]))
        return spent('g' + i, amount, pick(), shares, kind)
      })
      const champion = rnd() < 0.5 ? pick() : '', discount = [0, 20, 12.5, 100][Math.floor(rnd() * 4)]
      for (const x of expenses) { const r = owed(x, champion, discount); expect(sum(r)).toBe(x.amount); for (const v of Object.values(r)) expect(Number.isInteger(v) && v >= 0).toBe(true) }
      const net = balances({ expenses, players }, champion, discount)
      expect(sum(net)).toBe(0)
      const plan = settleUp(net)
      expect(plan.length).toBeLessThan(n)
      const after = balances({ players, expenses: [...expenses, ...plan.map((t, i) => spent('pago' + i, t.amount, t.from, { [t.to]: t.amount }, 'payment'))] }, champion, discount)
      expect(Object.values(after).every(v => v === 0)).toBe(true)
    }
  })
  it('quienes se cancelan justo se pagan entre ellos', () => {
    expect(settleUp({ a: -50, b: -30, c: 30, d: 50 })).toHaveLength(2)
    expect(settleUp({ a: 0 })).toEqual([])
  })
})

describe('cuestionario', () => {
  const PAIR = game('ftenis', 2), SOLO = game('fifa', 1, true)
  const vote = (o: Record<string, string[]>, g = PAIR) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { [g.id]: v }]))
  const everyone = (n: number, g: Game) => vote(Object.fromEntries(people(n).map(p => {
    const others = people(n).map(x => x.id).filter(id => id !== p.id).sort(() => rnd() - 0.5)
    return [p.id, others.slice(0, Math.floor(rnd() * 3))]
  })), g)
  const share = (ms: { side_a: string[]; side_b: string[] }[], x: string, y: string) => ms.filter(m => [x, y].every(id => [...m.side_a, ...m.side_b].includes(id))).length

  it('en parejas, quienes se eligieron comparten algún partido y todos juegan lo mismo que sin votos', () => {
    for (let n = 4; n <= 12; n++) {
      const a = everyone(n, PAIR)
      a.p0 = { [PAIR.id]: ['p1'] }; a.p1 = { [PAIR.id]: ['p0'] }
      const ps = people(n), ms = drawPending(PAIR, ps, [], rnd, a)!.map(m => ({ ...m, id: '', score_a: null, score_b: null, played_at: null }))
      expect(ms.length).toBe(drawPending(PAIR, ps, [], rnd)!.length)
      expect(valid(ms)).toBe(true)
      expect(share(ms, 'p0', 'p1')).toBeGreaterThan(0)
      const c = counts(ps, ms)
      expect(Math.max(...c) - Math.min(...c)).toBeLessThanOrEqual(1)
    }
  })
  it('con 7 en parejas, nadie comparte siempre partido con los mismos', () => {
    const ps = people(7), ms = drawPending(PAIR, ps, [], rnd, everyone(7, PAIR))!
    for (const x of ps) for (const y of ps) if (x.id < y.id) expect(share(ms, x.id, y.id)).toBeLessThanOrEqual(3)
  })
  it('los equipos se sortean solo en parejas y antes de jugar', () => {
    const [two] = draw(PAIR, people(4)), [one] = draw(SOLO, people(4))
    expect(needsTeams(two)).toBe(true)
    expect(needsTeams({ ...two, teams_at: 'x' })).toBe(false)
    expect(needsTeams({ ...two, score_a: 1, score_b: 0 })).toBe(false)
    expect(needsTeams(one)).toBe(false)
  })
  it('uno contra uno da los duelos pedidos y no repite si hay otros', () => {
    const a = vote({ p0: ['p3'], p3: ['p0'], p1: ['p5'], p5: ['p1'] }, SOLO), ps = people(7)
    const ms = drawPending(SOLO, ps, [], rnd, a)!
    const has = (x: string, y: string) => ms.filter(m => [...m.side_a, ...m.side_b].includes(x) && [...m.side_a, ...m.side_b].includes(y)).length
    expect(has('p0', 'p3')).toBe(1)
    expect(has('p1', 'p5')).toBe(1)
    expect(ps.map(p => ms.filter(m => [...m.side_a, ...m.side_b].includes(p.id)).length).sort()).toEqual([1, 1, 1, 1, 1, 1, 2])
  })
  it('avanza de sumarse a responder y a listo', () => {
    const t = { survey_size: 7, survey_done_at: null, closed_at: null } as never as Snapshot['tournament']
    const s = { tournament: t, games: GAMES, players: people(6), matches: [] as Match[], answered: [] }
    expect(surveyState(s)).toBe('joining')
    expect(surveyState({ ...s, players: people(7) })).toBe('open')
    expect(surveyState({ ...s, matches: full(7).matches })).toBe('off')
    expect(surveyState({ ...s, tournament: { ...t, survey_done_at: 'x' }, matches: full(7).matches })).toBe('done')
  })
})

describe('tu día', () => {
  it('cuenta lo jugado en orden, después lo que toca y al final el resto', () => {
    const s = full(7), id = 'p0'
    const total = s.matches.filter(m => [...m.side_a, ...m.side_b].includes(id)).length
    for (let i = 0; i <= total; i++) {
      const day = dayOf(s, id), next = nextFor(s, id)?.match
      expect(new Set(day.map(m => m.id)).size).toBe(total)
      expect(day.map(isPlayed)).toEqual(Array.from({ length: total }, (_, k) => k < i))
      expect(day[i]?.id).toBe(next?.id)
      if (next) { play(next); next.played_at = `2026-12-31T20:0${i}:00Z` }
    }
  })
  it('un juego que no cuenta no aparece', () => {
    const s = full(7), games = s.games.map(g => ({ ...g, enabled: g.id !== 'fifa' }))
    expect(dayOf({ ...s, games }, 'p0').some(m => m.game_id === 'fifa')).toBe(false)
  })
  it('el resultado se lee desde el lado de cada uno', () => {
    const m = { ...full(4).matches[0], side_a: ['p0'], side_b: ['p1'], score_a: 2, score_b: 0 }
    expect([resultFor(m, 'p0'), resultFor(m, 'p1'), resultFor({ ...m, score_b: 2 }, 'p1')]).toEqual(['won', 'lost', 'drawn'])
  })
})

describe('puestos', () => {
  const m = (game_id: string, a: string, b: string, r?: [number, number]): Match =>
    ({ id: 'x' + uid++, game_id, side_a: [a], side_b: [b], score_a: r?.[0] ?? null, score_b: r?.[1] ?? null, played_at: null, position: 0 })
  const order = (n: number, matches: Match[], closed = false, winner: string | null = null) =>
    ranking({ games: GAMES, players: people(n), matches }, closed, winner).map(r => r.player.id)

  it('nadie comparte puesto aunque tengan los mismos puntos', () => {
    const s = { games: GAMES, players: people(4), matches: [m('fifa', 'p0', 'p1', [1, 0]), m('fifa', 'p2', 'p3', [1, 0])] }
    expect(ranking(s).map(r => r.pos)).toEqual([1, 2, 3, 4])
    expect(ranking(s).map(r => r.player.id)).toEqual(['p0', 'p2', 'p1', 'p3'])
  })
  it('con los mismos puntos va primero quien jugó menos', () => {
    expect(order(4, [m('fifa', 'p0', 'p1', [1, 0]), m('ping', 'p0', 'p2', [0, 1]), m('jueguitos', 'p3', 'p1', [1, 0])])).toEqual(['p2', 'p3', 'p0', 'p1'])
  })
  it('con los mismos puntos y partidos, decide lo que jugaron entre ellos', () => {
    expect(order(4, [m('fifa', 'p1', 'p0', [1, 0]), m('ping', 'p0', 'p2', [1, 0]), m('jueguitos', 'p1', 'p3', [0, 1]), m('jueguitos', 'p2', 'p3', [0, 1])])).toEqual(['p3', 'p1', 'p0', 'p2'])
  })
  it('un empate en la punta sigue pidiendo la prueba, y quien la gana queda primero', () => {
    const matches = [m('fifa', 'p0', 'p1', [1, 0]), m('fifa', 'p2', 'p3', [1, 0])]
    const s = { games: GAMES.slice(0, 1), players: people(4), matches }
    expect(outcome(s, true, null).kind).toBe('tie')
    expect(order(4, matches, false, 'p2')[0]).toBe('p2')
    expect(order(4, matches, true, 'p2')[0]).toBe('p2')
  })
})

describe('confirmar resultados', () => {
  const m = (f: Partial<Match>): Match => ({ id: 'x', game_id: 'ping', side_a: ['p0'], side_b: ['p1'], score_a: 1, score_b: 0, played_at: '2026-12-31T18:00:00Z', position: 0, loaded_by: 'p0', ...f })
  const s = (...matches: Match[]) => ({ games: GAMES, players: people(4), matches })
  it('confirma el otro lado, nunca quien lo cargó ni alguien de afuera', () => {
    const x = m({ review: 'pending' })
    expect(['p0', 'p1', 'p2', ''].map(id => askOf(x, id, false))).toEqual([null, 'confirm', null, null])
    const four = m({ game_id: 'metegol', side_a: ['p0', 'p1'], side_b: ['p2', 'p3'], review: 'pending' })
    expect(['p0', 'p1', 'p2', 'p3'].map(id => askOf(four, id, false))).toEqual([null, null, 'confirm', 'confirm'])
    expect(askOf(m({ review: 'ok' }), 'p1', false)).toBe(null)
  })
  it('en una discusión define el tercero; sin nadie, quien organiza', () => {
    const x = m({ review: 'disputed', alt_a: 0, alt_b: 1, referee: 'p2' })
    expect(['p0', 'p1', 'p2'].map(id => askOf(x, id, false))).toEqual([null, null, 'decide'])
    expect(askOf(x, '', true)).toBe(null)
    expect(askOf({ ...x, referee: null }, '', true)).toBe('decide')
    expect(askOf({ ...x, referee: null }, 'p2', false)).toBe(null)
    expect(asksFor(s(m({ id: 'b', review: 'pending', loaded_by: 'p1', review_at: '2' }), m({ id: 'a', review: 'pending', loaded_by: 'p1', review_at: '1' })), 'p0', false).map(m => m.id)).toEqual(['a', 'b'])
  })
  it('se anuncia a todos recién cuando queda firme, una sola vez, y de nuevo si se corrige', () => {
    const told = (before: Partial<Match>, now: Partial<Match>) => announced([m(before)], [m(now)]).length
    const empty = { score_a: null, score_b: null, played_at: null }
    expect(told(empty, { review: 'pending' })).toBe(0)
    expect(told({ review: 'pending' }, { review: 'disputed' })).toBe(0)
    expect(told({ review: 'pending' }, { review: 'ok' })).toBe(1)
    expect(told({ review: 'disputed' }, { review: 'ruled' })).toBe(1)
    expect(told(empty, { review: null })).toBe(1) // lo cargó quien organiza
    expect(told({ review: 'ok' }, { review: 'ok' })).toBe(0)
    expect(told({ review: 'ok' }, { review: null, score_a: 0, score_b: 1 })).toBe(1)
    expect(told({ review: 'ok' }, empty)).toBe(0)
  })
  it('sin confirmar suma; en discusión no suma ni deja todo por jugado', () => {
    const points = (review: Match['review']) => standings(s(m({ review }))).find(r => r.player.id === 'p0')!.points
    expect([points('pending'), points('ok'), points('ruled'), points(null), points('disputed')]).toEqual([1, 1, 1, 1, 0])
    const one = { ...s(m({ review: 'disputed' })), games: [GAMES[1]] }
    expect(outcome(one, false, null)).toMatchObject({ kind: 'open', pending: 1, allPlayed: false })
    expect(nextUp(one)).toEqual([]) // ya se jugó: no se vuelve a proponer
  })
})

describe('juegos que se suman después del cuestionario', () => {
  const t = { opened_at: null, closed_at: null, survey_done_at: 'x' } as Snapshot['tournament']
  const s = { tournament: t, games: GAMES, matches: [], drawn: false, answered: ['p0'], answers: { p0: Object.fromEntries(GAMES.slice(0, 4).map(g => [g.id, []])) } }
  it('falta contestar solo el nuevo, aunque lo demás haya dado igual', () => {
    expect(newGames(s, 'p0').map(g => g.id)).toEqual(['jueguitos'])
    expect(newGames({ ...s, games: [...GAMES.slice(0, 4), { ...GAMES[4], enabled: false }] }, 'p0')).toEqual([])
  })
  it('con la app abierta y sin arrancar todavía se pregunta', () => {
    expect(newGames({ ...s, tournament: { ...t, opened_at: 'x', started_at: null } }, 'p0').map(g => g.id)).toEqual(['jueguitos'])
  })
  it('a quien no contestó, o con el torneo empezado o sorteado, no le falta nada nuevo', () => {
    expect(newGames(s, 'p1')).toEqual([])
    expect(newGames({ ...s, tournament: { ...t, opened_at: 'x', started_at: 'x' } }, 'p0')).toEqual([])
    expect(newGames({ ...s, drawn: true }, 'p0')).toEqual([])
  })
})
