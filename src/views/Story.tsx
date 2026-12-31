import { useEffect, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { rpc, supabase } from '../lib/db'
import { hasFixedTeams, hasVotes, teamsOf, isGuest, newGames, surveyState, notStarted } from '../lib/rules'
import { squarePhoto } from '../lib/photo'
import type { Choices, Game, Player, Snapshot } from '../lib/types'
import { Face, Medal } from './Face'
import { gameIcon, Icon } from './Icon'
import { PasteInvite } from './Install'
import { Login } from './Login'
import { slide } from './Nav'
import { activeOf, Confirm, indexOf, leagueOf, names as list, nameOf, peopleOf, recall, remember, tint, useOnce, versus, type Props } from './shared'

/** La foto de fondo de la entrada. Los bordes ya vienen transparentes: se funde sola con el violeta. */
export const Boni = () => <img className="boni" src="/boni.webp" width={1220} height={1300} alt="" />

/** Una página de la historia: ocupa toda la pantalla, dice una cosa y tiene un botón para seguir. */
export function Page({ color, step, back, close, title, children, foot, hero }: { color: string; hero?: ReactNode; step?: [at: number, of: number]; back?: () => void; close?: () => void; title?: ReactNode; children?: ReactNode; foot?: ReactNode }) {
  return (
    // Con otro color es otra pantalla: el iPhone vuelve a mirar el color de la barra de estado solo cuando aparece una nueva.
    <div key={color} className={`story ${color}`}>
      <div className="story-top">
        {step && <div className="steps" role="img" aria-label={`Paso ${step[0] + 1} de ${step[1]}`}>{Array.from({ length: step[1] }, (_, i) => <i key={i} className={i <= step[0] ? 'on' : ''} />)}</div>}
        {(back || close) && <div className="story-bar">
          {back && <button className="round" aria-label="Volver" onClick={back}><Icon name="back" /></button>}
          {close && <button className="round end" aria-label="Cerrar" onClick={close}><Icon name="close" size={20} /></button>}
        </div>}
      </div>
      {hero && <div className="hero">{hero}</div>}
      <div className="story-body">{title && <h1>{title}</h1>}{children}</div>
      {foot && <div className="story-foot">{foot}</div>}
    </div>
  )
}

/** Quiénes ya están y los lugares que faltan. */
export function Seats({ s, size = 52 }: { s: Snapshot; size?: number }) {
  const inside = activeOf(s), left = s.matches.length ? 0 : Math.max(0, s.tournament.survey_size - inside.length)
  return <div className="faces seats">{inside.map(p => <Face key={p.id} index={indexOf(s, p.id)} size={size} />)}{Array.from({ length: left }, (_, i) => <span key={i} className="seat" style={{ width: size, height: size }} />)}</div>
}

/** "Es hoy", "Es mañana" o "31 de diciembre". */
export function when(date: string | null) {
  if (!date) return ''
  const day = new Date(date + 'T00:00:00'), today = new Date(); today.setHours(0, 0, 0, 0)
  const days = Math.round((day.getTime() - today.getTime()) / 864e5)
  return days === 0 ? 'Es hoy' : days === 1 ? 'Es mañana' : day.toLocaleDateString('es-AR', { day: 'numeric', month: 'long' })
}

const noPhoto = (s: Snapshot) => 'sinfoto:' + s.tournament.slug

/** Qué le falta a quien mira para estar adentro. Vacío si no le falta nada. */
export function missingStep({ s, mine, email }: Pick<Props, 's' | 'mine' | 'email'>): '' | 'entrar' | 'sumarse' | 'foto' | 'preguntas' {
  if (isGuest(s)) return email ? 'sumarse' : 'entrar'
  if (s.tournament.closed_at) return ''
  if (!mine) return s.me ? '' : 'sumarse'
  if (!s.players.find(p => p.id === mine)?.photo_at && !recall(noPhoto(s))) return 'foto'
  return (surveyState(s) === 'open' && !s.answered.includes(mine)) || newGames(s, mine).length ? 'preguntas' : ''
}
/** Se abre sola a quien le falta algo. Al dueño nunca lo interrumpe para que se sume. */
export const opensAlone = (p: Pick<Props, 's' | 'mine' | 'email' | 'edit'>) => !!missingStep(p) && (!!p.mine || !p.edit)

/** La entrada: de la portada al torneo, una cosa por pantalla. `redo` vuelve a mostrar las preguntas ya respondidas. */
export function Welcome(props: Props & { ready: boolean; invite: string; redo?: boolean; done: () => void }) {
  const { s, email, mine, save, ready, invite, redo, done } = props
  const t = s.tournament, missing = missingStep(props)
  // La invitación propia ya dice quién es. Con el link del grupo, o si es quien organiza, elige de la lista.
  const guest = s.players.find(p => p.id === s.invited)
  const guess = s.group?.guess, free = guest ? [] : activeOf(s).filter(p => !p.linked).sort((a, b) => Number(b.id === guess) - Number(a.id === guess)), room = activeOf(s).length < t.survey_size
  const [account, setAccount] = useState<'' | 'up' | 'in'>('')
  const [who, setWho] = useState<Player | 'new' | null>(guest ?? null)
  const [photo, setPhoto] = useState('')
  const [part, setPart] = useState<'foto' | 'apodo'>('foto')
  const [name, setName] = useState(guest?.name ?? '')
  const [arrived, setArrived] = useState(false)
  const [busy, once] = useOnce()

  // Mientras guarda no se cambia de página: el torneo ya puede haber llegado actualizado.
  const asking = !arrived && !busy && ready && (redo || missing === 'preguntas')
  const finished = !!email && !arrived && !busy && ready && !missing && !redo
  useEffect(() => { if (finished) done() }, [finished, done])

  const games = s.games.filter(g => g.enabled)
  const claiming = free.length > 0 && !mine
  // Mientras se sacaba la foto, otra persona pudo elegir el mismo nombre: vuelve a la lista.
  const taken = !!s.group && !busy && !!who && who !== 'new' && !free.some(p => p.id === who.id)
  const steps = 3 + Number(claiming)
  if (!email) return account ? (
    <Page color="tint-0" step={[0, steps]} back={() => slide('back', () => setAccount(''))} title={account === 'up' ? 'Primero, tu cuenta' : 'Hola de nuevo'}>
      <p>{account === 'up' ? 'Con ella cargás tus resultados desde cualquier teléfono. Tu mail no lo ve nadie.' : 'Entrá con el mail que usaste para sumarte.'}</p>
      <Login key={account} first={account === 'up'} invited />
    </Page>
  ) : <Cover s={s} guest={guest} games={games.length} join={() => slide('next', () => setAccount('up'))} enter={() => slide('next', () => setAccount('in'))} />

  if (!ready) return <Page color="tint-0" title="Entrando…" />

  if (arrived && mine) {
    const next = missing === 'preguntas', n = activeOf(s).length
    return (
      <Page color="tint-4" title={`¡Estás adentro, ${nameOf(s, mine)}!`} foot={<button className="primary" onClick={() => slide('next', () => next ? setArrived(false) : done())}>{next ? 'Elegir con quién jugar' : t.opened_at === null ? 'Ir a la sala de espera' : 'Ver el torneo'}</button>}>
        <div className="hello"><Confetti /><Face index={indexOf(s, mine)} size={190} photo={photo || undefined} /></div>
        {!next && t.opened_at === null ? <p>El torneo todavía no empezó. Te guardamos el lugar en la sala de espera.</p> : n < t.survey_size ? <p>Ya son {n} de {t.survey_size}. Cuando estén todos, cada uno elige con quién quiere jugar.</p> : <p>Ya están los {n}. Falta lo mejor: elegir con quién querés jugar.</p>}
        <Seats s={s} size={40} />
      </Page>
    )
  }
  if (asking) return <Survey {...props} all={redo} onDone={done} close={done} />

  if (!mine && !guest && !claiming && !room) return (
    <Page color="tint-0" title="Ya están todos" foot={<button className="primary" onClick={done}>Ver el torneo</button>}>
      <p>Son {activeOf(s).length} y no queda lugar. Para sumarte, cambiá en Cuestionario cuántos van a jugar.</p>
      <Seats s={s} />
      <SignOut email={email} />
    </Page>
  )
  const pick = (p: Player) => slide('next', () => { setWho(p); setName(p.name) })
  if (claiming && (!who || taken)) return (
    <Page color="tint-0" step={[1, steps]} close={s.group ? undefined : done} title="¿Quién sos?">
      <p>{taken ? 'Ese nombre lo acaba de elegir otra persona. ' : ''}{s.group ? 'Tocá tu nombre. Al sumarte queda para vos y nadie más lo puede elegir.' : 'Ya anotaste a estas personas.'}</p>
      <div className="who">{free.map(p => <button key={p.id} onClick={() => pick(p)}><Face index={indexOf(s, p.id)} size={56} />{p.name}{p.id === guess && <small>¿Sos vos?</small>}</button>)}</div>
      {room && !s.group && <button className="link" onClick={() => slide('next', () => { setWho('new'); setName('') })}>No estoy en la lista</button>}
      <SignOut email={email} />
    </Page>
  )

  const index = mine ? indexOf(s, mine) : who && who !== 'new' ? indexOf(s, who.id) : s.players.length
  const at = Number(claiming)
  if (missing === 'foto' || part === 'foto') {
    // Quien ya se sumó pero quedó sin foto la guarda acá mismo; quien recién llega, junto con el apodo.
    const use = () => mine
      ? once(async () => { if (await save(() => rpc('set_photo', { p_tournament: t.id, p_image: photo }), '')) setArrived(true) })
      : slide('next', () => setPart('apodo'))
    const without = () => slide('next', () => { setPhoto(''); if (mine) { remember(noPhoto(s), '1'); setArrived(true) } else setPart('apodo') })
    return (
      <Page color="tint-3" step={[at + 1, steps]} back={!mine && claiming ? () => slide('back', () => setWho(null)) : undefined} close={isGuest(s) ? undefined : done} title={photo ? '¡Quedaste bárbaro!' : 'Poné la cara'}
        foot={<PhotoButtons photo={photo} setPhoto={setPhoto} busy={busy} use={use}>{!photo && <button className="link" onClick={without}>Prefiero este personaje</button>}</PhotoButtons>}>
        <p>{photo ? 'Así te van a ver en la tabla y en cada partido.' : 'Va a ser tu ficha en todo el torneo. La ven solo los del torneo.'}</p>
        <div className="hello"><Face key={photo} index={index} size={220} photo={photo || undefined} /></div>
        {!mine && <SignOut email={email} />}
      </Page>
    )
  }
  const join = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    once(async () => {
      const ok = await save(async () => {
        await rpc('join_tournament', { p_slug: t.slug, p_player: who && who !== 'new' ? who.id : null, p_name: name.trim(), p_invite: invite || null })
        // Si la foto falla ya está adentro: la pantalla de la foto vuelve a aparecer.
        if (photo) await rpc('set_photo', { p_tournament: t.id, p_image: photo }); else remember(noPhoto(s), '1')
      }, '')
      if (ok) setArrived(true)
    })
  }
  return (
    <Page color="tint-5" step={[at + 2, steps]} back={() => slide('back', () => setPart('foto'))} title="¿Cómo te decimos?">
      <div className="badge"><Face index={index} size={110} photo={photo || undefined} /><b className="name">{name.trim() || 'Tu apodo'}</b></div>
      <form className="stack" onSubmit={join}>
        <label>Tu apodo: así te va a ver todo el torneo<input maxLength={24} required enterKeyHint="done" autoComplete="off" value={name} onChange={e => setName(e.target.value)} /></label>
        <button className="primary" disabled={busy || !name.trim()}>{busy ? 'Un segundo…' : 'Sumarme'}</button>
      </form>
    </Page>
  )
}

