import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { rpc, run, supabase } from '../lib/db'
import type { Ballot, Game, Idea, Snapshot, Vote } from '../lib/types'
import { Face } from './Face'
import { gameIcon, Icon } from './Icon'
import { NewGame } from './Organize'
import { notOpen } from './Waiting'
import { activeOf, Confirm, indexOf, nameOf, names, tint, useOnce, type Props } from './shared'

/** Los votos y las propuestas. Se vuelven a leer cada vez que cambia algo del torneo; mientras se guarda un voto, no, para que no parpadee. */
export function useBallot(s: Snapshot) {
  const [ballot, setBallot] = useState<Ballot | null>(null)
  const saving = useRef(0), turn = useRef(0), slug = s.tournament.slug
  const load = useCallback(async () => {
    const now = ++turn.current
    const { data } = await supabase.rpc('get_votes', { p_slug: slug })
    // Si falla queda lo que había: se vuelve a pedir con la próxima actualización.
    if (data && now === turn.current && !saving.current) setBallot(data as Ballot)
  }, [slug])
  useEffect(() => { load(); return () => { turn.current++ } }, [s, load])
  /** Muestra el cambio enseguida y después lo guarda. */
  const change = async (next: Ballot, action: () => Promise<unknown>) => {
    saving.current++; setBallot(next)
    try { await action() } finally { saving.current--; await load() }
  }
  return { ballot, change }
}

export const votable = (s: Snapshot) => s.games.filter(g => g.enabled)
/** Las que todavía no se decidieron. */
export const openIdeas = (b: Ballot) => b.ideas.filter(i => !i.game && !i.declined)
/** Ya marcó algún juego o pidió uno. */
export const hasVoted = (b: Ballot, id: string) => Object.values(b.games).some(v => v[id]) || b.ideas.some(i => i.by.includes(id))

const VOTES: [Vote, string][] = [['gusta', 'Me gusta'], ['ok', 'Está ok']]

