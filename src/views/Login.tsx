import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/db'

/** Entrar o crear la cuenta con mail y contraseña. `first` arranca en crear cuenta. */
export function Login({ title, hint, first = false }: { title: string; hint: string; first?: boolean }) {
  const [mode, setMode] = useState<'in' | 'up'>(first ? 'up' : 'in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setMsg('')
    const { data, error } = mode === 'in'
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } })
    setBusy(false)
    if (error) {
      if (error.code === 'user_already_exists') setMode('in')
      setMsg(error.code === 'invalid_credentials' ? 'El mail o la contraseña no coinciden.'
        : error.code === 'user_already_exists' ? 'Ese mail ya tiene cuenta: entrá con tu contraseña.'
        : error.code === 'email_not_confirmed' ? 'Falta confirmar el mail: tocá el link que te llegó.'
        : error.code === 'weak_password' ? 'Usá una contraseña más larga.'
        : error.code === 'email_address_not_authorized' || error.code === 'over_email_send_rate_limit' ? 'No pudimos mandarte el mail para confirmar. Avisale a quien organiza.'
        : `No se pudo entrar (${error.message}).`)
    } else if (mode === 'up' && data.user?.identities?.length === 0) {
      // Con confirmación por mail, Supabase no da error si la cuenta ya existe: devuelve un usuario vacío.
      setMode('in'); setMsg('Ese mail ya tiene cuenta: entrá con tu contraseña.')
    } else if (mode === 'up' && !data.session) {
      setMode('in')
      setMsg('Te mandamos un mail. Tocá el link para confirmar y seguís desde ahí. Si no lo ves, buscalo en correo no deseado.')
    }
  }

  return (
    <form className="stack" onSubmit={submit}>
      <h2>{title}</h2>
      <p className="mute">{hint}</p>
      <label>Mail<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
      <label>{mode === 'in' ? 'Contraseña' : 'Elegí una contraseña, de 8 letras o más'}<input type="password" required minLength={8} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={password} onChange={e => setPassword(e.target.value)} /></label>
      <button className="primary" disabled={busy}>{mode === 'in' ? 'Entrar' : 'Crear cuenta'}</button>
      {msg && <p role="status">{msg}</p>}
      <button type="button" className="link" onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setMsg('') }}>
        {mode === 'in' ? 'Es mi primera vez: crear cuenta' : 'Ya tengo cuenta'}
      </button>
    </form>
  )
}
