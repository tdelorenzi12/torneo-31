import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent } from 'react'
import { fileOf, photoBlob, removeShot, sendAll, usePhoto, type Album, type Shot } from '../lib/album'
import type { Snapshot } from '../lib/types'
import { Face } from './Face'
import { Icon } from './Icon'
import { Boni } from './Story'
import { Confirm, indexOf, nameOf, useOnce, type Props } from './shared'

type All = Props & { album: Album | null }

const gameName = (s: Snapshot, p: Shot) => s.games.find(g => g.id === p.game)?.name ?? ''
const when = (p: Shot) => new Date(p.at).toLocaleString('es-AR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
/** "Foto de Ana, FIFA, 31 dic, 23:41" */
const label = (s: Snapshot, p: Shot) => ['Foto' + (p.by ? ` de ${nameOf(s, p.by)}` : ''), gameName(s, p), when(p)].filter(Boolean).join(', ')

/** Sacar una con la cámara o elegir varias de las guardadas. */
function Shoot({ s, mine, save, match = null }: Pick<Props, 's' | 'mine' | 'save'> & { match?: string | null }) {
  const [busy, once] = useOnce()
  const [now, setNow] = useState<[at: number, of: number]>([1, 1])
  if (!mine) return null
  const read = (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...e.target.files ?? []]
    e.target.value = '' // así se puede volver a elegir la misma
    if (!files.length) return
    setNow([1, files.length])
    once(() => save(() => sendAll(s.tournament.id, match, files, n => setNow([n, files.length])), files.length > 1 ? `Se sumaron ${files.length} fotos` : '¡Foto sumada!'))
  }
  if (busy) return <p className="shoot sending" role="status">{now[1] > 1 ? `Subiendo ${now[0]} de ${now[1]}…` : 'Subiendo la foto…'}</p>
  return (
    <div className="shoot">
      <label className="pick sun"><Icon name="fotos" />Sacar foto<input type="file" accept="image/*" capture="environment" onChange={read} /></label>
      <label className="pick">Elegir fotos<input type="file" accept="image/*" multiple onChange={read} /></label>
    </div>
  )
}

/** Una miniatura: se baja recién cuando aparece en pantalla. */
function Thumb({ s, p, go }: Pick<Props, 's' | 'go'> & { p: Shot }) {
  const box = useRef<HTMLButtonElement>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { setSeen(true); io.disconnect() } })
    io.observe(box.current!)
    return () => io.disconnect()
  }, [])
  const { url } = usePhoto(fileOf(s.tournament.id, p.id, true), seen)
  return <button ref={box} className="thumb" aria-label={label(s, p)} onClick={() => go('foto/' + p.id)}>{url && <img src={url} alt="" />}</button>
}
const Grid = ({ s, photos, go }: Pick<Props, 's' | 'go'> & { photos: Shot[] }) => <div className="grid">{photos.map(p => <Thumb key={p.id} s={s} p={p} go={go} />)}</div>

/** La galería de la noche. */
export function Gallery({ s, album, mine, save, go }: All) {
  const [only, setOnly] = useState('')
  const all = album?.photos ?? [], games = s.games.filter(g => all.some(p => p.game === g.id))
  // Si se borra la última de un juego, vuelve a mostrar todas.
  const filter = only === 'noche' || games.some(g => g.id === only) ? only : ''
  const photos = !filter ? all : all.filter(p => filter === 'noche' ? !games.some(g => g.id === p.game) : p.game === filter)
  const chip = (id: string, text: string) => <button key={id} aria-pressed={filter === id} onClick={() => setOnly(id)}>{text}</button>
  return (
    <div className="gallery">
      <div className="gallery-top"><Boni /><h2>El 31<br />en fotos</h2></div>
      <Shoot s={s} mine={mine} save={save} />
      {games.length > 0 && <div className="chips start">{chip('', 'Todas')}{all.some(p => !p.game) && chip('noche', 'La noche')}{games.map(g => chip(g.id, g.name))}</div>}
      {album && !all.length && <div className="card stack">
        <h2>Todavía no hay fotos</h2>
        <p>Los partidos, la cena, el brindis: todo lo que quieran recordar del 31. Las ven solo los del torneo.</p>
      </div>}
      {!album && <p className="light" role="status">Cargando las fotos…</p>}
      <Grid s={s} photos={photos} go={go} />
    </div>
  )
}

/** En Hoy: las últimas tres. */
export function NewPhotos({ s, album, go }: Pick<All, 's' | 'album' | 'go'>) {
  if (!album?.photos.length) return null
  return (
    <section className="new-photos">
      <div className="row"><h2 className="grow">Fotos nuevas</h2><button className="link" onClick={() => go('fotos')}>Ver todas</button></div>
      <Grid s={s} photos={album.photos.slice(0, 3)} go={go} />
    </section>
  )
}