/** Qué juegos quiere cada uno. Quien organiza ve además quién votó qué, y decide si suma las propuestas. */
export function Votes({ s, edit, mine, save }: Props) {
  const { ballot, change } = useBallot(s)
  const [name, setName] = useState('')
  const [adding, setAdding] = useState<Idea | null>(null)
  const [busy, once] = useOnce()
  const box = useRef<HTMLDivElement>(null)
  if (!ballot) return <p role="status">Cargando los votos…</p>
  const t = s.tournament, can = !!mine && notOpen(s) && !t.closed_at, games = votable(s), all = activeOf(s)
  const top = () => box.current?.closest('.scroll')?.scrollTo(0, 0)

  if (adding) return (
    <div className="stack" ref={box}>
      <p>Lo {adding.by.length === 1 ? 'pidió' : 'pidieron'} {names(adding.by.map(id => nameOf(s, id)))}. Elegí cómo se juega.</p>
      <NewGame s={s} save={save} from={adding} onDone={() => setAdding(null)} />
      <button className="link" onClick={() => setAdding(null)}>Cancelar</button>
    </div>
  )

  const vote = (g: Game, v: Vote) => {
    const now = { ...ballot.games[g.id] }, off = now[mine] === v
    if (off) delete now[mine]; else now[mine] = v
    change({ ...ballot, games: { ...ballot.games, [g.id]: now } }, () => save(() => rpc('vote_game', { p_game: g.id, p_vote: off ? null : v }), ''))
  }
  const want = (i: Idea) => {
    const on = !i.by.includes(mine), by = on ? [...i.by, mine] : i.by.filter(x => x !== mine)
    change({ ...ballot, ideas: ballot.ideas.map(x => x.id === i.id ? { ...x, by } : x).filter(x => x.by.length) }, () => save(() => rpc('want_idea', { p_idea: i.id, p_on: on }), ''))
  }
  const propose = (e: FormEvent) => {
    e.preventDefault()
    if (name.trim()) once(async () => { if (await save(() => rpc('propose_game', { p_tournament: t.id, p_name: name.trim() }), '¡Propuesto!')) setName('') })
  }
  const decline = (i: Idea, on: boolean) => save(() => rpc('decide_idea', { p_idea: i.id, p_declined: on }), on ? 'Descartado' : 'Volvió a las propuestas')
  // Uno que ya se había cargado y se sacó: vuelve como estaba.
  const accept = (i: Idea) => i.off
    ? once(() => save(async () => {
        await run(supabase.from('games').update({ enabled: true }).eq('id', i.off!))
        await rpc('decide_idea', { p_idea: i.id, p_declined: false, p_game: i.off })
      }, `${i.name} vuelve al torneo`))
    : (setAdding(i), setTimeout(top))
  const who = (g: Game, v: Vote) => all.filter(p => ballot.games[g.id]?.[p.id] === v)
  const pending = openIdeas(ballot), declined = ballot.ideas.filter(i => !i.game && i.declined), voted = all.filter(p => hasVoted(ballot, p.id))

  return (
    <div className="stack votes" ref={box}>
      {edit && <p><b>{voted.length === all.length ? 'Ya votaron todos.' : `Votaron ${voted.length} de ${all.length}.`}</b>{voted.length > 0 && voted.length < all.length && ` ${all.length - voted.length === 1 ? 'Falta' : 'Faltan'} ${names(all.filter(p => !voted.includes(p)).map(p => p.name))}.`} Quién votó qué lo ves solo vos.</p>}
      {can ? <p>¿Cuáles te gustan y cuáles están ok? Si alguno no te va, dejalo sin marcar.{!edit && ' Lo que votes acá lo ve solo quien organiza.'}</p>
        : !notOpen(s) && <p>La votación terminó cuando empezó el torneo.</p>}
      {games.map(g => (
        <div key={g.id} className={`vote ${tint(s, g)}`} role="group" aria-label={g.name}>
          <span className="row"><Icon name={gameIcon(g)} size={30} /><b className="name grow">{g.name}</b></span>
          {can && <div className="pair">{VOTES.map(([v, label]) => <button key={v} aria-pressed={ballot.games[g.id]?.[mine] === v} onClick={() => vote(g, v)}><Icon name={v === 'gusta' ? 'corazon' : 'listo'} size={20} />{label}</button>)}</div>}
          {edit && (who(g, 'gusta').length + who(g, 'ok').length ? VOTES.map(([v, label]) => who(g, v).length > 0 && <p key={v}><b>{v === 'gusta' ? 'Les gusta' : label} ({who(g, v).length}):</b> {names(who(g, v).map(p => p.name))}</p>) : <p>Todavía no lo votó nadie.</p>)}
        </div>
      ))}

      {(can || pending.length > 0) && <h2>{can ? '¿Falta alguno?' : 'Propuestas'}</h2>}
      {can && <form className="stack" onSubmit={propose}>
        <label>Proponé un juego<input maxLength={40} enterKeyHint="send" autoComplete="off" value={name} onChange={e => setName(e.target.value)} placeholder="Truco, pool, penales…" /></label>
        <button className="primary" disabled={busy || !name.trim()}>Proponer</button>
      </form>}
      {can && pending.length > 0 && <p>Esto {pending.length === 1 ? 'es lo que ya propusieron' : 'ya lo propusieron'}. Si te gusta, sumate.{edit ? '' : ' Después se decide cuáles entran.'}</p>}
      {pending.map(i => (
        <div key={i.id} className="idea" role="group" aria-label={i.name}>
          <span className="row"><Icon name={gameIcon({ name: i.name })} size={30} /><b className="name grow">{i.name}</b></span>
          <span className="row"><small>{i.by.length === 1 ? 'Lo pidió 1' : `Lo pidieron ${i.by.length}`}</small><span className="faces start">{i.by.map(id => <Face key={id} index={indexOf(s, id)} size={34} />)}</span></span>
          {edit && <p>{names(i.by.map(id => nameOf(s, id)))}</p>}
          {can && <button aria-pressed={i.by.includes(mine)} onClick={() => want(i)}>{i.by.includes(mine) ? 'Lo pedí yo' : 'Yo también lo quiero'}</button>}
          {edit && !t.closed_at && <div className="pair"><button className="primary" disabled={busy} onClick={() => accept(i)}>Sumar al torneo</button><Confirm onConfirm={() => decline(i, true)}>Descartar</Confirm></div>}
        </div>
      ))}
      {edit && pending.length > 0 && notOpen(s) && !s.matches.length && <p className="small">Si sumás uno, a quienes ya eligieron con quién jugar les aparece solo la pregunta de ese juego.</p>}
      {declined.length > 0 && (edit ? <>
        <h2>Descartadas</h2>
        {declined.map(i => <div key={i.id} className="line row item"><span className="grow">{i.name}<small className="mute under">{names(i.by.map(id => nameOf(s, id)))}</small></span><button onClick={() => decline(i, false)}>Recuperar</button></div>)}
      </> : <p className="small">Esta vez no {declined.length === 1 ? 'entra' : 'entran'} {names(declined.map(i => i.name))}.</p>)}
    </div>
  )
}

/** En Inicio, para quien organiza y mientras se vota: cómo va. */
export function VotesCard({ s, edit, go }: Props) {
  return edit && notOpen(s) && !s.tournament.closed_at && votable(s).length ? <Going s={s} go={go} /> : null
}
function Going({ s, go }: Pick<Props, 's' | 'go'>) {
  const { ballot } = useBallot(s)
  if (!ballot) return null
  const all = activeOf(s), n = all.filter(p => hasVoted(ballot, p.id)).length, ideas = openIdeas(ballot)
  return <div className="host row"><b className="grow">{n ? `Votaron los juegos ${n} de ${all.length}.` : 'Todavía nadie votó los juegos.'}{ideas.length > 0 && ` Propusieron ${ideas.length > 3 ? `${ideas.length} juegos nuevos` : names(ideas.map(i => i.name))}.`}</b><button onClick={() => go('votar')}>Ver</button></div>
}
