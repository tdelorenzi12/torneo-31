import { useEffect, useState } from 'react'
import { Notice, rpc, supabase } from './db'
import { isApple } from './install'
import { shrink } from './photo'

/** Una foto de la galería. Sin juego, es de la noche. */
export type Shot = { id: string; by: string | null; game: string | null; match: string | null; at: string; /** Del más viejo al más nuevo. */ comments?: Comment[] }
export type Comment = { id: string; by: string | null; text: string; at: string }
export type Album = { photos: Shot[] }

const bucket = () => supabase.storage.from('fotos')
/** La foto entera y la miniatura. La base arma los mismos nombres en photo_files. */
export const fileOf = (tournament: string, id: string, thumb = false) => `${tournament}/${id}${thumb ? '-m' : ''}.jpg`

// Lo ya bajado queda en este teléfono: el plan gratis tiene un tope de descarga por mes. Se borra al salir de la cuenta.
const STORE = 'fotos'
const key = (file: string) => '/fotos/' + file
const store = () => 'caches' in window ? caches.open(STORE).catch(() => null) : Promise.resolve(null)
const keep = async (file: string, blob: Blob) => { try { await (await store())?.put(key(file), new Response(blob)) } catch { /* sin lugar: se baja de nuevo */ } }
export const forgetPhotos = () => { if ('caches' in window) caches.delete(STORE).catch(() => {}) }
/** Saca de este teléfono las que ya no están en la galería. */
async function prune(tournament: string, album: Album) {
  const c = await store(), on = new Set(album.photos.flatMap(p => [fileOf(tournament, p.id), fileOf(tournament, p.id, true)].map(f => new URL(key(f), location.origin).href)))
  for (const r of await c?.keys() ?? []) if (r.url.includes(`/${tournament}/`) && !on.has(r.url)) c!.delete(r)
}

export async function photoBlob(file: string): Promise<Blob> {
  const saved = await (await store())?.match(key(file)).catch(() => undefined)
  if (saved) return saved.blob()
  const { data, error } = await bucket().download(file)
  if (error) throw new Error(error.message)
  await keep(file, data)
  return data
}

/** La dirección local de una foto, bajándola si hace falta. `on`: recién cuando se va a ver. */
export function usePhoto(file: string, on: boolean) {
  const [url, setUrl] = useState('')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!on) return
    let current = true, made = '', tries = 0, retry: ReturnType<typeof setTimeout> | undefined
    const load = () => photoBlob(file).then(
      b => { if (current) { made = URL.createObjectURL(b); setFailed(false); setUrl(made) } },
      () => { if (!current) return; setFailed(true); if (++tries < 6) retry = setTimeout(load, 4000 * tries) })
    load()
    return () => { current = false; clearTimeout(retry); setUrl(''); if (made) URL.revokeObjectURL(made) }
  }, [file, on])
  return { url, failed }
}

/** La lista de fotos. Se pide solo cuando `stamp` cambia: vacío es que no se pueden ver. */
export function useAlbum(slug: string, tournament: string, stamp: string) {
  const [album, setAlbum] = useState<Album | null>(null)
  useEffect(() => {
    if (!stamp) return setAlbum(null)
    let current = true, retry: ReturnType<typeof setTimeout> | undefined
    const load = async () => {
      const { data, error } = await supabase.rpc('get_album', { p_slug: slug })
      if (!current) return
      if (error) { retry = setTimeout(load, 10000); return }
      setAlbum(data)
      if (data) prune(tournament, data).catch(() => {})
    }
    load()
    return () => { current = false; clearTimeout(retry) }
  }, [slug, tournament, stamp])
  return album
}

/** Con mala señal se prueba tres veces. Lo que la base rechaza con un motivo no se repite. */
async function stubborn<T>(action: () => Promise<T>): Promise<T> {
  for (let n = 1; ; n++) {
    try { return await action() }
    catch (e) { if (e instanceof Notice || n === 3) throw e; await new Promise(r => setTimeout(r, 1500 * n)) }
  }
}
async function put(file: string, blob: Blob) {
  const { error } = await bucket().upload(file, blob, { contentType: 'image/jpeg', cacheControl: '31536000' })
  // Si ya está, llegó en un intento anterior del que no nos enteramos.
  if (error && !/exist/i.test(error.message)) throw new Error(error.message)
}

