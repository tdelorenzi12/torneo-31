import { useState, type FormEvent, type ReactNode } from 'react'
import type { Album } from '../lib/album'
import { run, supabase } from '../lib/db'
import { askOf, asksFor, balances, dayOf, inDispute, isGuest, isPlayed, nextFor, nextUp, needsRedraw, outcome, ranking, resultFor, surveyState } from '../lib/rules'
import type { Match, Snapshot } from '../lib/types'
import { Face } from './Face'
import { AlbumCard } from './Gallery'
import { gameIcon, Icon, type IconName } from './Icon'
import { championOf } from './Money'
import { Eve } from './NewYear'
import { VotesCard } from './Votes'
import { notOpen } from './Waiting'
import { missingStep, drawSeen, Seats } from './Story'
import { activeOf, Confirm, facing, gameOf, indexOf, isDrawn, judgeOf, money, names, nameOf, num, peopleOf, redraw, reviewNote, sentence, surveyPending, tint, useOnce, type Props } from './shared'

type All = Props & { join: () => void; album: Album | null }

/** Inicio: arriba, las últimas actividades y Cuentas. Después, lo único que hay que hacer ahora y el día entero como un tablero. */
export function Today(props: All) {
  return <div className="today"><Latest {...props} /><Bills {...props} /><Now {...props} /><Eve {...props} /><Host {...props} /><VotesCard {...props} /><AlbumCard {...props} /><Board {...props} /></div>
}

/** La entrada a Cuentas, con el saldo propio a la vista. */
function Bills({ s, go }: Props) {
  if (isGuest(s)) return null
  const mine = s.me ? balances(s, championOf(s), Number(s.tournament.discount))[s.me] ?? 0 : 0
  const total = s.expenses.reduce((sum, x) => x.kind === 'payment' ? sum : sum + x.amount, 0)
  return (
    <button className="bills row" onClick={() => go('cuentas')}>
      <span className="coin"><Icon name="cuentas" size={34} /></span>
      <span className="grow"><span className="row"><b className="name">Cuentas</b><small>beta</small></span>
        <span>{!s.expenses.length ? 'Cargá lo que compraste' : !s.me ? <>Gastaron <b>{money(total)}</b></> : mine ? <>{mine < 0 ? 'Debés' : 'Te deben'} <b>{money(Math.abs(mine))}</b></> : 'Estás a mano'}</span></span>
      <Icon name="more" />
    </button>
  )
}

function Card({ color = '', title, children, faces, action, onClick, small }: { color?: string; title: string; children?: ReactNode; faces?: ReactNode; action?: string; onClick?: () => void; small?: string }) {
  return (
    <div className={`now ${color}`}>
      {small && <p>{small}</p>}
      <h2>{title}</h2>
      {faces}
      {children}
      {action && <button className="primary" onClick={onClick}>{action}</button>}
    </div>
  )
}

const pts = (n: number) => `${num(n)} ${n === 1 ? 'punto' : 'puntos'}`

