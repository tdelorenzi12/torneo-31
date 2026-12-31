import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { addComment, fileOf, gather, removeComment, removeShot, saveFiles, sendAll, usePhoto, type About, type Album, type Shot } from '../lib/album'
import type { Snapshot } from '../lib/types'
import { Face } from './Face'
import { gameIcon, Icon, type IconName } from './Icon'
import { Boni } from './Story'
import { Time } from './Bell'
import { Confirm, indexOf, nameOf, Share, useOnce, type Props } from './shared'

type All = Props & { album: Album | null }

const gameName = (s: Snapshot, p: Shot) => s.games.find(g => g.id === p.game)?.name ?? ''
const when = (p: Shot) => new Date(p.at).toLocaleString('es-AR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
/** "Foto de Ana, FIFA, 31 dic, 23:41" */
const label = (s: Snapshot, p: Shot) => ['Foto' + (p.by ? ` de ${nameOf(s, p.by)}` : ''), gameName(s, p), when(p)].filter(Boolean).join(', ')

const MAX = 200
/** Escribir un comentario. El campo va siempre arriba, para que no lo tape el teclado. */
function Say({ save, photo, focus, done }: Pick<Props, 'save'> & { photo: string; focus?: boolean; done?: () => void }) {
  const [text, setText] = useState('')
  const [busy, once] = useOnce()
  // Mientras el texto no cambie, reintentar manda el mismo: si el primero había llegado, no se repite.
  const id = useRef('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (text.trim()) once(async () => { if (await save(() => addComment(id.current ||= crypto.randomUUID(), photo, text), '')) { id.current = ''; setText(''); done?.() } })
  }
  return <form className="say row" onSubmit={submit}><input aria-label="Tu comentario" placeholder="Escribí un comentario" maxLength={MAX} enterKeyHint="send" autoComplete="off" autoFocus={focus} readOnly={busy} value={text} onChange={e => { id.current = ''; setText(e.target.value) }} /><button className="primary" disabled={busy || !text.trim()}>Enviar</button></form>
}

/** Recién subida: verla y, si quiere, ponerle un comentario. */
function Fresh({ s, save, photo, done }: Pick<Props, 's' | 'save'> & { photo: string; done: () => void }) {
  const { url } = usePhoto(fileOf(s.tournament.id, photo, true), true)
  return (
    <div className="fresh-shot">
      <div className="row">{url && <img src={url} alt="La foto que subiste" />}<h3 className="grow">¿Le ponés un comentario?</h3></div>
      <Say save={save} photo={photo} done={done} />
      <button type="button" className="link" onClick={done}>Ahora no</button>
    </div>
  )
}

/** Sacar una con la cámara o elegir varias de las guardadas. `done`: ya están todas; si fue una sola, cuál. */
function Shoot({ s, save, about, done }: Pick<Props, 's' | 'save'> & { about: About; done: (one?: string) => void }) {
  const [busy, once] = useOnce()
  const [now, setNow] = useState<[at: number, of: number]>([1, 1])
  const read = (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...e.target.files ?? []]
    e.target.value = '' // así se puede volver a elegir la misma
    if (!files.length) return
    setNow([1, files.length])
    let ids: string[] = []
    once(async () => { if (await save(async () => { ids = await sendAll(s.tournament.id, about, files, n => setNow([n, files.length])) }, files.length > 1 ? `Se sumaron ${files.length} fotos` : '¡Foto sumada!')) done(ids.length === 1 ? ids[0] : undefined) })
  }
  if (busy) return <p className="shoot sending" role="status">{now[1] > 1 ? `Subiendo ${now[0]} de ${now[1]}…` : 'Subiendo la foto…'}</p>
  return (
    <div className="shoot">
      <label className="pick sun"><Icon name="fotos" />Sacar foto<input type="file" accept="image/*" capture="environment" onChange={read} /></label>
      <label className="pick">Elegir fotos<input type="file" accept="image/*" multiple onChange={read} /></label>
    </div>
  )
}

const NIGHT = 'noche'