/** "Boni Day" va grande, y lo que siga en el nombre, abajo y más chico. */
export const titleOf = (name: string) => name.match(/^(boni day)\s+(.+)$/i)?.slice(1) ?? [name, '']

function Cover({ s, guest, games, join, enter }: { s: Snapshot; guest?: Player; games: number; join: () => void; enter: () => void }) {
  const t = s.tournament, inside = activeOf(s).filter(p => p.linked)
  const day = when(t.event_date)
  const [big, rest] = titleOf(t.name)
  return (
    <div className="story cover">
      <div className="story-body">
        {day && <p className="day">{day}</p>}
        <h1>{rest ? <><span className="tight">{big}</span> <small>{rest}</small></> : big}</h1>
      </div>
      <div className="story-foot">
        <Boni />
        <p>{games > 0 && `${games} ${games === 1 ? 'juego' : 'juegos'} y una sola corona. `}Quien gana paga {Number(t.discount).toLocaleString('es-AR')}% menos.</p>
        <p className="small">{guest && <>Esta invitación es para <b>{guest.name}</b>. </>}{inside.length > 0 && `${inside.length === 1 ? 'Ya está' : 'Ya están'} ${list(inside.map(p => p.name))}.`}</p>
        <button className="primary" onClick={join}>Sumarme</button>
        <button className="link" onClick={enter}>Ya tengo cuenta</button>
      </div>
    </div>
  )
}

