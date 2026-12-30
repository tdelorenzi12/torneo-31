import { createClient } from '@supabase/supabase-js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { SUPABASE_KEY, SUPABASE_URL } from './config'
import type { NewMatch } from './rules'
import type { Snapshot, Tournament } from './types'

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)

type Result = PromiseLike<{ error: { message: string } | null }>
export async function run(...ops: Result[]) {
  for (const op of ops) {
    const { error } = await op
    if (error) throw new Error(error.message)
  }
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

/** Lee el torneo y lo mantiene al día: aviso en vivo, más una consulta periódica por si el aviso se pierde. */
export function useTournament(slug: string) {
  const [data, setData] = useState<Snapshot | null>(null)
  const [status, setStatus] = useState<'loading' | 'ok' | 'missing' | 'offline'>('loading')
  const [isOwner, setIsOwner] = useState(false)
  const channel = useRef<ReturnType<typeof supabase.channel> | null>(null)
  const latest = useRef(0)
  const signedIn = useRef(false)
  const askAgain = useRef(false)

  const checkOwner = useCallback(async () => {
    if (!signedIn.current) { askAgain.current = false; return setIsOwner(false) }
    const { data, error } = await supabase.from('tournaments').select('id').eq('slug', slug).maybeSingle()
    if (!signedIn.current) return
    // Sin respuesta no se sabe: queda como estaba y se vuelve a preguntar en la próxima actualización.
    askAgain.current = !!error
    if (!error) setIsOwner(!!data)
  }, [slug])

  const refresh = useCallback(async () => {
    const turn = ++latest.current
    const { data, error } = await supabase.rpc('get_tournament', { p_slug: slug })
    if (turn !== latest.current) return
    if (error) return setStatus('offline')
    setData(data as Snapshot | null)
    setStatus(data ? 'ok' : 'missing')
    if (askAgain.current) checkOwner()
  }, [slug, checkOwner])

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
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => { signedIn.current = !!session; setTimeout(checkOwner, 0) })
    return () => sub.subscription.unsubscribe()
  }, [checkOwner])

  /** Después de guardar: refresca acá y avisa a los demás. */
  const changed = useCallback(async () => {
    channel.current?.send({ type: 'broadcast', event: 'cambio', payload: {} })
    await refresh()
  }, [refresh])

  return { data, status, isOwner, changed }
}

export async function myTournaments(): Promise<Tournament[]> {
  const { data, error } = await supabase.from('tournaments').select('*').order('created_at', { ascending: false })
  if (error) throw new Error(error.message)
  return data
}