function Now(props: All) {
  const { s, edit, mine, go, join } = props
  const t = s.tournament, state = surveyState(s), missing = missingStep(props)
  const result = outcome(s, !!t.closed_at, t.tiebreak_winner)
  if (result.kind === 'champion') return <Card color="tint-4" title={`¡Ganó ${nameOf(s, result.player.id)}!`} faces={<Face index={indexOf(s, result.player.id)} size={130} crown />} action="Ver la tabla final" onClick={() => go('tabla')}><p>Paga {num(Number(t.discount))}% menos.</p></Card>
  if (result.kind === 'tie') return <Card color="tint-4" title="¡Empate en la punta!" faces={<div className="faces">{result.players.map(p => <Face key={p.id} index={indexOf(s, p.id)} size={72} />)}</div>} action="Ver cómo se define" onClick={() => go('tabla')} />
  // Alguien espera tu respuesta: va antes que jugar el próximo.
  const ask = t.closed_at ? undefined : asksFor(s, mine, edit)[0]
  if (ask) {
    const decide = askOf(ask, mine, edit) === 'decide', g = gameOf(s, ask)
    return <Card color={tint(s, g)} small={g.name} title={decide ? 'Te toca definir' : '¿Fue así?'} faces={<div className="faces duo">{peopleOf(ask).map(id => <Face key={id} index={indexOf(s, id)} size={64} />)}</div>} action={decide ? 'Ver qué dice cada uno' : 'Contestar'} onClick={() => go('partido/' + ask.id)}><p className="ask">{decide ? 'No se ponen de acuerdo en el resultado.' : sentence(s, ask)}</p></Card>
  }
  if (missing === 'preguntas') return <Card color="tint-3" title="¿Con quién querés jugar?" faces={<Seats s={s} size={48} />} action="Elegir" onClick={join}><p>Ya están todos. Es una pregunta por juego.</p></Card>
  if (missing === 'foto') return <Card color="tint-3" title="Te falta la foto" faces={<Face index={indexOf(s, mine)} size={110} />} action="Sacarme una selfie" onClick={join} />

  if (mine) {
    if (state === 'joining') {
      const left = t.survey_size - activeOf(s).length
      return <Card color="tint-0" title={left === 1 ? 'Falta una persona' : `Faltan ${left} personas`} faces={<Seats s={s} size={48} />}><p>Cuando estén todos, cada uno elige con quién quiere jugar.</p></Card>
    }
    if (state === 'open') {
      const slow = activeOf(s).filter(p => !s.answered.includes(p.id))
      return <Card color="tint-0" title="Ya elegiste" faces={<div className="faces">{slow.map(p => <Face key={p.id} index={indexOf(s, p.id)} size={56} />)}</div>}><p>{slow.length > 1 ? 'Faltan responder' : 'Falta que responda'} {names(slow.map(p => p.name))}. {notOpen(s) ? 'Los partidos se sortean cuando des la orden de comenzar.' : 'Apenas estén, salen los partidos.'}</p></Card>
    }
    const day = dayOf(s, mine), next = nextFor(s, mine)
    if (state === 'done' && !s.matches.length && notOpen(s)) return <Card color="tint-4" title="¡Está todo listo!" faces={<Seats s={s} size={48} />} action="Comenzar el torneo" onClick={() => go('comienzo')}><p>Ya respondieron todos y te están esperando.</p></Card>
    if (state === 'done' && !s.matches.length) return <Card color="tint-0" title="Sorteando los partidos…" />
    if (state === 'done' && !drawSeen(s) && !day.some(isPlayed)) return <Card color="tint-4" title="¡Salieron los partidos!" faces={<Seats s={s} size={48} />} action="Ver quién juega con quién" onClick={() => go('grupos')} />
    if (next) {
      const g = gameOf(s, next.match), playing = !!next.match.teams_at && next.match.side_a.length > 1
      const shares = nextUp(s).some(m => peopleOf(m).some(id => peopleOf(next.match).includes(id)))
      return (
        <Card color={tint(s, g)} small={playing && next.now ? 'Están jugando' : next.now ? 'Te toca ahora' : 'Después te toca'} title={g.name}
          faces={<div className="faces duo">{peopleOf(next.match).map(id => <Face key={id} index={indexOf(s, id)} size={next.match.side_a.length > 1 ? 66 : 96} />)}</div>}
          action={playing && next.now ? 'Cargar quién ganó' : next.now ? 'Jugar' : 'Ver el partido'} onClick={() => go('partido/' + next.match.id)}>
          <p className="ask">{facing(s, next.match, mine).replace(/^./, c => c.toUpperCase())}</p>
          {!next.now && <p>{shares ? 'Antes hay otro partido con alguno de ustedes.' : `Antes termina otro de ${g.name}.`}</p>}
        </Card>
      )
    }
    if (day.length) {
      const r = ranking(s).find(r => r.player.id === mine)!
      return <Card color="tint-5" title="Jugaste todo" faces={<Face index={indexOf(s, mine)} size={110} crown={r.pos === 1} />} action="Ver la tabla" onClick={() => go('tabla')}><p>Vas {r.pos}º con {pts(r.points)}. El campeón sale cuando se cierre el torneo.</p></Card>
    }
    return <Card color="tint-0" title="Todavía no hay partidos" faces={<Face index={indexOf(s, mine)} size={96} />}><p>Apenas se sorteen, acá vas a ver el tuyo.</p></Card>
  }

  // Quien mira sin jugar.
  const live = nextUp(s), full = activeOf(s).length >= t.survey_size && !activeOf(s).some(p => !p.linked)
  if (missing && !full && !s.matches.some(isPlayed)) return <Card color="tint-3" title="¿Vos también jugás?" faces={<Seats s={s} size={48} />} action="Sumarme" onClick={join}><p>Con tu cuenta elegís con quién jugar y cargás tus resultados.</p></Card>
  if (live.length) return <Card color={tint(s, gameOf(s, live[0]))} small="Para jugar ya" title={gameOf(s, live[0]).name} faces={<div className="faces duo">{peopleOf(live[0]).map(id => <Face key={id} index={indexOf(s, id)} size={64} />)}</div>} action="Ver los partidos" onClick={() => go('partidos')} />
  return <Card color="tint-0" title={s.matches.length ? 'Se jugó todo' : 'Todavía no hay partidos'} faces={<Seats s={s} size={48} />} />
}

