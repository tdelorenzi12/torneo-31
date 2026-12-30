import { useEffect, useState, type FormEvent } from 'react'
import { insideOtherApp, install, installed, inviteIn, isApple, useInstall } from '../lib/install'
import { Face } from './Face'
import { Icon } from './Icon'
import { Page } from './Story'

/** Los pasos a mano, los únicos que hay en los celulares que no dejan instalar con un botón. */
export const HomeSteps = () => isApple() ? (
  <ol className="how">
    <li><span>Tocá <b>Compartir</b> <Icon name="compartir" size={22} />. Si no lo ves, está en los tres puntitos <Icon name="puntos" size={22} /></span></li>
    <li><span>Bajá y elegí <b>Agregar a inicio</b>. Si no aparece, tocá Ver más.</span></li>
    <li><span>Tocá <b>Agregar</b>. Si dice Abrir como app, dejalo prendido.</span></li>
    <li><span>Salí de acá y abrí <b>Boni Day</b> desde el ícono nuevo.</span></li>
  </ol>
) : (
  <ol className="how">
    <li><span>Tocá los <b>tres puntitos</b> <Icon name="puntos" size={22} /> del navegador.</span></li>
    <li><span>Elegí <b>Instalar</b> o <b>Agregar a pantalla principal</b>.</span></li>
    <li><span>Salí de acá y abrí <b>Boni Day</b> desde el ícono nuevo.</span></li>
  </ol>
)

/** Lo primero que ve en el celular quien abre el link: la app se instala y se usa desde su ícono. No dice nada del torneo. */
export function Install({ name, used, skip }: { name?: string; used: boolean; skip: () => void }) {
  const state = useInstall()
  const [byHand, setByHand] = useState(isApple)
  const [copied, setCopied] = useState<'' | 'si' | 'no'>('')
  useEffect(() => { if (!isApple()) navigator.serviceWorker?.register('/sw.js').catch(() => {}) }, [])
  const stay = <button className="link" onClick={skip}>No me sale: seguir en el navegador</button>

  if (insideOtherApp()) {
    const copy = () => navigator.clipboard.writeText(location.href).then(() => setCopied('si'), () => setCopied('no'))
    const outside = `intent://${location.host}${location.pathname}${location.hash}#Intent;scheme=https;end`
    return (
      <Page color="cover setup" title="Abrilo en tu navegador" foot={<>
        {!isApple() && <a className="pick primary" href={outside}>Abrir en el navegador</a>}
        <button className={isApple() ? 'primary' : ''} onClick={copy}>{copied === 'si' ? '¡Link copiado!' : 'Copiar el link'}</button>
        {stay}
      </>}>
        <p>Desde acá no se puede instalar Boni Day.</p>
        <p>Tocá los tres puntitos y elegí <b>abrir en el navegador</b>. Si no está, copiá el link y pegalo en el navegador de siempre.</p>
        {copied === 'no' && <p role="alert">No se pudo copiar. Mantené apretado el link en el mensaje y elegí Copiar.</p>}
        <div className="hello"><Face index={0} size={170} crown /></div>
      </Page>
    )
  }
  if (state === 'instalada') return (
    <Page color="cover setup" title="¡Ya casi!">
      <p>Boni Day se está instalando. En unos segundos aparece su ícono en tu celular: <b>seguí desde ahí</b>.</p>
      <div className="hello"><img className="app-icon" src="/icon-512.png" alt="El ícono de Boni Day" /></div>
    </Page>
  )
  const button = state === 'lista'
    ? <button className="primary" onClick={() => install().catch(() => {}).then(() => setByHand(true))}>Instalar</button>
    : !byHand && <button className="primary" onClick={() => setByHand(true)}>Instalar</button>
  return (
    <Page color="cover setup" title="Instalá Boni Day" foot={<>{button}<p>¿Ya la instalaste? Abrila desde su ícono.</p>{stay}</>}>
      <p>{used ? 'Esa invitación ya se usó o no sirve. Si ya te sumaste, entrá desde la app con tu cuenta.'
        : name ? <><b>{name}</b>, esta es tu invitación. Instalá la app y entrá desde su ícono.</> : 'Se instala en un minuto y se usa desde su ícono.'}</p>
      {byHand && state !== 'lista' ? <HomeSteps /> : <div className="hello"><img className="app-icon" src="/icon-512.png" alt="" /></div>}
    </Page>
  )
}

/** En la app instalada un link nuevo se abre en el navegador, no acá: por eso se puede pegar. */
export function PasteInvite() {
  const [text, setText] = useState('')
  const [wrong, setWrong] = useState(false)
  if (!installed()) return null
  const open = (e: FormEvent) => {
    e.preventDefault()
    const to = inviteIn(text)
    if (!to) return setWrong(true)
    // Si es el mismo torneo cambia solo el final de la dirección, y eso no vuelve a cargar.
    history.replaceState(null, '', to)
    location.reload()
  }
  return (
    <details className="paste"><summary>Tengo una invitación</summary>
      <form className="stack" onSubmit={open}>
        <label>Copiá el mensaje que te mandaron y pegalo acá<input required autoComplete="off" enterKeyHint="go" value={text} onChange={e => { setText(e.target.value); setWrong(false) }} /></label>
        {wrong && <p className="error" role="alert">Ahí no hay una invitación. Copiá el mensaje entero y probá de nuevo.</p>}
        <button className="primary">Usar mi invitación</button>
      </form>
    </details>
  )
}
