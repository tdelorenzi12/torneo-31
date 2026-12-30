import { useEffect, useRef, useState, type ReactNode } from 'react'
import { replacePending, run } from '../lib/db'
import { drawPending, isPlayed } from '../lib/rules'
import type { Game, Match, Player, Snapshot } from '../lib/types'

/** `undo` permite deshacer la acción desde Partidos. */
export type Save = (action: () => Promise<unknown>, done?: string, undo?: () => Promise<unknown>) => Promise<boolean>
export type Props = { s: Snapshot; edit: boolean; save: Save; go: (tab: string) => void; me: string; setMe: (id: string) => void }

export const money = (n: number) => '$' + Math.round(n).toLocaleString('es-AR')
export const num = (n: number) => n.toLocaleString('es-AR', { maximumFractionDigits: 1 })
export const nameOf = (s: Snapshot, id: string) => s.players.find(p => p.id === id)?.name ?? '?'
export const side = (s: Snapshot, ids: string[]) => ids.map(id => nameOf(s, id)).join(' y ')
export const indexOf = (s: Snapshot, id: string) => s.players.findIndex(p => p.id === id)
/** Color de cada juego, por su lugar en la lista. */
export const tint = (s: Snapshot, g: Game) => `tint tint-${s.games.findIndex(x => x.id === g.id) % 6}`
/** 1-0 y 0-0 son resultados cargados sin puntaje: se muestra solo quién ganó. */
export const hasScore = (m: Match) => isPlayed(m) && m.score_a! + m.score_b! > 1

/** Error con un texto propio para mostrar, en vez del aviso general de conexión. */
export class Notice extends Error {}

/** Evita que un doble toque guarde dos veces: mientras corre, ignora los envíos siguientes. */
export function useOnce() {
  const running = useRef(false)
  const [busy, setBusy] = useState(false)
  const once = async (action: () => Promise<unknown>) => {
    if (running.current) return
    running.current = true; setBusy(true)
    try { await action() } finally { running.current = false; setBusy(false) }
  }
  return [busy, once] as const
}

/** Vuelve a sortear lo pendiente de esos juegos con estos jugadores. Lo jugado queda. */
export function redraw(s: Snapshot, games: Game[], players: Player[]) {
  if (!games.length) return Promise.resolve()
  const next = games.flatMap(g => drawPending(g, players, s.matches.filter(m => m.game_id === g.id && isPlayed(m))) ?? [])
  return run(replacePending(s.tournament.id, games.map(g => g.id), next))
}
/** Link para compartir. Las otras direcciones de Vercel pueden pedir iniciar sesión, así que siempre se pasa la pública. */
export const publicLink = () => (location.hostname.endsWith('.vercel.app') ? 'https://boni-day.vercel.app' : location.origin) + location.pathname
export const isDrawn = (s: Snapshot, g: Game) => s.matches.some(m => m.game_id === g.id)

/** Botón que pide un segundo toque para acciones que no se deshacen solas. */
export function Confirm({ children, onConfirm, disabled }: { children: ReactNode; onConfirm: () => void; disabled?: boolean }) {
  const [armed, setArmed] = useState(false)
  useEffect(() => { if (armed) { const t = setTimeout(() => setArmed(false), 4000); return () => clearTimeout(t) } }, [armed])
  return <button type="button" disabled={disabled} className={armed ? 'danger' : ''} onClick={() => { if (armed) onConfirm(); setArmed(!armed) }}>{armed ? '¿Seguro? Tocá de nuevo' : children}</button>
}

