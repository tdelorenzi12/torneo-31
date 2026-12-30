import { describe, expect, it } from 'vitest'
import type { Answers } from './rules'
import { drawGames, isPlayed, needsRedraw, unplayed } from './rules'
import type { Game, Match, Player } from './types'

// La promesa del torneo: con cualquier formato, cantidad de gente y cambio en el camino, todos juegan todo al menos una vez.
let seed = 31
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const some = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)]
let uid = 0
const newGame = (team_size: 1 | 2): Game => ({ id: 'g' + uid++, name: '', team_size, allow_draw: false, rounds: 1, enabled: true, note: '', position: 0 })
const newPlayer = (): Player => ({ id: 'p' + uid++, name: '', active: true })
const people = (n: number) => Array.from({ length: n }, newPlayer)
const inside = (m: Match) => [...m.side_a, ...m.side_b]

/** Ninguno, algunos o todos contestaron, con hasta dos elegidos por juego. */
const votes = (games: Game[], ps: Player[]): Answers => {
  const how = some([0, 0.5, 1])
  return Object.fromEntries(ps.filter(() => rnd() < how).map(p => [p.id, Object.fromEntries(games.map(g =>
    [g.id, ps.filter(x => x !== p).sort(() => rnd() - 0.5).slice(0, Math.floor(rnd() * 3)).map(x => x.id)]))]))
}
/** Lo mismo que hacen `redraw` y `replace_pending`: lo jugado queda y se sortea el resto de esos juegos. */
const redraw = (all: Match[], games: Game[], ps: Player[], answers: Answers): Match[] => {
  const kept = all.filter(m => isPlayed(m) || !games.some(g => g.id === m.game_id))
  return [...kept, ...drawGames(games, ps, kept, rnd, answers).map(m => ({ ...m, id: 'm' + uid++, score_a: null, score_b: null, played_at: null }) as Match)]
}
/** Qué está mal, o vacío si todos los activos tienen al menos un partido en cada juego que cuenta. */
const wrong = (games: Game[], ps: Player[], all: Match[]) => {
  const active = ps.filter(p => p.active).map(p => p.id), out: string[] = []
  for (const g of games.filter(g => g.enabled && active.length >= g.team_size * 2)) {
    const ms = all.filter(m => m.game_id === g.id)
    for (const id of active) if (!ms.some(m => inside(m).includes(id))) out.push(`${id} no juega ${g.id} (${g.team_size})`)
    for (const m of ms) {
      if (m.side_a.length !== g.team_size || m.side_b.length !== g.team_size) out.push('formato equivocado')
      if (new Set(inside(m)).size !== g.team_size * 2) out.push('alguien repetido en un partido')
      if (!isPlayed(m) && inside(m).some(id => !active.includes(id))) out.push('juega alguien que se fue')
    }
  }
  return out
}

describe('todos juegan todo', () => {
  it('con todas las combinaciones de formato en cinco juegos, de 4 a 16 personas', () => {
    for (let n = 4; n <= 16; n++) for (let mix = 0; mix < 32; mix++) for (let i = 0; i < (n === 7 || n === 8 ? 3 : 1); i++) {
      const games = Array.from({ length: 5 }, (_, k) => newGame(mix >> k & 1 ? 2 : 1)), ps = people(n)
      expect(wrong(games, ps, redraw([], games, ps, votes(games, ps)))).toEqual([])
    }
  }, 60000)

  it('aunque se sumen o quiten juegos y gente con el torneo empezado', () => {
    for (let round = 0; round < 150; round++) {
      const games = Array.from({ length: 1 + Math.floor(rnd() * 5) }, () => newGame(some([1, 2])))
      let ps = people(4 + Math.floor(rnd() * 7))
      const answers = votes(games, ps), log: string[] = []
      let all = redraw([], games, ps, answers)
      for (let i = 0; i < 12; i++) {
        const drawn = games.filter(g => all.some(m => m.game_id === g.id))
        const step = some(['jugar', 'jugar', 'jugar', 'corregir', 'se va', 'vuelve', 'llega', 'juego nuevo', 'quitar juego', 'volver a sumar', 'sortear'])
        log.push(step)
        if (step === 'jugar') { const m = some(all.filter(m => !isPlayed(m))); if (m) all = all.map(x => x === m ? { ...m, score_a: 1, score_b: 0 } : x) }
        if (step === 'corregir') { const m = some(all.filter(isPlayed)); if (m) all = all.map(x => x === m ? { ...m, score_a: null, score_b: null } : x) }
        if (step === 'se va' && ps.filter(p => p.active).length > 4) { const p = some(ps.filter(p => p.active)); ps = ps.map(x => x === p ? { ...p, active: false } : x); all = redraw(all, drawn, ps, answers) }
        if (step === 'vuelve') { const p = some(ps.filter(p => !p.active)); if (p) { ps = ps.map(x => x === p ? { ...p, active: true } : x); all = redraw(all, drawn, ps, answers) } }
        if (step === 'llega') { ps = [...ps, newPlayer()]; all = redraw(all, drawn, ps, answers) }
        if (step === 'juego nuevo') { const g = newGame(some([1, 2])); games.push(g); all = redraw(all, [g], ps, answers) }
        if (step === 'quitar juego') { const g = some(games); g.enabled = false }
        if (step === 'volver a sumar') games.forEach(g => { g.enabled = true })
        if (step === 'sortear') all = redraw(all, [some(games)], ps, answers)
        // Corregir puede revivir un partido de alguien que se fue: la app lo avisa y se arregla sorteando lo que dice.
        const late = needsRedraw({ games, players: ps, matches: all })
        if (step !== 'corregir' && step !== 'volver a sumar') expect(late, log.join()).toEqual([])
        all = redraw(all, late, ps, answers)
        expect(wrong(games, ps, all), log.join()).toEqual([])
      }
    }
  }, 60000)

  it('antes de cerrar dice a quién le falta jugar cada juego, aunque tenga otro partido jugado ahí', () => {
    const [solo, pairs] = [newGame(1), newGame(2)], ps = people(4), [a, b, c, d] = ps
    const match = (g: Game, x: Player[], y: Player[], done: boolean) => ({ id: 'm' + uid++, game_id: g.id, side_a: x.map(p => p.id), side_b: y.map(p => p.id), position: 0, score_a: done ? 1 : null, score_b: done ? 0 : null }) as Match
    const matches = [match(solo, [a], [b], true), match(solo, [a], [c], false), match(solo, [c], [d], false), match(pairs, [a, b], [c, d], true)]
    expect(unplayed({ games: [solo, pairs], players: ps, matches })).toEqual([{ game: solo, players: [c, d] }])
    expect(unplayed({ games: [{ ...solo, enabled: false }, pairs], players: ps, matches })).toEqual([])
    expect(unplayed({ games: [solo, pairs], players: [a, b, { ...c, active: false }, d], matches })).toEqual([{ game: solo, players: [d] }])
  })
})