/** Lo que tiene que hacer quien organiza, si hay algo. */
function Host({ s, edit, mine, go, save }: Props) {
  if (!edit || s.tournament.closed_at) return null
  const n = activeOf(s).length, undrawn = s.games.filter(g => g.enabled && !isDrawn(s, g)), late = needsRedraw(s), r = outcome(s, false, null)
  const dispute = s.matches.find(m => inDispute(m) && gameOf(s, m).enabled && !askOf(m, mine, edit))
  const [text, action, act]: [string, string, () => void] | [] = surveyState(s) === 'joining' ? [`Van ${n} de ${s.tournament.survey_size}. Mandales su invitación.`, 'Invitar', () => go('invitar')]
    : notOpen(s) ? !mine || surveyState(s) !== 'done' || s.matches.length ? ['Los demás están en la sala de espera hasta que des la orden.', 'Ver', () => go('comienzo')] : []
    : surveyPending(s) || n < 2 ? []
    : dispute ? [`No coinciden en ${gameOf(s, dispute).name}: lo define ${judgeOf(s, dispute)}.`, 'Ver', () => go('partido/' + dispute.id)]
    : undrawn.length ? [`Falta sortear ${names(undrawn.map(g => g.name))}.`, 'Sortear', () => void save(() => redraw(s, undrawn, s.players), 'Sorteado')]
    : late.length ? [`Hay que volver a sortear ${names(late.map(g => g.name))} para que jueguen todos.`, 'Sortear', () => void save(() => redraw(s, late, s.players), 'Sorteado')]
    : r.kind === 'open' && r.allPlayed ? ['¡Se jugó todo! ¿Coronamos al campeón?', 'Cerrar', () => go('cierre')] : []
  return text ? <div className="host row"><b className="grow">{text}</b><button onClick={act}>{action}</button></div> : null
}

type Stop = { key: string; icon: IconName; color: string; title: string; note: string; done: boolean; to?: string }

const RESULT = { won: 'Le ganaste a', lost: 'Perdiste con', drawn: 'Empataste con' }
/** "Le ganaste a Ana 3 a 1", con el puntaje propio primero. */
function told(s: Snapshot, m: Match, me: string) {
  const onA = m.side_a.includes(me), [us, them] = onA ? [m.score_a!, m.score_b!] : [m.score_b!, m.score_a!]
  return `${RESULT[resultFor(m, me)]} ${names((onA ? m.side_b : m.side_a).map(id => nameOf(s, id)))}${us + them > 1 ? `, ${us} a ${them}` : ''}`
}

function stops({ s, mine }: Props): Stop[] {
  const t = s.tournament, state = surveyState(s), games = s.games.filter(g => g.enabled)
  const end: Stop = { key: 'fin', icon: 'corona', color: 'tint-4', title: 'La corona', note: t.closed_at ? 'El torneo terminó' : 'Cuando se juegue todo', done: !!t.closed_at, to: 'tabla' }
  if (!mine) return [...games.map((g): Stop => {
    const all = s.matches.filter(m => m.game_id === g.id), n = all.filter(isPlayed).length
    return { key: g.id, icon: gameIcon(g), color: tint(s, g), title: g.name, note: all.length ? `Van ${n} de ${all.length} partidos` : 'Falta sortear', done: all.length > 0 && n === all.length, to: 'partidos' }
  }), end]
  const survey: Stop[] = state === 'off' ? [] : [{ key: 'elegir', icon: 'corazon', color: 'tint-3', title: 'Elegir con quién', note: state === 'done' ? 'Mirá qué pidió cada uno' : state === 'joining' ? `Cuando sean ${t.survey_size}` : s.answered.includes(mine) ? 'Ya respondiste' : 'Te toca responder', done: state === 'done' || s.answered.includes(mine), to: state === 'done' && s.matches.length ? 'grupos' : undefined }]
  const day = dayOf(s, mine)
  const matches = day.map((m): Stop => {
    const g = gameOf(s, m)
    return { key: m.id, icon: gameIcon(g), color: tint(s, g), title: g.name, note: inDispute(m) ? reviewNote(s, m) : isPlayed(m) ? told(s, m, mine) : facing(s, m, mine).replace(/^./, c => c.toUpperCase()), done: isPlayed(m), to: 'partido/' + m.id }
  })
  const waiting = games.filter(g => !isDrawn(s, g)).map((g): Stop => ({ key: g.id, icon: gameIcon(g), color: tint(s, g), title: g.name, note: 'Falta sortear', done: false }))
  return [{ key: 'alta', icon: 'listo', color: 'tint-5', title: 'Estás adentro', note: `Como ${nameOf(s, mine)}`, done: true, to: 'perfil' }, ...survey, ...matches, ...waiting, end]
}

