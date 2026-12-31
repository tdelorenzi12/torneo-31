import { describe, expect, it } from 'vitest'
import type { Answers } from './rules'
import { balances, drawGames, hasFixedTeams, isPlayed, leagueRounds, needsRedraw, needsTeams, nextUp, outcome, owed, pairsIn, ranking, teamsOf } from './rules'
import type { Expense, Game, Match, Player } from './types'

// Parejas fijas toda la noche: en cada juego, cada pareja juega una vez contra cada una de las otras.
let seed = 5
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
let uid = 0
const newGames = (n: number, rounds: number): Game[] => Array.from({ length: n }, (_, i) => ({ id: 'g' + i, name: '', team_size: 2, allow_draw: false, rounds, enabled: true, note: '', position: i }))
const people = (n: number): Player[] => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'Jugador ' + String.fromCharCode(65 + (i * 5) % n), active: true }))
const real = (ms: ReturnType<typeof drawGames>) => ms.map(m => ({ ...m, id: 'm' + uid++, score_a: null, score_b: null, played_at: null }) as Match)
const votes = (gs: Game[], ps: Player[]): Answers => Object.fromEntries(ps.map(p => [p.id, Object.fromEntries(gs.map(g => [g.id, ps.filter(x => x !== p).sort(() => rnd() - 0.5).slice(0, Math.floor(rnd() * 3)).map(x => x.id)]))]))
const ids = (m: Match) => [...m.side_a, ...m.side_b]
const night = (n = 8, games = 5, answers?: Answers) => {
  const gs = newGames(games, leagueRounds(n)!), players = people(n)
  return { games: gs, players, matches: real(drawGames(gs, players, [], rnd, answers ?? votes(gs, players))) }
}
const play = (m: Match, a: number, b: number, at: number) => { m.score_a = a; m.score_b = b; m.played_at = new Date(1.8e12 + at * 1000).toISOString() }