/** Lo que abre la cámara: de qué es la foto y cómo sumarla. `game`: el que se estaba mirando en el álbum. */
export function AddPhoto({ s, save, back, game }: Props & { game: string }) {
  const games = s.games.filter(g => g.enabled)
  const [pick, setPick] = useState(games.some(g => g.id === game) ? game : NIGHT)
  // Si se cerró la hoja mientras subía, no hay nada que cerrar.
  const open = useRef(true)
  useEffect(() => { open.current = true; return () => { open.current = false } }, [])
  const [fresh, setFresh] = useState('')
  if (fresh) return <div className="add"><h2>¡Foto sumada!</h2><Fresh s={s} save={save} photo={fresh} done={() => { if (open.current) back() }} /></div>
  const option = (id: string, text: string, icon: IconName) => <button key={id} type="button" aria-pressed={pick === id} onClick={() => setPick(id)}><Icon name={icon} size={26} />{text}</button>
  return (
    <div className="add">
      <h2>¿De qué es la foto?</h2>
      <div className="about">{option(NIGHT, 'La noche', 'copas')}{games.map(g => option(g.id, g.name, gameIcon(g)))}</div>
      <Shoot s={s} save={save} about={pick === NIGHT ? {} : { game: pick }} done={one => { if (!open.current) return; if (one) setFresh(one); else back() }} />
    </div>
  )
}

/** Una miniatura: se baja recién cuando aparece en pantalla. */
function useThumb(s: Snapshot, p: Shot) {
  const box = useRef<HTMLButtonElement>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { setSeen(true); io.disconnect() } })
    io.observe(box.current!)
    return () => io.disconnect()
  }, [])
  return { box, url: usePhoto(fileOf(s.tournament.id, p.id, true), seen).url }
}

function Thumb({ s, p, open }: { s: Snapshot; p: Shot; open: (to: string) => void }) {
  const { box, url } = useThumb(s, p)
  const n = p.comments?.length ?? 0
  return <button ref={box} className="thumb" aria-label={label(s, p) + (n ? `, ${said(n)}` : '')} onClick={() => open('foto/' + p.id)}>{url && <img src={url} alt="" />}{n > 0 && <span className="said" aria-hidden="true"><Icon name="comentario" size={14} />{n}</span>}</button>
}

const said = (n: number) => `${n} ${n === 1 ? 'comentario' : 'comentarios'}`
const count = (n: number) => `${n} ${n === 1 ? 'foto' : 'fotos'}`

/** En Hoy: la tapa del álbum. */
export function AlbumCard({ album, go }: Pick<All, 'album' | 'go'>) {
  const n = album?.photos.length ?? 0
  return (
    <button className="album-card with-boni" onClick={() => go('galeria')}>
      <Boni />
      <h2>El álbum<br />del 31</h2>
      <span>{n ? count(n) : 'Sumá la primera foto'}</span>
      <span className="open">Abrir</span>
    </button>
  )
}

type Over = { /** Abre algo encima, y lo de abajo queda como estaba. */ above: (to: string) => void }

/** La noche y cada juego, con sus fotos. */
const momentsOf = (s: Snapshot, album: Album | null): { id: string; name: string; icon: IconName; photos: Shot[] }[] => [
  { id: NIGHT, name: 'La noche', icon: 'copas', photos: (album?.photos ?? []).filter(p => !s.games.some(g => g.id === p.game)) },
  ...s.games.map(g => ({ id: g.id, name: g.name, icon: gameIcon(g), photos: (album?.photos ?? []).filter(p => p.game === g.id) })),
]

const Empty = () => <div className="card stack">
  <h2>Todavía no hay fotos</h2>
  <p>Los partidos, la cena, el brindis: todo lo que quieran recordar del 31. Las ven solo los del torneo.</p>
</div>

const SOME = 6

