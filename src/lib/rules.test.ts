import { describe, expect, it } from 'vitest'
import { drawPending, duels, groupsFor, isPlayed, needsRedraw, nextFor, nextUp, outcome, parseAmount, splitExpenses, standings, surveyState } from './rules'
import type { Game, Match, Player, Snapshot } from './types'

let seed = 7
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const game = (id: string, team_size: 1 | 2, allow_draw = false): Game =>
  ({ id, name: id, team_size, allow_draw, rounds: 2, enabled: true, note: '', position: 0 })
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
  it('de 4 a 16 jugadores, todos juegan la misma cantidad y nadie se repite en un partido', () => {
    for (let n = 4; n <= 16; n++) for (const g of GAMES) for (let i = 0; i < 5; i++) {
      const ps = people(n), ms = draw(g, ps)
      expect(new Set(counts(ps, ms)).size).toBe(1)
      expect(valid(ms)).toBe(true)
    }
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
      expect(Math.min(...c)).toBeGreaterThanOrEqual(2)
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
  it('ganar todo da 6 puntos por juego, también con más partidos por persona', () => {
    for (const n of [8, 9]) {
      const s = full(n)
      s.matches.forEach(m => ([m.score_a, m.score_b] = m.side_a.includes('p0') ? [1, 0] : [0, 1]))
      expect(standings(s)[0].player.id).toBe('p0')
      expect(standings(s)[0].points).toBeCloseTo(30)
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
  it('el campeón paga 20% menos y lo recaudado cubre el total', () => {
    const r = splitExpenses([{ id: 'x', concept: 'todo', amount: 400000 }], 8, 20)!
    expect(r.champion).toBe(40000)
    expect(r.others).toBe(51429)
    for (let n = 2; n < 15; n++) {
      const q = splitExpenses([{ id: 'x', concept: 'y', amount: 123457 }], n, 20)!
      expect(q.champion + q.others * (n - 1)).toBeGreaterThanOrEqual(123457)
    }
    expect(splitExpenses([], 8, 20)).toBeNull()
  })
})

describe('cuestionario', () => {
  const PAIR = game('ftenis', 2), SOLO = game('fifa', 1, true)
  const vote = (o: Record<string, string[]>, g = PAIR) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { [g.id]: v }]))
  const everyone = (n: number, g: Game) => vote(Object.fromEntries(people(n).map(p => {
    const others = people(n).map(x => x.id).filter(id => id !== p.id).sort(() => rnd() - 0.5)
    return [p.id, others.slice(0, Math.floor(rnd() * 3))]
  })), g)
  const together = (gs: string[][], x: string, y: string) => gs.some(g => g.includes(x) && g.includes(y))

  it('junta a quienes se eligieron y arma un solo trío si son impares', () => {
    const a = vote({ p0: ['p3'], p3: ['p0'], p1: ['p5'], p5: ['p1', 'p0'], p2: ['p0'], p4: [], p6: ['p2'] })
    const gs = groupsFor(PAIR, people(7), a)
    expect(together(gs, 'p0', 'p3')).toBe(true)
    expect(together(gs, 'p1', 'p5')).toBe(true)
    expect(gs.map(g => g.length).sort()).toEqual([2, 2, 3])
  })
  it('todos quedan en un grupo y siempre da lo mismo, con 2 a 18 jugadores', () => {
    for (let n = 2; n <= 18; n++) {
      const a = everyone(n, PAIR), gs = groupsFor(PAIR, people(n), a)
      expect(gs.flat().sort()).toEqual(people(n).map(p => p.id).sort())
      expect(gs.filter(g => g.length === 3).length).toBe(n % 2)
      expect(gs.every(g => g.length === 2 || g.length === 3)).toBe(true)
      expect(groupsFor(PAIR, people(n), a)).toEqual(gs)
    }
  })
  it('si alguien se va o se suma, sigue habiendo grupos de a dos y como mucho un trío', () => {
    for (let n = 4; n <= 9; n++) for (let gone = 0; gone <= 3 && n - gone >= 2; gone++) for (let late = 0; late <= 3; late++) for (let k = 0; k < 5; k++) {
      const ps = [...people(n).map((p, i) => ({ ...p, active: i >= gone })), ...Array.from({ length: late }, (_, i) => ({ id: 't' + i, name: 'T' + i, active: true }))]
      const gs = groupsFor(PAIR, ps, everyone(n, PAIR)), ids = ps.filter(p => p.active).map(p => p.id)
      expect(gs.flat().sort()).toEqual([...ids].sort())
      expect(gs.every(g => g.length === 2 || g.length === 3)).toBe(true)
      expect(gs.filter(g => g.length === 3).length).toBe(ids.length % 2)
    }
  })
  it('en parejas sortea con esos grupos y todos juegan lo mismo', () => {
    for (let n = 4; n <= 12; n++) {
      const a = everyone(n, PAIR)
      a.p0 = { [PAIR.id]: ['p1'] }
      const ps = people(n), gs = groupsFor(PAIR, ps, a)
      const ms = drawPending(PAIR, ps, [], rnd, a)!.map(m => ({ ...m, id: '', score_a: null, score_b: null, played_at: null }))
      const plain = drawPending(PAIR, ps, [], rnd)!
      expect(ms.length).toBe(plain.length)
      expect(valid(ms)).toBe(true)
      if (![5].includes(n)) for (const m of ms) for (const side of [m.side_a, m.side_b]) expect(together(gs, side[0], side[1])).toBe(true)
    }
  })
  it('uno contra uno da los duelos pedidos y no repite si hay otros', () => {
    const a = vote({ p0: ['p3'], p3: ['p0'], p1: ['p5'], p5: ['p1'] }, SOLO), ps = people(7)
    const ms = drawPending(SOLO, ps, [], rnd, a)!
    const has = (x: string, y: string) => ms.filter(m => [...m.side_a, ...m.side_b].includes(x) && [...m.side_a, ...m.side_b].includes(y)).length
    expect(has('p0', 'p3')).toBe(1)
    expect(has('p1', 'p5')).toBe(1)
    expect(ps.map(p => ms.filter(m => [...m.side_a, ...m.side_b].includes(p.id)).length)).toEqual(Array(7).fill(2))
    expect(duels(SOLO, ps, a).every(d => d.mutual)).toBe(true)
  })
  it('al rehacer lo pendiente conserva lo jugado y los grupos de los demás', () => {
    const a = vote({ p0: ['p1'], p1: ['p0'], p2: ['p3'], p3: ['p2'], p4: ['p5'], p5: ['p4'], p6: [], p7: [] })
    const before = groupsFor(PAIR, people(8), a), after = groupsFor(PAIR, people(8).map(p => ({ ...p, active: p.id !== 'p7' })), a)
    expect(before.length).toBe(4)
    expect(together(after, 'p0', 'p1') && together(after, 'p2', 'p3') && together(after, 'p4', 'p5')).toBe(true)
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
