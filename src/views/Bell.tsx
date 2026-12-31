import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Album } from '../lib/album'
import { run, supabase } from '../lib/db'
import { inDispute, isPlayed, started } from '../lib/rules'
import type { Ballot, Snapshot } from '../lib/types'
import { gameIcon, Icon, type IconName } from './Icon'
import { openIdeas } from './Votes'
import { notOpen } from './Waiting'
import { Confirm, gameOf, money, nameOf, recall, remember, reviewNote, sentence, useOnce, versus, type Props } from './shared'

/** `to`: qué se abre al tocarla. `own`: lo hizo quien mira, no cuenta como sin leer. `news`: la publicó quien organiza y se puede borrar. */
export type Item = { id: string; at: string; text: string; icon: IconName; to?: string; own?: boolean; news?: boolean }
const newest = (items: Item[]) => items.sort((x, y) => Date.parse(y.at) - Date.parse(x.at))

/** Actividades: resultados y avisos de quien organiza, de lo más nuevo a lo más viejo. Confirmar un resultado lo trae arriba. */
export const activities = (s: Snapshot, edit = false): Item[] => newest([
  ...s.news.map(n => ({ id: n.id, at: n.created_at, text: n.body, icon: 'microfono' as const, news: true, own: edit })),
  ...s.matches.filter(isPlayed).map(m => ({ id: m.id, at: m.review_at ?? m.played_at ?? '', icon: gameIcon(gameOf(s, m)), to: 'partido/' + m.id, own: m.review === 'pending' && !!s.me && m.loaded_by === s.me,
    text: `${gameOf(s, m).name}: ${inDispute(m) ? reviewNote(s, m) : sentence(s, m)}${m.review === 'pending' ? ' (falta confirmar)' : ''}` })),
])

/** Las fotos que una persona subió seguidas son una sola novedad. */
function shots(s: Snapshot, album: Album | null): Item[] {
  const groups: { by: string | null; ids: string[]; at: string; first: number }[] = []
  for (const p of album?.photos ?? []) { // de la más nueva a la más vieja
    const g = groups.find(g => g.by === p.by && g.first - Date.parse(p.at) < 15 * 60000)
    if (g) { g.ids.push(p.id); g.first = Date.parse(p.at) } else groups.push({ by: p.by, ids: [p.id], at: p.at, first: Date.parse(p.at) })
  }
  return groups.filter(g => !g.by || g.by !== s.me).map(({ by, ids, at }) => {
    const what = ids.length === 1 ? 'una foto' : `${ids.length} fotos`
    return { id: ids.at(-1)!, at, icon: 'fotos', to: ids.length === 1 ? 'foto/' + ids[0] : 'galeria', text: by ? `${nameOf(s, by)} subió ${what}` : `Subieron ${what}` }
  })
}

/** Lo que comentaron en una foto propia, o en una donde uno también comentó. Una novedad por foto, con lo último. */
const comments = (s: Snapshot, album: Album | null): Item[] => (album?.photos ?? []).flatMap(p => {
  const all = p.comments ?? [], c = all.findLast(c => c.by !== s.me), own = p.by === s.me
  if (!s.me || !c || !(own || all.some(c => c.by === s.me))) return []
  return [{ id: c.id, at: c.at, icon: 'comentario' as const, to: 'foto/' + p.id, text: `${c.by ? nameOf(s, c.by) : 'Alguien'} comentó ${own ? 'tu foto' : p.by && p.by === c.by ? 'su foto' : p.by ? `la foto de ${nameOf(s, p.by)}` : 'una foto'}: ${c.text}` }]
})