describe('parejas fijas, todas contra todas', () => {
  it('no falta ni se repite ningún cruce, y la pareja es la misma en todos los juegos', () => {
    for (const n of [4, 6, 8, 8, 8, 8, 10, 12, 14]) {
      const s = night(n), teams = teamsOf(s), t = n / 2
      expect(teams).toHaveLength(t)
      expect(new Set(teams.flat()).size).toBe(n)
      expect(s.matches).toHaveLength(5 * t * (t - 1) / 2)
      const names = teams.map(x => x.map(p => p.id).sort().join())
      for (const g of s.games) {
        const own = s.matches.filter(m => m.game_id === g.id), cross = own.map(m => [m.side_a, m.side_b].map(x => [...x].sort().join()))
        expect(cross.flat().every(x => names.includes(x))).toBe(true)
        expect(new Set(cross.map(x => x.sort().join(' '))).size).toBe(t * (t - 1) / 2)
        expect(new Set(own.map(m => m.position)).size).toBe(own.length)
      }
      expect(s.matches.every(m => hasFixedTeams(m) && !needsTeams(m))).toBe(true)
      expect(needsRedraw(s)).toEqual([])
    }
  })

  it('arma las parejas que se le dan, y si no hay salen al azar: lo que se votó no cuenta', () => {
    const gs = newGames(6, 3), ps = people(8), given = [['p0', 'p5'], ['p7', 'p1'], ['p2', 'p3'], ['p4', 'p6']]
    const key = (ts: string[][]) => ts.map(t => [...t].sort().join()).sort().join(' ')
    const love: Answers = Object.fromEntries(ps.map((p, i) => [p.id, Object.fromEntries(gs.map(g => [g.id, [ps[i ^ 1].id]]))]))
    const drawn = (pairs?: string[][]) => real(drawGames(gs, ps, [], rnd, love, pairs))
    const all = drawn(given)
    expect(all).toHaveLength(36)
    expect(key(teamsOf({ games: gs, players: ps, matches: all }).map(t => t.map(p => p.id)))).toBe(key(given))
    // Volver a sortear todo lo pendiente conserva las parejas.
    expect(key(teamsOf({ games: gs, players: ps, matches: drawn(pairsIn(all)) }).map(t => t.map(p => p.id)))).toBe(key(given))
    const seen = new Set(Array.from({ length: 200 }, () => key(teamsOf({ games: gs, players: ps, matches: drawn() }).map(t => t.map(p => p.id)))))
    expect(seen.size).toBeGreaterThan(50) // hay 105 maneras de armarlas
  })

  it('propone dos partidos a la vez mientras se pueda, sin llamar a nadie dos veces, hasta que se juega todo', () => {
    let alone = 0
    for (let i = 0; i < 40; i++) {
      const s = night()
      for (let at = 0; ; at++) {
        const now = nextUp(s), left = s.matches.filter(m => !isPlayed(m))
        if (!left.length) break
        expect(now.length).toBeGreaterThan(0)
        expect(new Set(now.flatMap(ids)).size).toBe(now.length * 4)
        // Queda una pareja mirando solo si las otras dos ya no tienen nada para jugar entre ellas en un juego libre.
        if (left.some(b => b.game_id !== now[0].game_id && !ids(b).some(x => ids(now[0]).includes(x)))) expect(now).toHaveLength(2)
        if (now.length < 2) alone++
        const m = now[Math.floor(rnd() * now.length)], others = now.filter(x => x !== m).map(x => x.id)
        play(m, rnd() < 0.5 ? 1 : 0, 0, at)
        if (m.score_a === 0) m.score_b = 1
        // El partido que sigue en curso no cambia porque termine otro.
        expect(nextUp(s).map(x => x.id)).toEqual(expect.arrayContaining(others))
      }
    }
    console.log('solos', alone / 40)
    expect(alone / 40).toBeLessThan(10)
  }, 60000)

  it('un juego que se suma después, o volver a sortear lo pendiente, conserva las parejas y no repite cruces', () => {
    const s = night(), before = teamsOf(s).map(t => t.map(p => p.id).sort().join()).sort()
    s.matches.filter(m => m.game_id === 'g0').slice(0, 2).forEach((m, i) => play(m, 1, 0, i))
    const extra = { ...newGames(1, 3)[0], id: 'nuevo' }
    const kept = s.matches.filter(m => isPlayed(m) || m.game_id !== 'g0')
    const next = { ...s, games: [...s.games, extra], matches: [...kept, ...real(drawGames([s.games[0], extra], s.players, kept, rnd))] }
    expect(teamsOf(next).map(t => t.map(p => p.id).sort().join()).sort()).toEqual(before)
    expect(next.matches).toHaveLength(36)
    for (const p of s.players) for (const g of next.games) expect(next.matches.filter(m => m.game_id === g.id && ids(m).includes(p.id))).toHaveLength(3)
  })

  it('los compañeros comparten puesto y gana la pareja; entre dos parejas iguales hay desempate', () => {
    const s = night(), teams = teamsOf(s), of = (x: string) => teams.findIndex(t => t.some(p => p.id === x))
    // Gana siempre la de número más bajo.
    s.matches.forEach((m, i) => play(m, Number(of(m.side_a[0]) < of(m.side_b[0])), Number(of(m.side_a[0]) > of(m.side_b[0])), i))
    const table = ranking(s)
    expect(table.map(r => r.pos)).toEqual([1, 1, 2, 2, 3, 3, 4, 4])
    expect(table.map(r => r.points)).toEqual([15, 15, 10, 10, 5, 5, 0, 0])
    const won = outcome(s, true, null)
    expect(won.kind === 'champion' && [won.player, won.mate].map(p => of(p!.id))).toEqual([0, 0])
    // La segunda le gana a la primera en tres juegos y pierde otros dos con la tercera: quedan 12 a 11, y con uno más, iguales.
    const duel = s.matches.filter(m => [of(m.side_a[0]), of(m.side_b[0])].sort().join() === '0,1')
    duel.slice(0, 3).forEach(m => { [m.score_a, m.score_b] = [m.score_b, m.score_a] })
    const third = s.matches.find(m => [of(m.side_a[0]), of(m.side_b[0])].sort().join() === '1,2')!
    ;[third.score_a, third.score_b] = [third.score_b, third.score_a]
    const tie = outcome(s, true, null)
    expect(tie.kind === 'tie' && tie.players.map(p => of(p.id)).sort()).toEqual([0, 0, 1, 1])
    const settledTie = outcome(s, true, teams[1][1].id)
    expect(settledTie.kind === 'champion' && [settledTie.player, settledTie.mate].map(p => of(p!.id))).toEqual([1, 1])
    expect(ranking(s, false, teams[1][1].id).slice(0, 2).map(r => of(r.player.id))).toEqual([1, 1])
  })

  it('aunque todos empaten, los compañeros van juntos en la tabla', () => {
    const s = night()
    expect(ranking(s).map(r => r.pos)).toEqual([1, 1, 2, 2, 3, 3, 4, 4])
  })

  it('el descuento es para los dos que ganaron, y la cuenta sigue cerrando', () => {
    const x: Expense = { id: 'a', concept: '', amount: 80000, kind: 'equal', paid_by: 'p5', shares: Object.fromEntries(people(8).map(p => [p.id, 1])), created_by: null, updated_by: null, created_at: '', updated_at: '' }
    const r = owed(x, ['p0', 'p1'], 20)
    expect([r.p0, r.p1]).toEqual([8000, 8000])
    expect(Object.values(r).reduce((a, b) => a + b, 0)).toBe(80000)
    expect(Math.max(...Object.values(r))).toBe(10667) // los otros seis ponen los 4000 que faltan
    expect(Object.values(balances({ expenses: [x], players: people(8) }, ['p0', 'p1'], 20)).reduce((a, b) => a + b, 0)).toBe(0)
    expect(owed({ ...x, shares: { p0: 1, p1: 1 } }, ['p0', 'p1'], 20)).toEqual({ p0: 40000, p1: 40000 }) // entre ellos dos no hay a quién pasárselo
    expect(owed({ ...x, shares: { p0: 1, p2: 1 } }, ['p0', 'p1'], 20)).toEqual({ p0: 32000, p2: 48000 })
  })
})
