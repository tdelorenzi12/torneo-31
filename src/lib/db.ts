import { createClient } from '@supabase/supabase-js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { forgetPhotos } from './album'
import { SUPABASE_KEY, SUPABASE_URL } from './config'
import { recall } from './memory'
import { isGuest, type NewMatch } from './rules'
import type { Snapshot } from './types'

/** Con la señal cortada un pedido puede no contestar nunca, y todo lo demás espera a que se renueve la sesión.
 * Solo lo que lee: cortar algo que guarda haría dudar de si se guardó. Renovar dos veces la sesión no la pierde. */
const READS = /\/auth\/v1\/token\?grant_type=refresh_token|\/rpc\/get_|\/tournaments\?select=/
const patient: typeof fetch = (input, init) => {
  if (init?.signal || !READS.test(String(input))) return fetch(input, init)
  const stop = new AbortController()
  setTimeout(() => stop.abort(), 10000)
  return fetch(input, { ...init, signal: stop.signal })
}

// El nombre que ya usa la librería: cambiarlo dejaría a todos afuera de su cuenta.
const SESSION = `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`
export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { storageKey: SESSION }, global: { fetch: patient } })
/** En este teléfono hay una cuenta, aunque todavía no se haya podido renovar. Al salir, la librería la borra. */
const hasAccount = () => !!recall(SESSION)

type Result = PromiseLike<{ error: { message: string } | null }>
export async function run(...ops: Result[]) {
  for (const op of ops) {
    const { error } = await op
    if (error) throw new Error(error.message)
  }
}

/** Error con un texto propio para mostrar, en vez del aviso general de conexión. */
export class Notice extends Error {}

/** Llama a una función de la base. Los errores que ella misma lanza ya vienen escritos para mostrar. */
export async function rpc(name: string, args: Record<string, unknown>) {
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw error.code === 'P0001' ? new Notice(error.message) : new Error(error.message)
  return data
}

const DEFAULT_GAMES = [
  { name: 'FIFA', team_size: 1, allow_draw: true, note: '' },
  { name: 'Ping pong', team_size: 1, allow_draw: false, note: '' },
  { name: 'Fútbol tenis', team_size: 2, allow_draw: false, note: '' },
  { name: 'Metegol', team_size: 2, allow_draw: false, note: '' },
]

export async function createTournament(name: string, date: string): Promise<string> {
  const base = name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)
  // La parte al azar es lo que protege el link: sin ella no se puede adivinar el torneo.
  const secret = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('')
  const slug = `${base || 'torneo'}-${secret}`
  const { data, error } = await supabase.from('tournaments').insert({ name, slug, event_date: date || null }).select('id').single()
  if (error) throw new Error(error.message)
  await run(supabase.from('games').insert(DEFAULT_GAMES.map((g, position) => ({ ...g, position, tournament_id: data.id }))))
  return slug
}

export const replacePending = (tournament: string, games: string[], matches: NewMatch[]) =>
  supabase.rpc('replace_pending', { p_tournament: tournament, p_games: games, p_matches: matches })

/** Lee el torneo y lo mantiene al día: aviso en vivo, más una consulta periódica por si el aviso se pierde.
 * `missing` es que no existe o que quien entró no es del torneo: la base no dice cuál de las dos. */
