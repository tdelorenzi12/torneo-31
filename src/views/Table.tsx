import { useState } from 'react'
import { run, supabase } from '../lib/db'
import { outcome, ranking, settled } from '../lib/rules'
import { Face, type Mood } from './Face'
import { Confetti } from './Story'
import { Confirm, indexOf, num, publicLink, Share, type Props } from './shared'

export function Table({ s, edit, save, go, mine }: Props) {
  const t = s.tournament, result = outcome(s, !!t.closed_at, t.tiebreak_winner)
  // El porcentaje solo hace falta si se cerró con partidos sin jugar.
  const closed = !!t.closed_at && s.matches.some(m => !settled(m) && s.games.some(g => g.enabled && g.id === m.game_id))
  const rows = ranking(s, closed, t.tiebreak_winner)
  const [challenge, setChallenge] = useState(t.tiebreak_challenge ?? '')
  const started = rows.some(r => r.played)
  const share = async () => {
    const text = [`🏆 ${t.name}`, ...rows.map((r, i) => `${i + 1}º ${r.player.name}: ${closed ? num(r.rate * 100) + '%' : num(r.points) + ' pts'}`), publicLink()].join('\n')
    if (navigator.share) navigator.share({ text }).catch(() => {})
    else await save(() => navigator.clipboard.writeText(text), 'Copiado')
  }
  const setTie = (fields: object, done?: string) => save(() => run(supabase.from('tournaments').update(fields).eq('id', t.id)), done)

  const ranked = rows.map(r => ({ ...r, score: closed ? num(r.rate * 100) + '%' : num(r.points), value: closed ? r.rate : r.points }))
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
          <Face index={indexOf(s, result.player.id)} size={132} crown />
          <h2>¡Ganó {result.player.name}!</h2>
          <p>Paga {num(Number(t.discount))}% menos</p>
        </div>
      )}
      {result.kind === 'tie' && (
        <div className="tie stack">
          <h2>¡Empate en la punta!</h2>
          <div className="faces">{result.players.map(p => <Face key={p.id} index={indexOf(s, p.id)} size={56} />)}</div>
          <p>{result.players.map(p => p.name).join(', ')} definen con una prueba. La elige el resto.</p>
          {edit ? <>
            <label>Prueba o prenda<input maxLength={200} value={challenge} onChange={e => setChallenge(e.target.value)} onBlur={() => challenge !== (t.tiebreak_challenge ?? '') && setTie({ tiebreak_challenge: challenge || null })} placeholder="Ej: flexiones de brazos" /></label>
            <p><b>¿Quién ganó?</b></p>
            <div className="chips wraps">{result.players.map(p => <Confirm key={p.id} onConfirm={() => setTie({ tiebreak_winner: p.id, tiebreak_challenge: challenge || null }, '¡Hay campeón!')}>{p.name}</Confirm>)}</div>
          </> : t.tiebreak_challenge && <p><b>Prueba:</b> {t.tiebreak_challenge}</p>}
        </div>
      )}
      {podium.length > 0 && (
        <ol className="podium" aria-label="Podio">
          {podium.map((r, i) => (
            <li key={r.player.id} className={`step step-${r.pos} place-${r.pos}`}>
              <Face index={indexOf(s, r.player.id)} size={i ? 72 : 92} crown={r.pos === 1 && result.kind === 'open'} />
              <b>{r.player.name}</b>
              <span className="block"><span className="pos">{r.pos}º</span><span>{r.score}{!closed && ' pts'}</span><small>jugó {r.played} de {r.assigned}</small></span>
            </li>
          ))}
        </ol>
      )}
      <div className="card">
      {!rows.length && <div className="stack"><p>Todavía no hay jugadores.</p>{edit && <button className="primary" onClick={() => go('invitar')}>Invitar</button>}</div>}
      <ol className="rank">
        {rest.map(r => (
          <li key={r.player.id} className={r.player.id === mine ? 'mine' : undefined}>
            {started && <span className="pos">{r.pos}º</span>}
            <Face index={indexOf(s, r.player.id)} mood={mood(r)} />
            <span className="grow">
              <span className="row"><b className="grow">{r.player.name}</b><b>{r.score}{!closed && ' pts'}</b></span>
              <span className="bar"><span style={{ width: `${best ? (r.value / best) * 100 : 0}%` }} /></span>
              {started && !closed && <small>Jugó {r.played} de {r.assigned}</small>}
              {closed && !r.eligible && <small>No llegó a la mitad de sus partidos</small>}
            </span>
          </li>
        ))}
      </ol>
      <details>
        <summary>Cómo se puntúa</summary>
        <p>Ganar 3, empatar 1, perder 0. En parejas suman los dos. Cada juego da hasta 6 puntos por persona, se jueguen los partidos que se jueguen: con dos por persona, ganar uno vale 3. Si no da justo y te toca uno de más, cada uno de los tuyos vale un poco menos.</p>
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
