import { useCallback, useEffect, useRef, useState } from 'react'
import { useAlbum } from '../lib/album'
import { SPLASH_MS } from '../lib/config'
import { useTournament } from '../lib/db'
import { installed, needsInstall, rememberTournament, stayInBrowser } from '../lib/install'
import { keepPush, pushState } from '../lib/push'
import { announced, asksFor, isGuest, isPlayed } from '../lib/rules'
import type { Match, Snapshot } from '../lib/types'
import { Face, Medal, Photos } from './Face'
import { AddPhoto, AlbumScreen, Gallery, MatchPhotos, PickPhotos, Viewer } from './Gallery'
import { Icon } from './Icon'
import { Install } from './Install'
import { MatchSheet, Matches } from './Matches'
import { Discount, ExpenseDetail, ExpenseForm, Money, PaymentForm } from './Money'
import { layers, Pager, Screen, Sheet, slide, useRoute } from './Nav'
import { Avisos, NewYear, offersPush } from './NewYear'
import { NewGame, Organize, SECTIONS } from './Organize'
import { DrawStory, Locked, opensAlone, Profile, Welcome } from './Story'
import { Table } from './Table'
import { News, Today } from './Today'
import { Tour, tourSeen } from './Tour'
import { Votes } from './Votes'
import { Kickoff, notOpen, Waiting } from './Waiting'
import { firstDraw, gameOf, indexOf, Notice, peopleOf, sentence, tint, type Props, type Save, type Undo } from './shared'

/** Adónde vuelve una pantalla a la que se entró directo con el link. */
const parentOf = (over: string): string => layers(over)[1] ? layers(over)[0] || (over.startsWith('foto/') ? 'galeria' : 'hoy') : over.startsWith('album/') || over === 'elegir' ? 'galeria' : over.startsWith('elegir/') ? 'album/' + over.slice(7) : over === 'espera' ? 'comienzo' : over in SECTIONS ? 'organizar' : over.startsWith('partido/') || over === 'nuevo' ? 'partidos' : /^gasto\/.+\/cambiar$/.test(over) ? over.slice(0, -8) : /^(gasto|pago|reparto)(\/|$)/.test(over) ? 'cuentas' : 'hoy'
/** Pantallas que se abren encima de las secciones; las del dueño, aparte. */
const TITLES: Record<string, string> = { novedades: 'Actividades', perfil: 'Mi cuenta', cuentas: 'Cuentas', gasto: 'Un gasto nuevo', pago: 'Un pago' }
const OWNER: Record<string, string> = { organizar: 'Organizar', nuevo: 'Un juego nuevo', reparto: 'El descuento', ...SECTIONS }

