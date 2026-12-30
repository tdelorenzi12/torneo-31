import type { Session } from '@supabase/supabase-js'
import { useEffect, useState, type FormEvent } from 'react'
import { createTournament, myTournaments, supabase, type Mine as MineData } from '../lib/db'
import { Face } from './Face'
import { PasteInvite } from './Install'
import { Login } from './Login'

export function Home() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])
  return (
    <div className="page narrow">
      <header><div className="faces"><Face index={1} size={64} /><Face index={0} size={84} crown /><Face index={3} size={64} /></div><h1>Boni Day</h1></header>
      {session === undefined ? <p className="card">Cargando…</p> : session ? <Mine email={session.user.email ?? ''} /> : <div className="card stack"><h2>Entrar</h2><p className="mute">Si es tu primera vez, abrí la invitación que te mandaron: ahí creás tu cuenta.</p><Login /><PasteInvite /></div>}
    </div>
  )
}

function Mine({ email }: { email: string }) {
  const [list, setList] = useState<MineData | null>(null)
  const [name, setName] = useState('')
  const [date, setDate] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { myTournaments().then(setList, () => setMsg('No se pudieron cargar tus torneos. Revisá la conexión.')) }, [])

  async function create(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    setBusy(true); setMsg('')
    try { location.href = `/t/${await createTournament(name.trim(), date)}` }
    catch { setBusy(false); setMsg('No se pudo crear. Revisá la conexión y probá de nuevo.') }
  }

  return (
    <>
      <h2 className="light">Mis torneos</h2>
      {list?.tournaments.map(t => (
        <a key={t.slug} className="card row" href={`/t/${t.slug}`}>
          <b className="grow">{t.name}</b><span className="mute">{t.event_date?.split('-').reverse().join('/')}</span>
        </a>
      ))}
      {list && !list.tournaments.length && <p className="card">{list.admin ? 'Todavía no creaste ninguno.' : 'Todavía no estás en ninguno. Abrí la invitación que te mandaron y sumate.'}</p>}
      {list?.admin && <form className="card stack" onSubmit={create}>
        <h2>Nuevo torneo</h2>
        <label>Nombre<input maxLength={60} required value={name} onChange={e => setName(e.target.value)} placeholder="Boni Day" /></label>
        <label>Fecha<input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
        <button className="primary" disabled={busy}>Crear torneo</button>
      </form>}
      {msg && <p className="light" role="status">{msg}</p>}
      <p className="light">{email} · <button className="link" onClick={() => supabase.auth.signOut()}>Salir</button></p>
    </>
  )
}