/** La sección Galería: la noche y cada juego, con las últimas de cada uno. */
export function Gallery({ s, album, go, above }: All & Over) {
  const some = momentsOf(s, album).filter(m => m.photos.length)
  return (
    <div className="gallery">
      <div className="album-card cover with-boni"><Boni /><h2>El álbum<br />del 31</h2>{!!album?.photos.length && <><span>{count(album.photos.length)}</span><button className="open row" onClick={() => go('elegir')}><Icon name="descargar" size={20} />Descargar</button></>}</div>
      <div className="moments">
        {!album ? <p role="status">Cargando las fotos…</p> : !some.length ? <Empty /> : some.map(m => (
          <section key={m.id} aria-label={m.name}>
            <div className="row"><Icon name={m.icon} /><h2 className="grow">{m.name}</h2>{m.photos.length > SOME && <button className="link" aria-label={`Ver todas las de ${m.name}`} onClick={() => go('album/' + m.id)}>Ver las {m.photos.length}</button>}</div>
            <div className="grid">{m.photos.slice(0, SOME).map(p => <Thumb key={p.id} s={s} p={p} open={above} />)}</div>
          </section>
        ))}
      </div>
    </div>
  )
}

/** Todas las fotos de un juego, o de la noche. */
export function AlbumScreen({ s, album, mine, go, back, only, above, covered }: All & Over & { only: string; covered: boolean }) {
  const one = momentsOf(s, album).find(m => m.id === only)
  return (
    <div className="screen album" inert={covered}>
      <div className="scroll">
        <div className="album-top">
          <div className="row"><button className="round" aria-label="Volver" onClick={back}><Icon name="back" /></button><span className="grow" />
            {!!one?.photos.length && <button className="row" onClick={() => go('elegir/' + one.id)}><Icon name="descargar" size={20} />Descargar</button>}</div>
          <h1>{one?.name ?? 'Galería'}</h1>
        </div>
        <div className="moments">
          {!album ? <p role="status">Cargando las fotos…</p> : !one?.photos.length ? <Empty /> : <div className="grid">{one.photos.map(p => <Thumb key={p.id} s={s} p={p} open={above} />)}</div>}
        </div>
      </div>
      {mine && <button className="cam" aria-label="Sumar una foto" onClick={() => above('camara')}><Icon name="fotos" size={32} /></button>}
    </div>
  )
}

function PickThumb({ s, p, on, flip }: { s: Snapshot; p: Shot; on: boolean; flip: () => void }) {
  const { box, url } = useThumb(s, p)
  return <button ref={box} className="thumb" aria-label={label(s, p)} aria-pressed={on} onClick={flip}>{url && <img src={url} alt="" />}{on && <span className="tick"><Icon name="listo" size={16} /></span>}</button>
}

/** Elegir varias y guardarlas. Primero se bajan todas; si el celular tardó y pide otro toque para abrir su menú, el botón queda listo. */
export function PickPhotos({ s, album, only, back }: { s: Snapshot; album: Album | null; only: string; back: () => void }) {
  const some = momentsOf(s, album).filter(m => m.photos.length && (!only || m.id === only))
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const [files, setFiles] = useState<File[]>([]) // ya bajadas y sin guardar
  const [n, setN] = useState(0)
  const [note, setNote] = useState('')
  const [busy, once] = useOnce()
  const list = some.flatMap(m => m.photos).filter(p => picked.has(p.id))
  const flip = (ids: string[], on: boolean) => {
    setNote(''); setFiles([])
    setPicked(old => { const next = new Set(old); for (const id of ids) if (on) next.add(id); else next.delete(id); return next })
  }
  const keep = () => once(async () => {
    setNote('')
    let ready = files
    if (!ready.length) {
      setN(0)
      try { ready = await gather(s.tournament.id, list, setN) }
      catch { return setNote('No se pudieron bajar todas. Revisá la conexión y probá de nuevo: sigue desde donde quedó.') }
    }
    const left = await saveFiles(ready)
    setFiles(left)
    if (!left.length) { setPicked(new Set()); setNote('¡Listo!') }
  })
  return (
    <div className="screen album picking">
      <div className="scroll">
        <div className="album-top">
          <button className="round" aria-label="Volver" onClick={back}><Icon name="back" /></button>
          <h1>Elegí las fotos</h1>
        </div>
        <div className="moments" inert={busy}>
          {!album ? <p role="status">Cargando las fotos…</p> : !some.length ? <Empty /> : some.map(m => {
            const all = m.photos.every(p => picked.has(p.id))
            return (
              <section key={m.id} aria-label={m.name}>
                <div className="row"><Icon name={m.icon} /><h2 className="grow">{m.name}</h2><button className="link" aria-label={`${all ? 'Ninguna' : 'Todas'} las de ${m.name}`} onClick={() => flip(m.photos.map(p => p.id), !all)}>{all ? 'Ninguna' : 'Todas'}</button></div>
                <div className="grid">{m.photos.map(p => <PickThumb key={p.id} s={s} p={p} on={picked.has(p.id)} flip={() => flip([p.id], !picked.has(p.id))} />)}</div>
              </section>
            )
          })}
        </div>
      </div>
      <div className="pick-foot">
        {note && <p role="status">{note}</p>}
        <button className="primary" disabled={busy || !list.length} onClick={keep}>
          {busy && n < list.length ? `Bajando ${n + 1} de ${list.length}…` : files.length ? `Guardar ${count(files.length)}` : list.length ? `Descargar ${count(list.length)}` : 'Tocá las que quieras'}
        </button>
      </div>
    </div>
  )
}