/** El código de la invitación va después del # para que no quede en registros de servidores ni en vistas previas. */
const inviteInUrl = () => location.hash.match(/^#i=([0-9a-f]{32})$/)?.[1] ?? ''

export function TournamentPage({ slug }: { slug: string }) {
  const [invite] = useState(inviteInUrl)
  const { data: s, status, isOwner, email, photos, changed, ready } = useTournament(slug, invite)
  // Queda en la dirección hasta sumarse, por si se recarga a mitad de camino. Después ya no sirve.
  const inside = !!s && !isGuest(s)
  const [install, setInstall] = useState(needsInstall)
  useEffect(() => { if (invite) rememberTournament(slug, invite) }, [slug, invite])
  useEffect(() => { if (inside) rememberTournament(slug) }, [slug, inside])
  useEffect(() => { if (inside && inviteInUrl()) history.replaceState(history.state, '', '#hoy') }, [inside])
  // Al salir de la cuenta no queda nada que ver: quien vuelva a entrar arranca en Hoy.
  const out = status === 'missing' && ready
  useEffect(() => {
    if (out && !inviteInUrl()) history.replaceState(null, '', '#hoy')
    if (out && invite) rememberTournament(slug) // esa invitación ya no sirve
  }, [out, slug, invite])
  // Abrir una invitación con el torneo ya abierto cambia solo el final de la dirección: hay que volver a empezar.
  useEffect(() => {
    const opened = () => { if (inviteInUrl()) location.reload() }
    addEventListener('hashchange', opened)
    return () => removeEventListener('hashchange', opened)
  }, [])
  const [msg, setMsg] = useState('')
  const [undo, setUndo] = useState<Undo | null>(null)
  const [touring, setTouring] = useState(false)
  useEffect(() => { if (s) document.title = s.tournament.name }, [s])
  useEffect(() => { if (msg) { const t = setTimeout(() => setMsg(''), 4000); return () => clearTimeout(t) } }, [msg])

  // Al tocar el aviso de las 12 se abre el saludo. Se saca de la dirección para que no vuelva a salir al recargar.
  const [greet, setGreet] = useState(() => { const asked = location.hash === '#feliz'; if (asked) history.replaceState(history.state, '', '#hoy'); return asked })
  // También al entrar o salir de la cuenta: así los avisos de un partido van al celular de quien juega.
  useEffect(() => { if (ready) keepPush(slug).catch(() => {}) }, [slug, email, ready]) // sin conexión: se prueba la próxima vez
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const told = (e: MessageEvent) => { if (e.data?.go === 'feliz') setGreet(true) }
    navigator.serviceWorker.addEventListener('message', told)
    return () => navigator.serviceWorker.removeEventListener('message', told)
  }, [slug])

  // Cuando respondieron todos y el torneo ya empezó, el primer teléfono de un jugador que se entera sortea los partidos.
  const drawing = useRef('')
  const due = s && s.me && s.tournament.survey_done_at && !s.tournament.closed_at && !notOpen(s) && !s.matches.length ? s.tournament.survey_done_at : ''
  useEffect(() => {
    if (!s || !due || drawing.current === due) return
    drawing.current = due
    // Si falla se vuelve a probar con la próxima actualización.
    firstDraw(s).then(ok => ok && changed(), () => { drawing.current = '' })
  }, [s, due, changed])

  const save: Save = async (action, done = 'Guardado', back) => {
    try { await action(); await changed(); setMsg(done); setUndo(back ?? null); return true }
    catch (e) {
      setMsg(e instanceof Notice ? e.message : 'No se pudo guardar. Revisá la conexión y probá de nuevo.')
      changed() // pudo guardarse una parte: mostrar lo que quedó
      return false
    }
  }
  // Se espera un momento a saber quién entró, para no mostrarle la portada a quien ya tiene cuenta.
  const [waited, setWaited] = useState(false)
  const [seen, setSeen] = useState(false)
  useEffect(() => { const t = setTimeout(() => setWaited(true), 2500); return () => clearTimeout(t) }, [])

  // Al tocar el aviso de Año Nuevo se ve el saludo, aunque se abra en el navegador.
  if (install && !greet && (out || s)) return <Install name={s?.players.find(p => p.id === s.invited)?.name} used={out && !!invite} skip={() => { stayInBrowser(); setInstall(false); setSeen(true) }} />
  // A Boni se lo ve un rato aunque cargue enseguida, salvo que se venga a ver el saludo de Año Nuevo.
  if (!seen && !greet) return <Splash offline={status === 'offline'} onSeen={() => setSeen(true)} />
  if (out) return <Locked email={email} invite={!!invite} />
  // Si todavía no empezó hay que saber quién es: quien organiza entra y los demás esperan.
  if (!s || (!ready && (!waited || notOpen(s)))) return <Splash offline={status === 'offline'} />
  return (
    <Photos value={s.players.map(p => photos[p.id])}>
      <Shell s={s} edit={isOwner} email={email} ready={ready} invite={invite} save={save} undo={undo} offline={status === 'offline'} touring={touring} setTouring={setTouring} />
      <NewYear s={s} open={greet} onClose={() => setGreet(false)} />
      {inside && <Results s={s} hold={!!msg || touring} />}
      {msg && <div className="toast" role="status">{msg}</div>}
    </Photos>
  )
}

