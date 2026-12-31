import { useCallback, useEffect, useRef, useState } from 'react'
import type { Album } from '../lib/album'
import { announced } from '../lib/rules'
import type { Idea, Snapshot } from '../lib/types'
import { Face } from './Face'
import { openIdeas, useBallot } from './Votes'
import { notOpen } from './Waiting'
import { gameOf, indexOf, nameOf, peopleOf, sentence, tint, versus } from './shared'

type Pop = { key: string; tint: string; faces: string[]; crown?: boolean; /** Arriba, el juego. */ game?: string; text: string; /** Abajo, qué hacer. */ go?: string }
/** Entre un cartel de fotos y el siguiente. Las que llegan en el medio se cuentan juntas. */
const PHOTO_GAP = 60000

/** Carteles de lo que va pasando, para quien tiene la app abierta: una línea y qué ir a ver. Con la app cerrada, lo mismo llega como aviso
 * al celular. Quién lo hizo no lo ve. `hold`: ahora hay otra cosa ahí arriba. */
export function Pops({ s, album, edit, hold }: { s: Snapshot; album: Album | null; edit: boolean; hold: boolean }) {
  const [queue, setQueue] = useState<Pop[]>([])
  // Al volver después de un rato puede haber muchos: se muestran los últimos.
  const add = useCallback((pops: Pop[]) => { if (pops.length) setQueue(q => [...q, ...pops].slice(-3)) }, [])

  const before = useRef(s)
  useEffect(() => {
    const old = before.current
    before.current = s
    if (notOpen(old) && !notOpen(s)) return // recién empieza: hasta ahora no veía nada de esto
    const drawn = s.matches.filter(m => m.teams_at && m.score_a === null && old.matches.some(x => x.id === m.id && !x.teams_at) && !location.hash.includes(m.id))
    add([
      ...(edit ? [] : s.games.filter(g => g.enabled && !old.games.some(x => x.id === g.id))).map(g => ({ key: g.id, tint: tint(s, g), faces: [], text: `Juego nuevo: ${g.name}`, go: notOpen(s) ? 'Andá a votarlo' : 'Andá a verlo' })),
      ...drawn.filter(m => gameOf(s, m)?.enabled).map(m => ({ key: m.id + m.teams_at, tint: tint(s, gameOf(s, m)), faces: [], game: `Arranca ${gameOf(s, m).name}`, text: versus(s, m) })),
      ...announced(old.matches, s.matches).filter(m => gameOf(s, m)?.enabled).map(m => {
        const draw = m.score_a === m.score_b
        return { key: m.id + m.review_at, tint: tint(s, gameOf(s, m)), faces: (draw ? peopleOf(m) : m.score_a! > m.score_b! ? m.side_a : m.side_b).slice(0, 2), crown: !draw, game: gameOf(s, m).name, text: sentence(s, m) }
      }),
    ])
  }, [s, edit, add])

  // Fotos: `known` son las que ya había o ya se anunciaron.
  const known = useRef<Set<string> | null>(null), last = useRef(0), now = useRef(s)
  now.current = s
  useEffect(() => {
    if (!album) { known.current = null; return }
    const seen = known.current ??= new Set(album.photos.map(p => p.id))
    const tell = () => {
      const fresh = album.photos.filter(p => !seen.has(p.id) && p.by !== now.current.me), by = [...new Set(fresh.map(p => p.by))], n = fresh.length
      for (const p of album.photos) seen.add(p.id)
      if (!n) return
      last.current = Date.now()
      const who = by.length === 1 ? by[0] : null
      add([{ key: fresh[0].id, tint: 'tint tint-4', faces: by.filter(x => x !== null).slice(0, 2), go: n === 1 ? 'Andá a verla' : 'Andá a verlas',
        text: who ? `${nameOf(now.current, who)} subió ${n === 1 ? 'una foto' : `${n} fotos`}` : n === 1 ? 'Hay una foto nueva' : `Hay ${n} fotos nuevas` }])
    }
    const t = setTimeout(tell, Math.max(0, last.current + PHOTO_GAP - Date.now()))
    return () => clearTimeout(t)
  }, [album, add])

  const p = queue[0]
  useEffect(() => {
    if (!p || hold) return
    const t = setTimeout(() => setQueue(q => q.slice(1)), 6000)
    return () => clearTimeout(t)
  }, [p, hold])
  return <>
    {notOpen(s) && !s.tournament.closed_at && <Ideas s={s} add={add} />}
    {p && !hold && <div key={p.key} className={`result row ${p.tint}`} role="status">
      {p.faces.length > 0 && <span className="faces">{p.faces.map((id, i) => <Face key={id} index={indexOf(s, id)} size={p.faces.length > 1 ? 44 : 52} crown={p.crown && !i} />)}</span>}
      <span className="grow">{p.game && <small>{p.game}</small>}<b className="name">{p.text}</b>{p.go && <small>{p.go}</small>}</span>
    </div>}
  </>
}

/** Los juegos que se proponen mientras se espera. */
function Ideas({ s, add }: { s: Snapshot; add: (pops: Pop[]) => void }) {
  const { ballot } = useBallot(s)
  const known = useRef<Set<string> | null>(null), now = useRef(s)
  now.current = s
  useEffect(() => {
    if (!ballot) return
    const s = now.current, seen = known.current, open = openIdeas(ballot)
    known.current = new Set([...seen ?? [], ...open.map(i => i.id)])
    if (!seen) return
    const text = (i: Idea) => i.by.length === 1 ? `${nameOf(s, i.by[0])} propuso ${i.name}` : `Proponen ${i.name}`
    add(open.filter(i => !seen.has(i.id) && !i.by.includes(s.me ?? '')).map(i => ({ key: i.id, tint: 'tint tint-1', faces: i.by.slice(0, 2), go: 'Andá a votarlo', text: text(i) })))
  }, [ballot, add])
  return null
}