/** En la hoja de un partido: sus fotos y cómo sumar otra. */
export function MatchPhotos({ s, album, mine, save, go, match }: All & { match: string }) {
  const photos = album?.photos.filter(p => p.match === match) ?? []
  if (!s.matches.some(m => m.id === match) || (!mine && !photos.length)) return null
  return (
    <div className="under-play stack">
      <h3>{photos.length ? 'Las fotos de este partido' : '¿Le sacamos una foto?'}</h3>
      <Shoot s={s} mine={mine} save={save} match={match} />
      {photos.length > 0 && <Grid s={s} photos={photos} go={go} />}
    </div>
  )
}

function Slide({ s, p, on }: { s: Snapshot; p: Shot; on: boolean }) {
  const small = usePhoto(fileOf(s.tournament.id, p.id, true), on), full = usePhoto(fileOf(s.tournament.id, p.id), on)
  return (
    <div className="slide">
      {full.url ? <img src={full.url} alt={label(s, p)} /> : on && <>
        {small.url && <img src={small.url} alt="" className="soft" />}
        <p role="status">{full.failed ? 'No se pudo bajar. Probamos de nuevo solos.' : 'Cargando…'}</p>
      </>}
    </div>
  )
}

/** Una foto en grande. Se pasa a las otras deslizando. */
export function Viewer({ s, album, id, edit, mine, save, back }: All & { id: string }) {
  // La lista queda como estaba al abrir: si llega una nueva, no se corre la que se está mirando.
  const [ids, setIds] = useState<string[] | null>(null)
  useEffect(() => { if (album && !ids) setIds(album.photos.map(p => p.id)) }, [album, ids])
  const list = (ids ?? []).flatMap(x => album?.photos.find(p => p.id === x) ?? [])
  const box = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState(-1)
  const [busy, once] = useOnce()
  const first = list.findIndex(p => p.id === id), ready = list.length > 0 && at < 0
  useLayoutEffect(() => {
    if (!ready) return
    const i = Math.max(0, first), el = box.current!
    el.scrollLeft = i * el.clientWidth
    setAt(i)
  }, [ready, first])
  const place = useRef(at); place.current = at
  useEffect(() => {
    const el = box.current!, ro = new ResizeObserver(() => { el.scrollLeft = Math.max(0, place.current) * el.clientWidth })
    ro.observe(el); el.focus({ preventScroll: true })
    const press = (e: KeyboardEvent) => {
      if (e.key === 'Escape') back()
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); el.scrollBy({ left: e.key === 'ArrowLeft' ? -el.clientWidth : el.clientWidth }) }
    }
    addEventListener('keydown', press)
    return () => { ro.disconnect(); removeEventListener('keydown', press) }
  }, [back])

  const i = Math.min(Math.max(at, 0), list.length - 1), p = first < 0 && at < 0 ? undefined : list[i]
  const keepIt = (p: Shot) => once(async () => {
    const blob = await photoBlob(fileOf(s.tournament.id, p.id)).catch(() => null)
    if (!blob) return
    const file = new File([blob], `boni-day-${p.at.slice(0, 10)}-${p.id.slice(0, 4)}.jpg`, { type: 'image/jpeg' })
    // En el celular, el menú de compartir es el que deja guardarla en las fotos.
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] }).catch(() => {})
    const a = document.createElement('a')
    a.href = URL.createObjectURL(file); a.download = file.name; a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10000)
  })
  const erase = (p: Shot) => once(async () => { if (await save(() => removeShot(s.tournament.id, p.id), 'Foto borrada') && list.length === 1) back() })
  return (
    <div className="viewer" role="dialog" aria-modal="true" aria-label="Foto">
      <div className="viewer-bar"><button className="round" aria-label="Cerrar" onClick={back}><Icon name="close" size={20} /></button>{p && <p>{i + 1} de {list.length}</p>}</div>
      <div className="slides" ref={box} tabIndex={-1} onScroll={() => { const el = box.current!; if (at >= 0) setAt(Math.round(el.scrollLeft / el.clientWidth)) }}>
        {list.map((x, n) => <Slide key={x.id} s={s} p={x} on={at >= 0 && n === i} />)}
        {album && !p && at < 0 && <p className="slide">Esa foto ya no está.</p>}
      </div>
      {p && <div className="viewer-foot">
        <div className="row">
          {p.by && <Face index={indexOf(s, p.by)} size={44} />}
          <p className="grow"><b>{p.by ? nameOf(s, p.by) : 'Alguien que ya no está'}</b><small className="under">{[gameName(s, p), when(p)].filter(Boolean).join(', ')}</small></p>
        </div>
        <div className="row">
          <button className="grow" disabled={busy} onClick={() => keepIt(p)}>Guardar o compartir</button>
          {(edit || (!!mine && p.by === mine)) && <Confirm key={p.id} disabled={busy} onConfirm={() => erase(p)}>Borrar</Confirm>}
        </div>
      </div>}
    </div>
  )
}