/** Mientras carga. Si tarda, lo dice y deja probar de nuevo: nadie queda mirando una pantalla sin salida. */
function Splash({ offline, onSeen }: { offline: boolean; onSeen?: () => void }) {
  // El tiempo corre desde que aparece la imagen; si tarda demasiado en bajar, no se la espera.
  const [shown, setShown] = useState(false)
  const done = useRef(onSeen)
  useEffect(() => { const t = setTimeout(() => setShown(true), 2500); return () => clearTimeout(t) }, [])
  useEffect(() => { if (shown) { const t = setTimeout(() => done.current?.(), SPLASH_MS); return () => clearTimeout(t) } }, [shown])
  const [slow, setSlow] = useState(false)
  useEffect(() => { const t = setTimeout(() => setSlow(true), 8000); return () => clearTimeout(t) }, [])
  return (
    <div className="splash">
      <Medal size={240} onReady={() => setShown(true)} />
      <h1>Boni Day</h1>
      <p role="status">{offline ? 'No se pudo cargar. Revisá la conexión: volvemos a probar solos.' : slow ? 'Está tardando más de lo normal. Puede ser la señal.' : 'Cargando el torneo…'}</p>
      {(offline || slow) && <button onClick={() => location.reload()}>Probar de nuevo</button>}
    </div>
  )
}

/** Anuncia a quien tiene la app abierta cada resultado que queda firme. Con la app cerrada, lo mismo llega como aviso al celular. */
function Results({ s, hold }: { s: Snapshot; hold: boolean }) {
  const before = useRef(s.matches)
  const [queue, setQueue] = useState<Match[]>([])
  useEffect(() => {
    const fresh = announced(before.current, s.matches).filter(m => gameOf(s, m)?.enabled)
    before.current = s.matches
    // Al volver después de un rato puede haber muchos: se muestran los últimos y el resto queda en Actividades.
    if (fresh.length) setQueue(q => [...q, ...fresh].slice(-3))
  }, [s])
  const m = queue[0]
  useEffect(() => {
    if (!m || hold) return
    const t = setTimeout(() => setQueue(q => q.slice(1)), 6000)
    return () => clearTimeout(t)
  }, [m, hold])
  if (!m || hold) return null
  const g = gameOf(s, m), draw = m.score_a === m.score_b
  return (
    <div key={m.id + m.review_at} className={`result row ${tint(s, g)}`} role="status">
      <span className="faces">{(draw ? peopleOf(m) : m.score_a! > m.score_b! ? m.side_a : m.side_b).slice(0, 2).map((id, i) => <Face key={id} index={indexOf(s, id)} size={peopleOf(m).length > 2 ? 44 : 52} crown={!draw && !i} />)}</span>
      <span className="grow"><small>{g.name}</small><b className="name">{sentence(s, m)}</b></span>
    </div>
  )
}