/** De qué es la foto: de un partido, de un juego en general o, sin nada, de la noche. */
export type About = { match?: string; game?: string }
async function send(tournament: string, about: About, file: File): Promise<string> {
  const { full, thumb } = await shrink(file).catch(() => { throw new Notice('No pudimos abrir esa foto. Probá con otra.') })
  const id = crypto.randomUUID(), big = fileOf(tournament, id), small = fileOf(tournament, id, true)
  await stubborn(() => rpc('add_photo', { p_id: id, p_tournament: tournament, p_match: about.match ?? null, p_game: about.game ?? null }))
  try {
    await stubborn(() => put(big, full))
    await stubborn(() => put(small, thumb))
    await stubborn(() => rpc('finish_photo', { p_id: id }))
  } catch (e) {
    removeShot(tournament, id).catch(() => {}) // para que no ocupe un lugar
    throw e
  }
  await Promise.all([keep(big, full), keep(small, thumb)])
  return id
}

/** Sube de a una y devuelve cuáles son. Si algo falla, cuenta cuántas llegaron. */
export async function sendAll(tournament: string, about: About, files: File[], progress: (n: number) => void): Promise<string[]> {
  const ids: string[] = []
  for (const [i, file] of files.entries()) {
    progress(i + 1)
    try { ids.push(await send(tournament, about, file)) }
    catch (e) {
      if (!i) throw e
      throw new Notice(`${i === 1 ? 'Se sumó 1' : `Se sumaron ${i}`} de ${files.length}. ${e instanceof Notice ? e.message : 'Revisá la conexión y probá con las que faltan.'}`)
    }
  }
  return ids
}

/** Junta las fotos enteras para guardarlas, de a tres. Las que este celular ya bajó no se piden de nuevo. */
export async function gather(tournament: string, shots: Shot[], progress: (n: number) => void): Promise<File[]> {
  const files: File[] = [], queue = [...shots.entries()]
  let n = 0
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [i, p] = next, blob = await stubborn(() => photoBlob(fileOf(tournament, p.id)))
      files[i] = new File([blob], `boni-day-${p.at.slice(0, 10)}-${p.id.slice(-8)}.jpg`, { type: 'image/jpeg' })
      progress(++n)
    }
  }
  await Promise.all([worker(), worker(), worker()])
  return files
}

/** Cuántas entran de una vez en el menú del celular. */
const PART = 30
/** Guarda fotos ya bajadas y devuelve las que quedan por guardar: todas, si se cerró el menú o si el celular pide otro toque.
 * En iPhone y iPad el menú de compartir es el único que las deja en las fotos; en los demás se descargan. */
export async function saveFiles(files: File[]): Promise<File[]> {
  const part = files.slice(0, PART)
  if (isApple() && navigator.canShare?.({ files: part })) {
    try { await navigator.share({ files: part }); return files.slice(PART) } catch { return files }
  }
  for (const [i, file] of files.entries()) {
    if (i) await new Promise(r => setTimeout(r, 250)) // seguidas, el navegador se saltea algunas
    const a = document.createElement('a'), url = URL.createObjectURL(file)
    a.href = url; a.download = file.name; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
  }
  return []
}

export async function removeShot(tournament: string, id: string) {
  const { error } = await bucket().remove([fileOf(tournament, id), fileOf(tournament, id, true)])
  if (error) throw new Error(error.message)
  await rpc('delete_photo', { p_id: id })
}

/** El id lo pone quien llama, así un reintento no repite el comentario. */
export const addComment = (id: string, photo: string, text: string) => stubborn(() => rpc('add_comment', { p_id: id, p_photo: photo, p_body: text }))
export const removeComment = (id: string) => rpc('delete_comment', { p_id: id })