export function useTournament(slug: string, invite: string) {
  const [data, setData] = useState<Snapshot | null>(null)
  const [status, setStatus] = useState<'loading' | 'ok' | 'missing' | 'offline'>('loading')
  const [isOwner, setIsOwner] = useState(false)
  const [email, setEmail] = useState('')
  const [photos, setPhotos] = useState<Record<string, string>>({})
  const channel = useRef<ReturnType<typeof supabase.channel> | null>(null)
  const latest = useRef(0)
  // Quién entró en este teléfono ('' es nadie) y para quién se leyó cada cosa: recién cuando coinciden se sabe qué mostrar.
  const user = useRef('')
  const [who, setWho] = useState<string | null>(null)
  const [loadedFor, setLoadedFor] = useState<string | null>(null)
  const [ownerFor, setOwnerFor] = useState<string | null>(null)
  const askAgain = useRef(false)

  const checkOwner = useCallback(async () => {
    const by = user.current
    if (!by) { askAgain.current = false; setOwnerFor(''); return setIsOwner(false) }
    const { data, error } = await supabase.from('tournaments').select('id').eq('slug', slug).maybeSingle()
    if (user.current !== by) return
    setOwnerFor(by)
    // Sin respuesta no se sabe: queda como estaba y se vuelve a preguntar en la próxima actualización.
    askAgain.current = !!error
    if (!error) setIsOwner(!!data)
  }, [slug])

  const refresh = useCallback(async () => {
    const turn = ++latest.current, by = user.current
    const { data, error } = await supabase.rpc('get_tournament', { p_slug: slug, p_invite: invite || null })
    if (turn !== latest.current) return
    // Con mala señal la sesión puede no renovarse y la consulta sale sin cuenta: eso no es quedar afuera.
    const unsure = !error && !data && (!!by || hasAccount()) && !(await supabase.auth.getSession()).data.session
    if (turn !== latest.current) return
    if (error || unsure) return setStatus('offline')
    setData(data as Snapshot | null)
    setLoadedFor(by)
    setStatus(data ? 'ok' : 'missing')
    if (askAgain.current) checkOwner()
  }, [slug, invite, checkOwner])

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const soon = () => { clearTimeout(timer); timer = setTimeout(refresh, 300) }
    const ch = supabase.channel(`torneo:${slug}`).on('broadcast', { event: 'cambio' }, soon).subscribe()
    channel.current = ch
    const poll = setInterval(() => { if (!document.hidden) refresh() }, 20000)
    const visible = () => { if (!document.hidden) refresh() }
    document.addEventListener('visibilitychange', visible)
    refresh()
    return () => {
      clearTimeout(timer); clearInterval(poll)
      document.removeEventListener('visibilitychange', visible)
      supabase.removeChannel(ch)
    }
  }, [slug, refresh])

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') forgetPhotos()
      // Sin señal avisa que no hay nadie, pero la cuenta sigue guardada: cuando se renueve, vuelve a avisar.
      if (!session && event === 'INITIAL_SESSION' && hasAccount()) return setStatus(now => now === 'loading' ? 'offline' : now)
      const id = session?.user.id ?? '', changedUser = user.current !== id
      user.current = id
      setWho(id)
      setEmail(session?.user.email ?? '')
      // Al entrar o salir cambia qué jugador es, y eso viene con el torneo.
      setTimeout(() => { checkOwner(); if (changedUser) refresh() }, 0)
    })
    return () => sub.subscription.unsubscribe()
  }, [checkOwner, refresh])

  // Las fotos se piden solo cuando alguna cambia, o al sumarse: antes no se podían ver.
  const inside = !!data && !isGuest(data)
  const stamp = data?.players.map(p => p.photo_at ? p.id + p.photo_at : '').join() ?? ''
  useEffect(() => {
    if (!inside || !stamp.replace(/,/g, '')) return setPhotos({})
    let current = true, retry: ReturnType<typeof setTimeout> | undefined
    const load = async () => {
      const { data, error } = await supabase.rpc('get_photos', { p_slug: slug })
      if (!current) return
      if (error) retry = setTimeout(load, 10000)
      else setPhotos(data)
    }
    load()
    return () => { current = false; clearTimeout(retry) }
  }, [slug, stamp, inside])

  /** Después de guardar: refresca acá y avisa a los demás. */
  const changed = useCallback(async () => {
    channel.current?.send({ type: 'broadcast', event: 'cambio', payload: {} })
    await refresh()
  }, [refresh])

  const ready = who !== null && loadedFor === who && ownerFor === who
  return { data, status, isOwner, email, photos, changed, ready }
}

export type Mine = { admin: boolean; tournaments: { slug: string; name: string; event_date: string | null }[] }
/** El código de invitación de cada jugador que todavía no entró. Solo los lee el dueño. */
export async function invites(): Promise<Record<string, string>> {
  const { data, error } = await supabase.from('player_invites').select('player_id, code')
  if (error) throw new Error(error.message)
  return Object.fromEntries(data.map(x => [x.player_id, x.code]))
}

/** El código del link del grupo. Vacío: está apagado. Solo lo lee el dueño. */
export async function groupCode(tournament: string): Promise<string> {
  const { data, error } = await supabase.from('group_invites').select('code').eq('tournament_id', tournament).maybeSingle()
  if (error) throw new Error(error.message)
  return data?.code ?? ''
}

/** Los que organiza y donde juega. `admin`: puede crear torneos. */
export const myTournaments = () => rpc('my_tournaments', {}) as Promise<Mine>