export const Confetti = () => <div className="confetti" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} />)}</div>

/** Lo que ve quien no es del torneo. No dice si existe: solo deja entrar a quien ya tiene su cuenta. */
export function Locked({ email, invite }: { email: string; invite: boolean }) {
  if (email) return (
    <Page color="tint-0" title="No estás en este torneo">
      <p>{invite ? 'Esa invitación ya se usó o no sirve.' : 'Esta cuenta no está en la lista, o el link está incompleto.'} Si vas a jugar, pedile tu invitación a quien organiza.</p>
      <PasteInvite />
      <div className="hello"><Medal size={170} /></div>
      <SignOut email={email} />
    </Page>
  )
  return (
    <Page color="tint-0" title="Es solo para invitados">
      <p>{invite ? 'Esa invitación ya se usó o no sirve. Si ya te sumaste, entrá con tu cuenta; si no, pedile otra a quien organiza.' : 'Si ya te sumaste, entrá con tu cuenta. Si es tu primera vez, abrí la invitación que te mandaron.'}</p>
      <Login />
      <PasteInvite />
    </Page>
  )
}
const SignOut = ({ email }: { email: string }) => <p className="small">{email} <button className="link" onClick={() => supabase.auth.signOut()}>Salir</button></p>

/** Dos entradas de archivo: con `capture` el teléfono abre directo la cámara de adelante; sin eso, las fotos guardadas. */
export function PhotoButtons({ photo, setPhoto, busy, use, children }: { photo: string; setPhoto: (p: string) => void; busy: boolean; use: () => void; children?: ReactNode }) {
  const [error, setError] = useState('')
  const read = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // así se puede volver a elegir la misma
    if (!file) return
    setError('')
    try { setPhoto(await squarePhoto(file)) } catch { setError('No pudimos abrir esa foto. Probá con otra.') }
  }
  return (
    <>
      {error && <p className="error" role="alert">{error}</p>}
      {photo && <button className="primary" disabled={busy} onClick={use}>Usar esta foto</button>}
      <label className={`pick ${photo ? '' : 'primary'}`}>{photo ? 'Sacar otra' : 'Sacarme una selfie'}<input type="file" accept="image/*" capture="user" onChange={read} /></label>
      {!photo && <label className="pick">Elegir una de mis fotos<input type="file" accept="image/*" onChange={read} /></label>}
      {children}
    </>
  )
}