/** En la hoja de un partido: sus fotos y cómo sumar otra. */
export function MatchPhotos({ s, album, mine, save, match, above }: All & Over & { match: string }) {
  const [fresh, setFresh] = useState('')
  const photos = album?.photos.filter(p => p.match === match) ?? []
  if (!s.matches.some(m => m.id === match) || (!mine && !photos.length)) return null
  return (
    <div className="under-play stack">
      <h3>{photos.length ? 'Las fotos de este partido' : '¿Le sacamos una foto?'}</h3>
      {mine && (fresh ? <Fresh key={fresh} s={s} save={save} photo={fresh} done={() => setFresh('')} /> : <Shoot s={s} save={save} about={{ match }} done={one => setFresh(one ?? '')} />)}
      {photos.length > 0 && <div className="grid">{photos.map(p => <Thumb key={p.id} s={s} p={p} open={above} />)}</div>}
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

/** Los comentarios de una foto: el campo arriba y debajo lo que dijeron, lo último primero. */
function Talk({ s, p, edit, mine, save }: Pick<Props, 's' | 'edit' | 'mine' | 'save'> & { p: Shot }) {
  const [busy, once] = useOnce(), all = [...p.comments ?? []].reverse()
  return (
    <div className="talk">
      {mine && <Say save={save} photo={p.id} focus={!all.length} />}
      <ul className="talk-list">
        {!all.length && <li><p>Todavía nadie comentó.</p></li>}
        {all.map(c => (
          <li key={c.id} className="row">
            {c.by && <Face index={indexOf(s, c.by)} size={38} />}
            <p className="grow"><b>{c.by ? nameOf(s, c.by) : 'Alguien que ya no está'}</b> <Time at={c.at} /><span>{c.text}</span></p>
            {(edit || (!!mine && c.by === mine)) && <Confirm disabled={busy} onConfirm={() => once(() => save(() => removeComment(c.id), 'Comentario borrado'))}>Borrar</Confirm>}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Una foto en grande. Se pasa a las otras de donde se abrió (un juego, un partido o todas) deslizando. */
export function Viewer({ s, album, id, edit, mine, save, back, match, only }: All & { id: string; match: string; only: string }) {
  // La lista queda como estaba al abrir: si llega una nueva, no se corre la que se está mirando.
  const [ids, setIds] = useState<string[] | null>(null)
  useEffect(() => { if (album && !ids) setIds((match ? album.photos.filter(p => p.match === match) : momentsOf(s, album).find(m => m.id === only)?.photos ?? album.photos).map(p => p.id)) }, [album, ids, s, match, only])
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
  // Al cambiar el ancho, el navegador corre la lista antes de que se la acomode: eso no es pasar de foto.
  const width = useRef(0)
  const [talking, setTalking] = useState(false), chat = useRef(talking); chat.current = talking
  useEffect(() => {
    const el = box.current!, ro = new ResizeObserver(() => { width.current = el.clientWidth; el.scrollLeft = Math.max(0, place.current) * el.clientWidth })
    ro.observe(el); el.focus({ preventScroll: true })
    const press = (e: KeyboardEvent) => {
      // Antes que la hoja de abajo, que si no también se cerraría.
      if (e.key === 'Escape') { e.stopImmediatePropagation(); if (chat.current) setTalking(false); else back() }
      if (e.target instanceof HTMLInputElement) return // ahí las flechas mueven el cursor
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); el.scrollBy({ left: e.key === 'ArrowLeft' ? -el.clientWidth : el.clientWidth }) }
    }
    addEventListener('keydown', press, true)
    return () => { ro.disconnect(); removeEventListener('keydown', press, true) }
  }, [back])

  const i = Math.min(Math.max(at, 0), list.length - 1), p = first < 0 && at < 0 ? undefined : list[i]
  const last = p?.comments?.at(-1)
  const canShare = matchMedia('(pointer: coarse)').matches && !!navigator.canShare?.({ files: [new File([''], 'a.jpg', { type: 'image/jpeg' })] })
  const [failed, setFailed] = useState(false)
  const keepIt = (p: Shot, share: boolean) => once(async () => {
    setFailed(false)
    const files = await gather(s.tournament.id, [p], () => {}).catch(() => null)
    if (!files) return setFailed(true)
    await (share ? navigator.share({ files }).catch(() => {}) : saveFiles(files))
  })
  const erase = (p: Shot) => once(async () => { if (await save(() => removeShot(s.tournament.id, p.id), 'Foto borrada') && list.length === 1) back() })
  return (
    <div className={`viewer${talking && p ? ' talking' : ''}`} role="dialog" aria-modal="true" aria-label="Foto">
      <div className="viewer-bar">{talking && p ? <button className="round" aria-label="Volver a la foto" onClick={() => setTalking(false)}><Icon name="back" size={20} /></button> : <button className="round" aria-label="Cerrar" onClick={back}><Icon name="close" size={20} /></button>}{p && <p>{i + 1} de {list.length}</p>}</div>
      <div className="slides" ref={box} tabIndex={-1} onScroll={() => { const el = box.current!; if (at >= 0 && el.clientWidth === width.current) setAt(Math.round(el.scrollLeft / el.clientWidth)) }}>
        {list.map((x, n) => <Slide key={x.id} s={s} p={x} on={at >= 0 && n === i} />)}
        {album && !p && at < 0 && <p className="slide">Esa foto ya no está.</p>}
      </div>
      {p && talking && <Talk key={p.id} s={s} p={p} edit={edit} mine={mine} save={save} />}
      {p && !talking && <div className="viewer-foot">
        <div className="row">
          {p.by && <Face index={indexOf(s, p.by)} size={44} />}
          <p className="grow"><b>{p.by ? nameOf(s, p.by) : 'Alguien que ya no está'}</b><small className="under">{[gameName(s, p), when(p)].filter(Boolean).join(', ')}</small></p>
          {canShare && <Share label="Compartir la foto" disabled={busy} onClick={() => keepIt(p, true)} />}
          <button className="round share" aria-label="Descargar la foto" title="Descargar la foto" disabled={busy} onClick={() => keepIt(p, false)}><Icon name="descargar" size={26} /></button>
        </div>
        {failed && <p role="alert">No se pudo bajar. Revisá la conexión y probá de nuevo.</p>}
        {last && <button className="last row" onClick={() => setTalking(true)}>{last.by && <Face index={indexOf(s, last.by)} size={30} />}<span className="grow"><b>{last.by ? nameOf(s, last.by) : 'Alguien'}</b> {last.text.length > 60 ? last.text.slice(0, 60).trimEnd() + '…' : last.text}</span></button>}
        <div className="row">
          {(!!mine || last) && <button className="row chat" onClick={() => setTalking(true)}><Icon name="comentario" size={20} />{last ? said(p.comments!.length) : 'Comentar'}</button>}
          {(edit || (!!mine && p.by === mine)) && <Confirm key={p.id} disabled={busy} onConfirm={() => erase(p)}>Borrar</Confirm>}
        </div>
      </div>}
    </div>
  )
}