function Shell({ s, edit, email, ready, invite, save, undo, offline, touring, setTouring }: Pick<Props, 'edit' | 'email' | 'save' | 'undo'> & { s: Snapshot; ready: boolean; invite: string; offline: boolean; touring: boolean; setTouring: (on: boolean) => void }) {
  const { tab, over, go, back } = useRoute(parentOf)
  const mine = s.me && s.players.some(p => p.active && p.id === s.me) ? s.me : ''
  const props: Props = { s, edit, save, undo, go, back, mine, email }
  const album = useAlbum(s.tournament.slug, s.tournament.id, s.album ?? '')

  // La entrada se abre sola una vez por visita; después, desde el botón de Hoy.
  const [entry, setEntry] = useState<'auto' | 'open' | 'again' | 'closed'>('auto')
  // La pregunta de un juego que se sumó después espera a que cierre lo que tenga abierto: puede estar votando.
  const alone = entry === 'auto' && ready && opensAlone(props) && !(over && s.answered.includes(mine) && s.players.find(p => p.id === mine)?.photo_at)
  useEffect(() => { if (alone) setEntry('open') }, [alone])
  const close = useCallback(() => slide('back', () => setEntry('closed')), [])
  const join = () => slide('next', () => setEntry('open'))

  // En la app instalada los avisos se ofrecen al entrar; a quien recién se suma, después de la bienvenida. Después la dirección puede haber quedado en esa pantalla.
  const slug = s.tournament.slug
  const [offer, setOffer] = useState(() => offersPush(slug))
  useEffect(() => { if (over === 'avisos' && installed() && pushState(slug) === 'activo') go('hoy') }, [])

  // Tocar el aviso de un partido o de un pago con la app ya abierta.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const told = (e: MessageEvent) => { if (/^(partido\/|cuentas$)/.test(String(e.data?.go))) go(e.data.go) }
    navigator.serviceWorker.addEventListener('message', told)
    return () => navigator.serviceWorker.removeEventListener('message', told)
  }, [go])
  // Si alguien espera una respuesta, la hoja se abre sola, una vez por pedido y sin tapar otra cosa abierta. Después queda en Hoy.
  const shown = useRef(new Set<string>())
  const ask = s.tournament.closed_at ? undefined : asksFor(s, mine, edit)[0], asked = ask ? ask.id + ask.review_at : ''
  // El recorrido sale solo la primera vez que se entra con el torneo empezado, sin tapar otra cosa. Hasta que termina no se abre nada más.
  const calm = !(offer && !isGuest(s)) && !over && !alone && (entry === 'auto' || entry === 'closed')
  const tour = touring || (calm && ready && !!mine && !notOpen(s) && !s.tournament.closed_at && !tourSeen(s)), free = calm && !tour
  useEffect(() => { if (tour) setTouring(true) }, [tour, setTouring])
  // El final lleva al sorteo contado. Termina recién con esa pantalla abierta: si no, en el medio se abriría sola la hoja de un partido.
  useEffect(() => { if (over === 'grupos') setTouring(false) }, [over, setTouring])
  useEffect(() => {
    if (!ask || !free || shown.current.has(asked)) return
    shown.current.add(asked)
    go('partido/' + ask.id)
  }, [asked, free, go])

  // Estaba en la sala de espera y el torneo empezó. Si nunca vio el recorrido, lo saluda el recorrido.
  const waiting = !edit && !isGuest(s) && notOpen(s)
  const [kickoff, setKickoff] = useState(false)
  const waited = useRef(false)
  useEffect(() => { if (waiting) waited.current = true; else if (waited.current) { waited.current = false; if (!s.tournament.opened_at) return; if (tourSeen(s)) setKickoff(true); else if (over) go('hoy') } }, [waiting])

  const [base, top] = layers(over)
  const match = base.startsWith('partido/') ? base.slice(8) : '', shots = base.startsWith('album/'), picking = /^elegir(\/|$)/.test(base)
  const photo = top.startsWith('foto/') ? top.slice(5) : '', above = (x: string) => go(base ? `${base}/${x}` : x)
  const [spent, changing] = base.startsWith('gasto/') ? base.slice(6).split('/') : []
  const title = spent ? changing ? 'Cambiar el gasto' : s.expenses.find(x => x.id === spent)?.kind === 'payment' ? 'Un pago' : 'Un gasto' : TITLES[base] ?? (edit ? OWNER[base] : undefined)
  // Una dirección vieja, o de una pantalla que no es para esta cuenta: a Hoy, que si no quedaría todo trabado.
  const lost = ready && !!over && over !== 'avisos' && over !== 'grupos' && !title && !match && !shots && !picking && !photo && !(top === 'camara' && mine) && !(over === 'espera' && edit) && !(over === 'votar' && waiting)
  useEffect(() => { if (lost) go('hoy') }, [lost, go])

  if (alone || (entry !== 'auto' && entry !== 'closed')) return <Welcome {...props} ready={ready} invite={invite} redo={entry === 'again'} done={close} />
  if (offer && ready && !isGuest(s)) return <Avisos slug={slug} done={() => { setOffer(false); if (over === 'avisos') go('hoy') }} />
  if (over === 'avisos') return <Avisos slug={slug} done={back} />
  if (waiting) return <>
    <div inert={base === 'perfil' || base === 'votar'}><Waiting {...props} join={join} offline={offline} /></div>
    {base === 'perfil' && <Screen title="Mi cuenta" back={back}><Profile {...props} answerAgain={() => slide('next', () => setEntry('again'))} join={join} /></Screen>}
    {base === 'votar' && <Screen title="Los juegos" back={back}><Votes {...props} /></Screen>}
  </>
  if (kickoff) return <Kickoff s={s} done={() => slide('next', () => setKickoff(false))} />
  if (over === 'espera' && edit) return <Waiting {...props} join={join} preview />
  if (over === 'grupos') return <DrawStory {...props} />

  const on = s.matches.filter(m => s.games.some(g => g.enabled && g.id === m.game_id)), played = on.filter(isPlayed).length
  return (
    <>
      <div className="shell" inert={!!over || tour}>
        <header>
          <div className="grow"><h1>{s.tournament.name}</h1>{offline ? <p>Sin conexión: puede estar desactualizado</p> : on.length > 0 && <p>Van {played} de {on.length} partidos</p>}</div>
          {edit && <button className="round" aria-label="Organizar" onClick={() => go('organizar')}><Icon name="ajustes" /></button>}
          {mine ? <button className="round me" aria-label="Mi cuenta" onClick={() => go('perfil')}><Face index={indexOf(s, mine)} size={44} /></button>
            : <button className="link" onClick={() => go('perfil')}>Mi cuenta</button>}
        </header>
        <Pager tab={tab} onTab={go} camera={mine ? () => go('camara') : undefined}>
          <Today {...props} join={join} album={album} />
          <Matches {...props} />
          <Table {...props} />
          <Gallery {...props} album={album} above={above} />
        </Pager>
      </div>
      {shots && <AlbumScreen key={base} {...props} album={album} only={base.slice(6)} above={above} covered={!!top} />}
      {picking && <PickPhotos key={base} s={s} album={album} only={base.slice(7)} back={back} />}
      {title && <Screen key={base} title={title} back={back}>
        {base === 'perfil' ? <Profile {...props} answerAgain={() => slide('next', () => setEntry('again'))} join={join} tour={() => { go('hoy'); setTouring(true) }} />
          : base === 'novedades' ? <News {...props} />
          : base === 'nuevo' ? <NewGame s={s} save={save} onDone={back} />
          : base === 'cuentas' ? <Money {...props} />
          : base === 'gasto' ? <ExpenseForm {...props} />
          : spent ? changing ? <ExpenseForm {...props} id={spent} /> : <ExpenseDetail {...props} id={spent} />
          : base === 'pago' ? <PaymentForm {...props} />
          : base === 'reparto' ? <Discount {...props} />
          : <Organize {...props} section={base} />}
      </Screen>}
      {match && <Sheet label="Partido" onClose={back}><MatchSheet key={match} {...props} id={match} />{ask?.id !== match && <MatchPhotos key={'fotos' + match} {...props} album={album} match={match} above={above} />}</Sheet>}
      {photo && <Viewer key={photo} {...props} album={album} id={photo} match={match} only={base.slice(6)} />}
      {top === 'camara' && mine && <Sheet label="Sumar una foto" onClose={back}><AddPhoto {...props} game={base.slice(6)} /></Sheet>}
      {tour && <Tour s={s} mine={mine} go={go} away={!!over} done={() => setTouring(false)} />}
    </>
  )
}