function Survey({ s, save, mine, all, onDone, close }: Props & { all?: boolean; onDone: () => void; close: () => void }) {
  // A quien ya contestó se le pregunta solo por los juegos que se sumaron. Al guardar dejan de faltar, pero siguen en pantalla hasta salir.
  const [added] = useState(() => all ? [] : newGames(s, mine).map(g => g.id))
  const games = s.games.filter(g => g.enabled && (!added.length || added.includes(g.id)))
  const others = activeOf(s).filter(p => p.id !== mine)
  const [choices, setChoices] = useState<Choices>(() => s.answers[mine] ?? {})
  const [step, setStep] = useState(0)
  const [busy, once] = useOnce()
  const at = Math.min(step, games.length - 1), g = games[at], last = at === games.length - 1
  if (!g) return null
  const picked = (choices[g.id] ?? []).filter(id => others.some(p => p.id === id))
  const toggle = (id: string) => setChoices({ ...choices, [g.id]: picked.includes(id) ? picked.filter(x => x !== id) : [...picked.slice(0, 1), id] })
  const next = () => last
    ? once(async () => { if (await save(() => rpc('submit_survey', { p_tournament: s.tournament.id, p_choices: choices }), '¡Respuestas guardadas!')) onDone() })
    : slide('next', () => setStep(at + 1))
  const pair = g.team_size === 2
  return (
    <Page key={g.id} color={tint(s, g)} step={[at, games.length]} back={at ? () => slide('back', () => setStep(at - 1)) : undefined} close={close}
      title={pair ? `¿Con quién hacés pareja en ${g.name}?` : `¿Contra quién jugás al ${g.name}?`}
      foot={<button className="primary" disabled={busy} onClick={next}>{!picked.length ? 'Me da igual' : last ? 'Enviar' : 'Siguiente'}{!picked.length && last ? ', enviar' : ''}</button>}>
      <p>{added.length > 0 && <b>Es un juego nuevo. </b>}Tocá hasta dos, en orden. {pair ? leagueOf(s, g) ? 'Las parejas son las mismas toda la noche: salen de lo que pidan todos, sumando los juegos.' : 'La pareja se sortea al jugar, y a quien elijas le da más chances.' : 'Es un pedido: los partidos salen por sorteo.'}</p>
      <div className="who">{others.map(p => {
        const n = picked.indexOf(p.id)
        return <button key={p.id} type="button" aria-pressed={n >= 0} onClick={() => toggle(p.id)}><Face index={indexOf(s, p.id)} size={56} />{p.name}<small>{n < 0 ? '\u00a0' : n ? '2ª opción' : '1ª opción'}</small></button>
      })}</div>
      <p className="small">{notStarted(s) ? 'Cuando arranque el torneo' : 'Cuando respondan todos'}, se va a ver qué eligió cada uno.</p>
    </Page>
  )
}