/** Todo lo que pasó, para la campanita: lo mismo que llega como aviso al celular. */
export function novelties(s: Snapshot, album: Album | null, ballot: Ballot | null, edit: boolean): Item[] {
  const t = s.tournament, waiting = notOpen(s), born = Date.parse(t.created_at) + 60000 // los juegos con los que nació el torneo no son novedad
  return newest([
    ...activities(s, edit), ...shots(s, album), ...comments(s, album),
    ...(t.opened_at ? [{ id: 'abrio', at: t.opened_at, icon: 'campana' as const, text: 'Se abrió la app', to: 'hoy', own: edit }] : []),
    ...(t.started_at ? [{ id: 'empezo', at: t.started_at, icon: 'copa' as const, text: '¡Arrancó el torneo!', to: 'partidos', own: edit }] : []),
    ...s.matches.filter(m => started(m) && !isPlayed(m)).map(m => ({ id: m.id, at: m.teams_at!, icon: gameIcon(gameOf(s, m)), text: `Arranca ${gameOf(s, m).name}: ${versus(s, m)}`, to: 'partido/' + m.id })),
    ...s.games.filter(g => g.enabled && g.created_at && Date.parse(g.created_at) > born).map(g => ({ id: g.id, at: g.created_at!, icon: gameIcon(g), text: `Juego nuevo: ${g.name}`, to: waiting ? 'votar' : 'partidos', own: edit })),
    ...(waiting && ballot ? openIdeas(ballot) : []).filter(i => i.at).map(i => {
      const who = i.who ?? (i.by.length === 1 ? i.by[0] : null)
      return { id: i.id, at: i.at!, icon: gameIcon({ name: i.name }), text: who ? `${nameOf(s, who)} propuso ${i.name}` : `Proponen ${i.name}`, to: 'votar', own: who === s.me }
    }),
    // Los pagos, solo a las dos partes.
    ...s.expenses.filter(x => x.kind === 'payment' && s.me && (x.paid_by === s.me || x.shares[s.me])).map(x => ({ id: x.id, at: x.created_at, icon: 'cuentas' as const, to: 'gasto/' + x.id, own: x.created_by === s.me,
      text: x.paid_by === s.me ? `Le pagaste ${money(x.amount)} a ${nameOf(s, Object.keys(x.shares)[0])}` : `${nameOf(s, x.paid_by)} te pagó ${money(x.amount)}` })),
  ])
}

/** Cuántas quedan sin leer en este celular. Con la lista abierta (`open`) se dan por leídas; `since` es hasta dónde se había leído antes de abrirla. */
export function useUnread(slug: string, items: Item[], open: boolean) {
  const key = 'leidas:' + slug, [read, setRead] = useState(() => Number(recall(key)) || 0), [since, setSince] = useState(read)
  const last = items.length ? Date.parse(items[0].at) : 0
  useEffect(() => { if (!open) setSince(read) }, [open, read])
  useEffect(() => { if (open && last > read) { setRead(last); remember(key, String(last)) } }, [open, last, read, key])
  return { unread: open ? 0 : items.filter(x => !x.own && Date.parse(x.at) > read).length, since }
}

export const Bell = ({ unread, go, className = '' }: { unread: number; go: Props['go']; className?: string }) => (
  <button className={`round bell ${className}`} aria-label={unread ? `Notificaciones, ${unread} sin leer` : 'Notificaciones'} onClick={() => go('novedades')}>
    <Icon name="campana" />{unread > 0 && <b aria-hidden="true">{unread > 9 ? '9+' : unread}</b>}
  </button>
)

/** La hora o, si fue otro día, la fecha. */
export function Time({ at }: { at: string }) {
  const d = new Date(at), today = d.toDateString() === new Date().toDateString()
  return <small className="mute">{today ? d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false }) : `${d.getDate()}/${d.getMonth() + 1}`}</small>
}

/** La lista de la campanita. Quien organiza, además, publica avisos. */
export function Notices({ items, since, s, edit, save, go }: Pick<Props, 's' | 'edit' | 'save' | 'go'> & { items: Item[]; since: number }) {
  const [body, setBody] = useState('')
  const [busy, once] = useOnce()
  const start = useRef(since)
  const publish = (e: FormEvent) => {
    e.preventDefault()
    if (body.trim()) once(async () => { if (await save(() => run(supabase.from('news').insert({ tournament_id: s.tournament.id, body: body.trim() })), 'Publicado')) setBody('') })
  }
  return (
    <div className="notices">
      {edit && <form className="line row" onSubmit={publish}><input aria-label="Actividad" maxLength={200} value={body} onChange={e => setBody(e.target.value)} placeholder="Ej: arranca el FIFA" /><button className="primary" disabled={busy}>Publicar</button></form>}
      {!items.length && <p>Todavía no hay novedades.</p>}
      {items.map(n => {
        const fresh = !n.own && Date.parse(n.at) > start.current
        const inside = <><Icon name={n.icon} /><span className="grow">{n.text}</span>{fresh && <i className="dot" role="img" aria-label="Nueva" />}<Time at={n.at} /></>
        const look = `line row${fresh ? ' fresh' : ''}`
        return n.to ? <button key={n.icon + n.id} className={look} onClick={() => go(n.to!)}>{inside}</button>
          : <div key={n.icon + n.id} className={look}>{inside}{edit && n.news && <Confirm onConfirm={() => save(() => run(supabase.from('news').delete().eq('id', n.id)), 'Borrado')}>Borrar</Confirm>}</div>
      })}
    </div>
  )
}
