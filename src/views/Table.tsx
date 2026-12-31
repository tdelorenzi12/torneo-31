import { useState } from 'react'
import { run, supabase } from '../lib/db'
import { DRAW, outcome, ranking, settled, WIN, winPoints } from '../lib/rules'
import { Face, type Mood } from './Face'
import { Confetti } from './Story'
import { Confirm, indexOf, leagueOf, names, num, points, publicLink, Share, type Props } from './shared'

/** Cuánto vale cada partido, con los juegos y los partidos por persona que hay ahora. */
function Points({ s }: Pick<Props, 's'>) {
  const games = s.games.filter(g => g.enabled), perOne = (g: (typeof games)[number]) => leagueOf(s, g) ?? g.rounds, rounds = [...new Set(games.map(perOne))].sort((a, b) => a - b)
  const league = games.some(g => leagueOf(s, g))
  const list = (xs: typeof games) => names(xs.map(g => g.name)), ties = games.filter(g => g.allow_draw)
  // Si no dio justo, a alguien le tocó un partido más que al resto y los suyos valen menos.
  const less = [...new Set(games.flatMap(g => s.players.filter(p => p.active)
    .map(p => winPoints(perOne(g), Math.max(perOne(g), s.matches.filter(m => m.game_id === g.id && [...m.side_a, ...m.side_b].includes(p.id)).length)))))].filter(n => n < WIN)
  return (
    <>
      <p><b>Ganar un partido suma {WIN} punto.</b> Perderlo, 0.{ties.length > 0 && ` En ${list(ties)} se puede empatar: suma ${points(DRAW)} a cada uno.`}</p>
      {games.some(g => g.team_size === 2) && <p>En parejas, los dos que ganan suman {WIN} cada uno.</p>}
      {league && <p>Las parejas son las mismas toda la noche. En cada juego de a dos, cada pareja juega una vez contra cada una de las otras, y gana el torneo una pareja.</p>}
      {rounds.length === 1 && <p>{rounds[0] === 1 ? 'Cada uno juega un partido' : `Cada uno juega ${rounds[0]} partidos`} de cada juego.</p>}
      {rounds.length > 1 && rounds.map(n => <p key={n}><b>{list(games.filter(g => perOne(g) === n))}:</b> {n === 1 ? 'un partido' : `${n} partidos`}, hasta {WIN * n} {WIN * n === 1 ? 'punto' : 'puntos'}.</p>)}
      {less.length > 0 && <p>Si en un juego te toca un partido más que al resto, cada uno de los tuyos vale {less.length === 1 ? points(less[0]) : 'menos'}: ganando todos llegás a lo mismo que los demás.</p>}
    </>
  )
}