export const drawSeen = (s: Snapshot) => recall('sorteo:' + s.tournament.slug) === s.tournament.survey_done_at

/** El sorteo contado de a un juego: primero el tuyo, después el resto y qué eligió cada uno. */
export function DrawStory({ s, mine, back, go }: Props) {
  const games = s.games.filter(g => g.enabled && s.matches.some(m => m.game_id === g.id))
  const [step, setStep] = useState(0)
  const slug = s.tournament.slug, doneAt = s.tournament.survey_done_at
  useEffect(() => { if (doneAt && games.length) remember('sorteo:' + slug, doneAt) }, [slug, doneAt, games.length])
  if (!doneAt || !games.length) return <Page color="tint-0" back={back} title="Todavía no se sorteó"><p>{notStarted(s) ? 'Los partidos salen cuando arranque el torneo.' : 'Los partidos salen cuando todos respondan con quién quieren jugar.'}</p></Page>
  const chose = (g: Game, x: string, y: string) => (s.answers[x]?.[g.id] ?? []).includes(y)
  const why = (g: Game, x: string, y: string) => chose(g, x, y) && chose(g, y, x) ? 'Se eligieron' : chose(g, x, y) ? `Lo pidió ${nameOf(s, x)}` : chose(g, y, x) ? `Lo pidió ${nameOf(s, y)}` : 'Por sorteo'
  const total = games.length + 1, last = step === total - 1
  const next = <button className="primary" onClick={() => last ? go('hoy') : slide('next', () => setStep(step + 1))}>{last ? 'Ir a mi día' : step ? 'Siguiente juego' : 'Ver los partidos'}</button>
  const frame = { step: [step, total] as [number, number], back: step ? () => slide('back', () => setStep(step - 1)) : undefined, close: back, foot: next }
  const teams = teamsOf(s).sort((a, b) => Number(b.some(p => p.id === mine)) - Number(a.some(p => p.id === mine)))
  if (!step && teams.length) return (
    <Page color="tint-4" title="¡Salieron las parejas!" {...frame}>
      <p>Son las mismas <b>toda la noche</b>. En cada juego, cada pareja juega una vez contra cada una de las otras.</p>
      {teams.map(([x, y]) => {
        const a = games.some(g => chose(g, x.id, y.id)), b = games.some(g => chose(g, y.id, x.id))
        return <div className={`group row${[x.id, y.id].includes(mine) ? ' own' : ''}`} key={x.id}>
          <span className="faces">{[x, y].map(p => <Face key={p.id} index={indexOf(s, p.id)} size={52} />)}</span>
          <span className="grow"><b>{list([x.name, y.name])}</b><small>{a && b ? 'Se eligieron' : a || b ? `Lo pidió ${a ? x.name : y.name}` : 'Por sorteo'}</small></span>
        </div>
      })}
    </Page>
  )
  if (!step) {
    const votes = (p: Player) => s.players.reduce((n, x) => n + games.filter(g => chose(g, x.id, p.id)).length, 0)
    const top = Math.max(0, ...activeOf(s).map(votes)), stars = activeOf(s).filter(p => votes(p) === top)
    return (
      <Page color="tint-4" title="¡Salieron los partidos!" {...frame}>
        {top > 0 ? <>
          <div className="hello faces">{stars.slice(0, 4).map((p, i) => <Face key={p.id} index={indexOf(s, p.id)} size={stars.length > 1 ? 110 : 190} crown={!i && stars.length === 1} />)}</div>
          <p>{stars.length > 1 ? 'Los más pedidos fueron' : 'La persona más pedida fue'} <b>{list(stars.map(p => p.name))}</b>, con {top} {top === 1 ? 'voto' : 'votos'}{stars.length > 1 ? ' cada uno' : ''}.</p>
        </> : <><Seats s={s} /><p>A nadie le importó con quién jugar: salió todo por sorteo.</p></>}
      </Page>
    )
  }
  const g = games[step - 1]
  const matches = s.matches.filter(m => m.game_id === g.id).sort((a, b) => Number(peopleOf(b).includes(mine)) - Number(peopleOf(a).includes(mine)))
  return (
    <Page key={g.id} color={tint(s, g)} title={<><Icon name={gameIcon(g)} size={44} />{g.name}</>} {...frame}>
      {g.team_size === 2 && !hasFixedTeams(matches[0]) && <p>Los equipos de cada partido se sortean al momento de jugar.</p>}
      {matches.map(m => <div className={`group row${peopleOf(m).includes(mine) ? ' own' : ''}`} key={m.id}>
        <span className="faces">{peopleOf(m).map(id => <Face key={id} index={indexOf(s, id)} size={g.team_size === 2 ? 30 : 44} />)}</span>
        <span className="grow"><b>{versus(s, m)}</b>{g.team_size === 1 && <small>{why(g, m.side_a[0], m.side_b[0])}</small>}</span>
      </div>)}
      {hasVotes(g, s.answers) && <details><summary>Qué eligió cada uno</summary>
        {s.players.filter(p => s.answers[p.id]).map(p => { const ids = (s.answers[p.id][g.id] ?? []).filter(id => s.players.some(x => x.id === id)); return <p key={p.id}><b>{p.name}:</b> {ids.length ? ids.map(id => nameOf(s, id)).join(', ') : 'le da igual'}</p> })}
      </details>}
    </Page>
  )
}

