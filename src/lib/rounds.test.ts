import { describe, expect, it } from 'vitest'
import type { Answers } from './rules'
import { changeRounds, drawGames, isPlayed, needsRedraw, standings } from './rules'
import type { Game, Match, Player } from './types'

// Cambiar los partidos por persona de un juego, en cualquier momento: los mismos para todos, sin perder lo jugado.
let seed = 77
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const some = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)]
let uid = 0
const newGame = (team_size: 1 | 2, rounds = 1): Game => ({ id: 'g' + uid++, name: '', team_size, allow_draw: false, rounds, enabled: true, note: '', position: 0 })
const people = (n: number): Player[] => Array.from({ length: n }, () => ({ id: 'p' + uid++, name: 'x' + uid, active: true }))
const inside = (m: Pick<Match, 'side_a' | 'side_b'>) => [...m.side_a, ...m.side_b]
const real = (ms: ReturnType<typeof drawGames>) => ms.map(m => ({ ...m, id: 'm' + uid++, score_a: null, score_b: null, played_at: null, teams_at: null }) as Match)
const counts = (g: Game, ps: Player[], ms: Match[]) => ps.filter(p => p.active).map(p => ms.filter(m => m.game_id === g.id && inside(m).includes(p.id)).length)
const votes = (gs: Game[], ps: Player[]): Answers => rnd() < 0.4 ? {} : Object.fromEntries(ps.map(p => [p.id, Object.fromEntries(gs.map(g => [g.id, ps.filter(x => x !== p).sort(() => rnd() - 0.5).slice(0, 2).map(x => x.id)]))]))
let clock = 0
const at = () => new Date(1.8e12 + clock++ * 1000).toISOString()

describe('partidos por persona', () => {
  it('con cualquier cantidad, el sorteo da los mismos para todos y solo sobra lo inevitable', () => {
    for (let n = 4; n <= 12; n++) for (const size of [1, 2] as const) for (let r = 1; r <= 4; r++) {
      const g = newGame(size, r), ps = people(n), ms = real(drawGames([g], ps, [], rnd, votes([g], ps))), c = counts(g, ps, ms)
      expect(ms.length).toBe(Math.ceil(n * r / (size * 2)))
      expect(Math.min(...c)).toBe(r)
      expect(Math.max(...c)).toBeLessThanOrEqual(r + 1)
      expect(ms.every(m => new Set(inside(m)).size === size * 2)).toBe(true)
    }
  }, 60000)

  it('subir con el juego terminado suma lo que falta, y bajar vuelve a dejar lo mismo', () => {
    const g = newGame(1), ps = people(8), played = real(drawGames([g], ps, [], rnd)).map(m => ({ ...m, score_a: 1, score_b: 0, played_at: at() }))
    const up = changeRounds({ games: [g], players: ps, matches: played }, g, 2, {}, rnd)
    expect([up.remove.length, up.add.length]).toEqual([0, 4])
    const g2 = { ...g, rounds: 2 }, ms = [...played, ...real(up.add)]
    expect(counts(g2, ps, ms)).toEqual(Array(8).fill(2))
    expect(new Set(ms.map(m => inside(m).sort().join())).size).toBe(8) // nadie repite rival
    // Quien ganó el primero tenía 6: ahora vale la mitad del juego.
    expect(standings({ games: [g2], players: ps, matches: ms })[0].points).toBe(3)
    const down = changeRounds({ games: [g2], players: ps, matches: ms }, g2, 1, {}, rnd)
    expect(down.add).toEqual([])
    expect(down.remove.map(m => m.id).sort()).toEqual(ms.slice(4).map(m => m.id).sort())
  })

  it('lo jugado y lo empezado quedan siempre, y sin eso de por medio nadie juega de más', () => {
    for (let round = 0; round < 80; round++) {
      let games = Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => newGame(some([1, 2]), some([1, 2, 3])))
      const ps = people(4 + Math.floor(rnd() * 6)), answers = votes(games, ps), log: string[] = []
      let all = real(drawGames(games, ps, [], rnd, answers))
      for (let i = 0; i < 6; i++) {
        for (let k = Math.floor(rnd() * 4); k > 0; k--) {
          const m = some(all.filter(m => !isPlayed(m)))
          if (m) all = all.map(x => x !== m ? x : m.side_a.length > 1 && !m.teams_at ? { ...m, teams_at: at() } : { ...m, score_a: 1, score_b: 0, played_at: at() })
        }
        const g = some(games), want = some([1, 2, 3, 4]), fixed = all.filter(m => isPlayed(m) || m.teams_at)
        log.push(`${g.rounds}>${want}`)
        const before = new Set(all.map(m => m.id))
        const { remove, add } = changeRounds({ games, players: ps, matches: all }, g, want, answers, rnd)
        expect(remove.some(m => fixed.includes(m) || m.game_id !== g.id), log.join()).toBe(false)
        if (want >= g.rounds) expect(remove).toEqual([])
        const next = { ...g, rounds: want }
        games = games.map(x => x === g ? next : x)
        all = [...all.filter(m => !remove.includes(m)), ...real(add)]
        const c = counts(next, ps, all), own = all.filter(m => m.game_id === g.id)
        expect(Math.min(...c), log.join()).toBeGreaterThanOrEqual(want)
        expect(own.every(m => new Set(inside(m)).size === g.team_size * 2 && m.side_a.length === g.team_size)).toBe(true)
        expect(new Set(own.map(m => m.position)).size).toBe(own.length)
        // Solo los partidos inevitables: los que hacen falta desde lo que no se puede tocar. Al subir, desde lo que ya estaba.
        const base = want < g.rounds ? fixed : all.filter(m => before.has(m.id))
        const left = counts(next, ps, base).map(n => Math.max(0, want - n))
        const least = Math.max(...left, Math.ceil(left.reduce((x, y) => x + y, 0) / (g.team_size * 2)))
        expect(own.length, log.join()).toBeLessThanOrEqual(base.filter(m => m.game_id === g.id).length + least)
        if (!base.some(m => m.game_id === g.id)) expect(own.length).toBe(Math.ceil(ps.length * want / (g.team_size * 2)))
        expect(needsRedraw({ games, players: ps, matches: all })).toEqual([])
      }
    }
  }, 60000)

  it('avisa si a alguien le faltan partidos, y sin sortear no hay nada que mover', () => {
    const g = newGame(1), ps = people(4), ms = real(drawGames([g], ps, [], rnd))
    expect(needsRedraw({ games: [{ ...g, rounds: 2 }], players: ps, matches: ms })).toHaveLength(1)
    expect(changeRounds({ games: [g], players: ps, matches: [] }, g, 3)).toEqual({ remove: [], add: [] })
  })
})