const ROW = 116

/** El tablero: un camino que va y viene, con tu ficha parada donde estás. */
function Board(props: All) {
  const { s, mine, go } = props
  const result = outcome(s, !!s.tournament.closed_at, s.tournament.tiebreak_winner)
  const list = stops(props), at = list.findIndex(x => !x.done), here = at < 0 ? list.length - 1 : at
  if (list.length < 2) return null
  const x = (i: number) => (i % 2 ? 80 : 20), y = (i: number) => i * ROW + ROW / 2
  const path = (to: number) => Array.from({ length: to }, (_, i) => `C ${x(i)} ${y(i) + 74}, ${x(i + 1)} ${y(i + 1) - 74}, ${x(i + 1)} ${y(i + 1)}`).join(' ')
  return (
    <section className="board">
      <h2>{mine ? 'Tu día' : 'El torneo'}</h2>
      <ol style={{ height: list.length * ROW }}>
        <svg viewBox={`0 0 100 ${list.length * ROW}`} preserveAspectRatio="none" aria-hidden="true">
          <path className="road" d={`M ${x(0)} ${y(0)} ${path(list.length - 1)}`} />
          <path className="walked" d={`M ${x(0)} ${y(0)} ${path(here)}`} />
        </svg>
        {list.map((stop, i) => {
          const body = <>
            <span className="spot">{mine && i === here ? <Face index={indexOf(s, mine)} size={68} crown={result.kind === 'champion' && result.player.id === mine} /> : <Icon name={stop.icon} size={34} />}{stop.done && stop.icon !== 'listo' && i !== here && <span className="tick"><Icon name="listo" size={16} /></span>}</span>
            <span className="says"><b className="name">{stop.title}</b><span>{stop.note}</span></span>
          </>
          const to = stop.to
          return <li key={stop.key} aria-current={i === here ? 'step' : undefined} className={`${stop.color} ${i % 2 ? 'right' : ''} ${stop.done ? 'done' : i === here ? 'here' : 'ahead'}`}>{to ? <button onClick={() => go(to)}>{body}</button> : <div>{body}</div>}</li>
        })}
      </ol>
    </section>
  )
}

/** Actividades: resultados y avisos de quien organiza, de lo más nuevo a lo más viejo. Confirmar un resultado lo trae arriba. */
function feed(s: Snapshot) {
  return [
    ...s.news.map(n => ({ id: n.id, at: n.created_at, text: n.body, own: true })),
    ...s.matches.filter(isPlayed).map(m => ({ id: m.id, at: m.review_at ?? m.played_at ?? '', text: `${gameOf(s, m)?.name}: ${inDispute(m) ? reviewNote(s, m) : sentence(s, m)}${m.review === 'pending' ? ' (falta confirmar)' : ''}`, own: false })),
  ].sort((x, y) => Date.parse(y.at) - Date.parse(x.at))
}
const Time = ({ at }: { at: string }) => <small className="mute">{new Date(at).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })}</small>

function Latest({ s, edit, go }: Props) {
  const items = feed(s)
  if (!items.length && !edit) return null
  return (
    <section className="card">
      <h2>Actividades</h2>
      {!items.length && <p>Todavía no hay ninguna.</p>}
      {items.slice(0, 3).map(n => <div className="line row" key={n.id}><Time at={n.at} /><span className="grow">{n.text}</span></div>)}
      {(items.length > 3 || edit) && <button className="link" onClick={() => go('novedades')}>{edit ? 'Ver todo y publicar' : 'Ver todo'}</button>}
    </section>
  )
}

export function News({ s, edit, save }: Props) {
  const [body, setBody] = useState('')
  const [busy, once] = useOnce()
  const items = feed(s)
  const publish = (e: FormEvent) => {
    e.preventDefault()
    if (body.trim()) once(async () => { if (await save(() => run(supabase.from('news').insert({ tournament_id: s.tournament.id, body: body.trim() })), 'Publicado')) setBody('') })
  }
  return (
    <>
      {edit && <form className="line row" onSubmit={publish}><input aria-label="Actividad" maxLength={200} value={body} onChange={e => setBody(e.target.value)} placeholder="Ej: arranca el FIFA" /><button className="primary" disabled={busy}>Publicar</button></form>}
      {!items.length && <p>Todavía no hay actividades.</p>}
      {items.map(n => (
        <div className="line row" key={n.id}>
          <Time at={n.at} /><span className="grow">{n.text}</span>
          {edit && n.own && <Confirm onConfirm={() => save(() => run(supabase.from('news').delete().eq('id', n.id)), 'Borrado')}>Borrar</Confirm>}
        </div>
      ))}
    </>
  )
}