export function Table({ s, edit, save, go, mine }: Props) {
  const t = s.tournament, result = outcome(s, !!t.closed_at, t.tiebreak_winner)
  // El porcentaje solo hace falta si se cerró con partidos sin jugar.
  const closed = !!t.closed_at && s.matches.some(m => !settled(m) && s.games.some(g => g.enabled && g.id === m.game_id))
  // Los compañeros de toda la noche van en un solo renglón.
  const rows = ranking(s, closed, t.tiebreak_winner).filter((r, i, all) => !r.mate || all[i - 1]?.player !== r.mate).map(r => ({ ...r, team: r.mate ? [r.player, r.mate] : [r.player] }))
  const called = (team: { name: string }[]) => names(team.map(p => p.name))
  const [challenge, setChallenge] = useState(t.tiebreak_challenge ?? '')
  const started = rows.some(r => r.played)
  const share = async () => {
    const text = [`🏆 ${t.name}`, ...rows.map((r, i) => `${i + 1}º ${called(r.team)}: ${closed ? num(r.rate * 100) + '%' : points(r.points) + (r.points === 1 ? ' pt' : ' pts')}`), publicLink()].join('\n')
    if (navigator.share) navigator.share({ text }).catch(() => {})
    else await save(() => navigator.clipboard.writeText(text), 'Copiado')
  }
  const setTie = (fields: object, done?: string) => save(() => run(supabase.from('tournaments').update(fields).eq('id', t.id)), done)

  const ranked = rows.map(r => ({ ...r, score: closed ? num(r.rate * 100) + '%' : points(r.points), value: closed ? r.rate : r.points }))
  const tied = result.kind === 'tie' ? rows.map(r => r.team).filter(team => result.players.includes(team[0])) : []
  const podium = started && ranked.length >= 3 ? ranked.slice(0, 3) : []
  const rest = ranked.slice(podium.length)
  const best = Math.max(...ranked.map(r => r.value), 0)
  const lastPos = ranked.at(-1)?.pos
  const mood = (r: { pos: number }): Mood => (!started || r.pos <= 3 ? 'happy' : r.pos === lastPos ? 'sad' : 'calm')

  return (
    <>
      {result.kind === 'champion' && (
        <div className="champion">
          <Confetti />
          <div className="faces">{[result.player, ...(result.mate ? [result.mate] : [])].map(p => <Face key={p.id} index={indexOf(s, p.id)} size={result.mate ? 104 : 132} crown />)}</div>
          <h2>¡{result.mate ? 'Ganaron' : 'Ganó'} {called([result.player, ...(result.mate ? [result.mate] : [])])}!</h2>
          <p>{result.mate ? 'Pagan' : 'Paga'} {num(Number(t.discount))}% menos</p>
        </div>
      )}
      {result.kind === 'tie' && (
        <div className="tie stack">
          <h2>¡Empate en la punta!</h2>
          <div className="faces">{result.players.map(p => <Face key={p.id} index={indexOf(s, p.id)} size={56} />)}</div>
          <p>{tied.map(called).join(tied.some(x => x.length > 1) ? ' contra ' : ', ')} definen con una prueba. La elige el resto.</p>
          {edit ? <>
            <label>Prueba o prenda<input maxLength={200} value={challenge} onChange={e => setChallenge(e.target.value)} onBlur={() => challenge !== (t.tiebreak_challenge ?? '') && setTie({ tiebreak_challenge: challenge || null })} placeholder="Ej: flexiones de brazos" /></label>
            <p><b>¿Quién ganó?</b></p>
            <div className="chips wraps">{tied.map(team => <Confirm key={team[0].id} onConfirm={() => setTie({ tiebreak_winner: team[0].id, tiebreak_challenge: challenge || null }, '¡Hay campeón!')}>{called(team)}</Confirm>)}</div>
          </> : t.tiebreak_challenge && <p><b>Prueba:</b> {t.tiebreak_challenge}</p>}
        </div>
      )}
      {podium.length > 0 && (
        <ol className="podium" aria-label="Podio">
          {podium.map((r, i) => (
            <li key={r.player.id} className={`step step-${r.pos} place-${r.pos}`}>
              <span className="faces">{r.team.map((p, j) => <Face key={p.id} index={indexOf(s, p.id)} size={(i ? 72 : 92) / (r.mate ? 1.7 : 1)} crown={r.pos === 1 && !j && result.kind === 'open'} />)}</span>
              <b>{called(r.team)}</b>
              <span className="block"><span className="pos">{r.pos}º</span><span>{r.score}{!closed && (r.points === 1 ? ' pt' : ' pts')}</span><small>jugó {r.played} de {r.assigned}</small></span>
            </li>
          ))}
        </ol>
      )}
      <div className="card">
      {!rows.length && <div className="stack"><p>Todavía no hay jugadores.</p>{edit && <button className="primary" onClick={() => go('invitar')}>Invitar</button>}</div>}
      <ol className="rank">
        {rest.map(r => (
          <li key={r.player.id} className={r.team.some(p => p.id === mine) ? 'mine' : undefined}>
            {started && <span className="pos">{r.pos}º</span>}
            {r.mate ? <span className="duo-up">{r.team.map(p => <Face key={p.id} index={indexOf(s, p.id)} mood={mood(r)} size={34} />)}</span> : <Face index={indexOf(s, r.player.id)} mood={mood(r)} />}
            <span className="grow">
              <span className="row"><b className="grow">{called(r.team)}</b><b>{r.score}{!closed && (r.points === 1 ? ' pt' : ' pts')}</b></span>
              <span className="bar"><span style={{ width: `${best ? (r.value / best) * 100 : 0}%` }} /></span>
              {started && !closed && <small>Jugó {r.played} de {r.assigned}</small>}
              {closed && !r.eligible && <small>No llegó a la mitad de sus partidos</small>}
            </span>
          </li>
        ))}
      </ol>
      <details>
        <summary>Cómo se puntúa</summary>
        <Points s={s} />
        <p>El resultado lo carga cualquiera de los que jugaron y lo confirma el otro lado. Si no coinciden, no suma hasta que lo defina alguien al azar que no jugó ese partido.</p>
        <p>El campeón se define cuando el organizador cierra el torneo. Si quedan partidos sin jugar, gana el mejor rendimiento (puntos logrados sobre posibles) entre quienes jugaron al menos la mitad de sus partidos.</p>
        <p>Con los mismos puntos, va más arriba quien jugó menos partidos. Si jugaron lo mismo, a quien le fue mejor en los partidos entre ellos. Si sigue igual, por orden alfabético.</p>
        <p>Si al cerrar hay empate en la punta, el resto elige una prueba. Quien se va queda afuera.</p>
      </details>
      {rows.length > 0 && <Share label="Compartir las posiciones" onClick={share} />}
      </div>
    </>
  )
}
