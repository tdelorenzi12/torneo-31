import type { Session } from '@supabase/supabase-js'
import { useEffect, useState, type FormEvent } from 'react'
import { createTournament, myTournaments, supabase } from '../lib/db'
import type { Tournament } from '../lib/types'
import { Face } from './Face'

export function Home() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])
  return (
    <div className="page narrow">
      <header><div className="faces"><Face index={1} size={64} /><Face index={0} size={84} crown /><Face index={3} size={64} /></div><h1>Boni Day</h1></header>
      {session === undefined ? <p className="card">Cargando…</p> : session ? <Mine email={session.user.email ?? ''} /> : <Login />}
    </div>
  )
}

function Login() {
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setMsg('')
    const { data, error } = mode === 'in'
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password, options: { emailRedirectTo: location.origin } })
    setBusy(false)
    if (error) {
      setMsg(error.code === 'invalid_credentials' ? 'El mail o la contraseña no coinciden.'
        : error.code === 'email_not_confirmed' ? 'Falta confirmar el mail: tocá el link que te llegó.'
        : error.code === 'weak_password' ? 'Usá una contraseña más larga.'
        : error.code === 'email_address_not_authorized' ? 'Ese mail no está habilitado. Usá el de tu cuenta de Supabase.'
        : `No se pudo entrar (${error.message}).`)
    } else if (mode === 'up' && !data.session) {
      setMode('in')
      setMsg('Te mandamos un mail. Tocá el link para confirmar y después entrá acá. Si el link abre una página que no carga, probá entrar igual: la cuenta suele quedar confirmada.')
    }
  }

  return (
    <form className="card stack" onSubmit={submit}>
      <h2>{mode === 'in' ? 'Entrar como organizador' : 'Crear cuenta'}</h2>
      <p className="mute">Solo hace falta para organizar. Para mirar un torneo alcanza con el link.</p>
      <label>Mail<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
      <label>Contraseña<input type="password" required minLength={8} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={password} onChange={e => setPassword(e.target.value)} /></label>
      <button className="primary" disabled={busy}>{mode === 'in' ? 'Entrar' : 'Crear cuenta'}</button>
      {msg && <p role="status">{msg}</p>}
      <button type="button" className="link" onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setMsg('') }}>
        {mode === 'in' ? 'Es mi primera vez: crear cuenta' : 'Ya tengo cuenta'}
      </button>
    </form>
  )
}

function Mine({ email }: { email: string }) {
  const [list, setList] = useState<Tournament[] | null>(null)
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
      {list?.map(t => (
        <a key={t.id} className="card row" href={`/t/${t.slug}`}>
          <b className="grow">{t.name}</b><span className="mute">{t.event_date?.split('-').reverse().join('/')}</span>
        </a>
      ))}
      {list?.length === 0 && <p className="card">Todavía no creaste ninguno.</p>}
      <form className="card stack" onSubmit={create}>
        <h2>Nuevo torneo</h2>
        <label>Nombre<input maxLength={60} required value={name} onChange={e => setName(e.target.value)} placeholder="Boni Day" /></label>
        <label>Fecha<input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
        <button className="primary" disabled={busy}>Crear torneo</button>
      </form>
      {msg && <p className="light" role="status">{msg}</p>}
      <p className="light">{email} · <button className="link" onClick={() => supabase.auth.signOut()}>Salir</button></p>
    </>
  )
}