/** Qué tipo de usuario es y qué puede hacer. Organiza quien es dueño del torneo. */
const Role = ({ edit }: { edit: boolean }) => (
  <div className={`role${edit ? ' admin' : ''}`}>
    <Icon name={edit ? 'corona' : 'control'} size={30} />
    <span className="grow"><b>{edit ? 'Organizador' : 'Jugador'}</b><small>{edit ? 'Manejás el torneo y podés cargar cualquier resultado' : 'Cargás los resultados de tus partidos'}</small></span>
  </div>
)

/** Mi cuenta: lo que cada uno puede cambiar de sí mismo. */
export function Profile(props: Props & { answerAgain: () => void; join: () => void; /** Volver a ver el recorrido. Sin eso, todavía no se puede. */ tour?: () => void }) {
  const { s, edit, mine, email, save, answerAgain, join, tour } = props
  const [name, setName] = useState<string | null>(null)
  const [photo, setPhoto] = useState('')
  const [picking, setPicking] = useState(false)
  const [busy, once] = useOnce()
  const me = s.players.find(p => p.id === mine)
  if (!me) return <div className="stack">
    {edit && <Role edit />}
    <p>{s.me ? 'Quien organiza marcó que te fuiste. Si volviste, avisale.' : s.tournament.closed_at ? 'El torneo está cerrado y no jugaste con esta cuenta.' : 'Con esta cuenta todavía no te sumaste a jugar.'}</p>
    {missingStep(props) === 'sumarse' && <button className="primary" onClick={join}>Sumarme</button>}
    <SignOut email={email} /></div>
  const send = (image: string | null, said: string) => once(async () => { if (await save(() => rpc('set_photo', { p_tournament: s.tournament.id, p_image: image }), said)) { setPhoto(''); setPicking(false) } })
  return (
    <div className="stack">
      <div className="badge"><Face index={indexOf(s, mine)} size={140} photo={photo || undefined} /><b className="name">{me.name}</b></div>
      <Role edit={edit} />
      {picking ? <>
        <PhotoButtons photo={photo} setPhoto={setPhoto} busy={busy} use={() => send(photo, '¡Foto guardada!')} />
        {me.photo_at && !photo && <Confirm onConfirm={() => send(null, 'Foto borrada')}>Borrar mi foto</Confirm>}
        <button className="link" onClick={() => { setPhoto(''); setPicking(false) }}>Cancelar</button>
      </> : name !== null ? (
        <form className="stack" onSubmit={e => { e.preventDefault(); if (name.trim()) once(async () => { if (await save(() => rpc('set_alias', { p_tournament: s.tournament.id, p_name: name.trim() }), 'Apodo cambiado')) setName(null) }) }}>
          <label>Tu apodo: así te ve todo el torneo<input autoFocus maxLength={24} required value={name} onChange={e => setName(e.target.value)} /></label>
          <button className="primary" disabled={busy}>Guardar apodo</button>
          <button type="button" className="link" onClick={() => setName(null)}>Cancelar</button>
        </form>
      ) : <div className="list">
        <button onClick={() => setName(me.name)}>Cambiar mi apodo<Icon name="more" size={18} /></button>
        <button onClick={() => setPicking(true)}>{me.photo_at ? 'Cambiar mi foto' : 'Ponerme una foto'}<Icon name="more" size={18} /></button>
        {surveyState(s) === 'open' && s.answered.includes(mine) && <button onClick={answerAgain}>Cambiar con quién quiero jugar<Icon name="more" size={18} /></button>}
        {tour && <button onClick={tour}>Ver cómo se usa la app<Icon name="more" size={18} /></button>}
      </div>}
      <SignOut email={email} />
    </div>
  )
}
