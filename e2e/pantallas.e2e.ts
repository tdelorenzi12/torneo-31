import { expect, test, type Page } from '@playwright/test'
import { direccion, escenas, preludio, respuesta } from './escenas'
import { album, torneo } from './torneo'

const link = `/t/${torneo.tournament.slug}`
let errors: string[]

/** Reemplaza a Supabase: `answer` es lo que devuelve get_tournament. Lo demás de afuera no sale. */
async function fakeBase(page: Page, answer: unknown) {
  await page.route(url => url.hostname !== 'localhost', route => {
    const url = route.request().url(), headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
    if (url.includes('/rpc/get_tournament')) return route.fulfill({ json: answer, headers })
    if (url.includes('/rpc/get_album')) return route.fulfill({ json: album, headers })
    if (url.includes('/storage/v1/object/fotos/')) return route.fulfill({ path: 'public/app-64.png', headers })
    return route.abort()
  })
  await page.routeWebSocket(/base\.invalid/, () => {})
}

/** Como si se hubiera abierto desde el ícono de la pantalla de inicio. */
const fromIcon = (page: Page) => page.addInitScript(() => {
  Object.defineProperty(navigator, 'standalone', { value: true })
  // Según el navegador de pruebas, el permiso de avisos arranca negado: acá siempre está sin preguntar.
  Object.defineProperty(Notification, 'permission', { value: 'default' })
})
const code = '0123456789abcdef0123456789abcdef'

test.beforeEach(({ page }, info) => {
  errors = []
  page.on('pageerror', e => errors.push(e.message))
  // Algo que la política de vercel.json no deja pasar: en el teléfono fallaría en silencio.
  page.on('console', m => { if (/Content Security Policy/i.test(m.text())) errors.push(m.text()) })
  // El recorrido tiene su propia prueba: en las demás ya lo vieron.
  if (!info.title.includes('el recorrido')) return page.addInitScript(k => localStorage.setItem(k, '1'), 'recorrido:' + torneo.tournament.slug)
})
test.afterEach(() => expect(errors).toEqual([]))

test('un jugador recorre las cuatro secciones y las actividades', async ({ page }) => {
  await fromIcon(page)
  await page.clock.setFixedTime(new Date('2026-12-31T18:00:00Z')) // hay textos que dependen del día
  await fakeBase(page, { ...torneo, me: torneo.players[0].id })
  await page.addInitScript(k => localStorage.setItem(k, '1'), 'sinfoto:' + torneo.tournament.slug)
  await page.goto(link)
  await page.getByRole('button', { name: 'Cerrar' }).click() // la app instalada ofrece los avisos al entrar
  await expect(page.getByText('Van 1 de 3 partidos')).toBeVisible()

  const nav = page.getByRole('navigation', { name: 'Secciones' })
  for (const [name, text] of [['Inicio', 'FIFA'], ['Partidos', 'Beto'], ['Tabla', 'Maximiliano Fernández'], ['Galería', 'La noche']]) {
    await nav.getByRole('button', { name }).click()
    await expect(nav.getByRole('button', { name })).toHaveAttribute('aria-current', 'page')
    const section = page.getByRole('region', { name, exact: true })
    await expect(section).toContainText(text)
    await expect(section).toBeInViewport({ ratio: 0.9 })
    const extra = await section.evaluate(el => el.scrollWidth - el.clientWidth)
    expect(extra, `${name} se sale de la pantalla`).toBeLessThanOrEqual(0)
  }
  await expect(page.getByRole('button', { name: 'Organizar' })).toHaveCount(0)

  // Cuentas se abre solo desde Inicio, con el saldo a la vista, y no es una sección.
  await nav.getByRole('button', { name: 'Inicio' }).click()
  await expect(nav.getByRole('button', { name: 'Cuentas' })).toHaveCount(0)
  await page.getByRole('region', { name: 'Inicio', exact: true }).getByRole('button', { name: 'Cuentas Debés $10.000' }).click()
  await expect(page.getByText('Le tenés que pagar a Beto')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Cambiar el descuento del campeón' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Volver' }).click()

  await page.goto(link + '#novedades')
  // Hoy también muestra la última actividad, y durante la transición están las dos.
  await expect(page.getByText('Arrancamos a las 15').last()).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Notificaciones' }).last()).toBeVisible()
})

test('Actividades va primero y un resultado confirmado se anuncia una sola vez', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-31T18:00:00Z') }) // la invitación a los avisos sale hasta Año Nuevo
  await fromIcon(page)
  await page.addInitScript(k => localStorage.setItem(k, '1'), 'sinfoto:' + torneo.tournament.slug)
  const dato = { ...torneo, me: torneo.players[0].id, matches: structuredClone(torneo.matches) as object[] }
  await fakeBase(page, dato)
  await page.goto(link)
  await page.getByRole('button', { name: 'Cerrar' }).click()
  await expect(page.locator('.today > *').first()).toContainText('Actividades')
  const leer = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  const cargado = { ...torneo.matches[1], score_a: 0, score_b: 1, played_at: '2026-12-31T16:00:00Z', review: 'pending', loaded_by: torneo.players[3].id, review_at: '2026-12-31T16:00:00Z' }
  dato.matches[1] = cargado
  await leer()
  await expect(page.locator('.today > *').first()).toContainText('FIFA: Dani le ganó a Maximiliano Fernández (falta confirmar)')
  await expect(page.locator('.result')).toHaveCount(0)
  dato.matches[1] = { ...cargado, review: 'ok', review_at: '2026-12-31T16:01:00Z' }
  await leer()
  await expect(page.locator('.result')).toContainText('Dani le ganó a Maximiliano Fernández')
  await expect(page.locator('.today > *').first()).not.toContainText('falta confirmar')
  await expect(page.locator('.result')).toHaveCount(0, { timeout: 9000 })
  await leer()
  await page.waitForTimeout(500)
  await expect(page.locator('.result')).toHaveCount(0)
})

test('se anuncian los juegos propuestos, las fotos y los equipos, sin repetir ni contarle a cada uno lo suyo', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('en-el-navegador', '1'))
  const [yo, beto, , dani] = torneo.players.map(p => p.id)
  const players = torneo.players.map(p => ({ ...p, linked: true, photo_at: '2026-12-31T12:00:00Z' }))
  const dato = { ...torneo, me: yo, players, matches: [] as object[], answered: [yo], album: null as string | null, tournament: { ...torneo.tournament, opened_at: null as string | null } }
  const votos = { games: {}, ideas: [{ id: 'a', name: 'Pool', by: [beto], declined: false, game: null, off: null }] }
  const fotos = { photos: [...album.photos] }
  await fakeBase(page, dato)
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
  await page.route(/rpc\/get_votes/, r => r.fulfill({ json: votos, headers }))
  await page.route(/rpc\/get_album/, r => r.fulfill({ json: fotos, headers }))
  const leer = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))), cartel = page.locator('.result')
  await page.goto(link)
  await expect(page.getByRole('heading', { name: 'Ya va a comenzar' })).toBeVisible()
  await page.waitForTimeout(500)
  await expect(cartel).toHaveCount(0)

  // En la sala de espera: la que propuso otro sí, la propia no.
  votos.ideas.push({ ...votos.ideas[0], id: 'b', name: 'Truco', by: [dani] }, { ...votos.ideas[0], id: 'c', name: 'Tejo', by: [yo] })
  await leer()
  await expect(cartel).toHaveText('Dani propuso TrucoAndá a votarlo')
  await expect(cartel).toHaveCount(0, { timeout: 9000 })

  // Empezó: lo que ya estaba no se anuncia.
  dato.tournament.opened_at = '2026-12-31T12:00:00Z'; dato.matches = torneo.matches; dato.album = '2 a'
  await leer()
  await page.getByRole('button', { name: '¡A jugar!' }).click()
  await page.waitForTimeout(500)
  await expect(cartel).toHaveCount(0)
  fotos.photos = [{ ...album.photos[0], id: 'n1', by: beto }, { ...album.photos[0], id: 'n2', by: beto }, { ...album.photos[0], id: 'n3', by: yo }, ...album.photos]
  dato.album = '5 b'
  await leer()
  await expect(cartel).toHaveText('Beto subió 2 fotosAndá a verlas')
  await expect(cartel).toHaveCount(0, { timeout: 9000 })
  dato.matches = torneo.matches.map((m, i) => i === 2 ? { ...m, teams_at: '2026-12-31T18:00:00Z' } : m)
  await leer()
  await expect(cartel).toHaveText('Arranca MetegolAna y Maximiliano Fernández vs. Beto y Dani')
  // Otra foto enseguida espera su turno.
  fotos.photos = [{ ...album.photos[0], id: 'n4', by: dani }, ...fotos.photos]; dato.album = '6 c'
  await expect(cartel).toHaveCount(0, { timeout: 9000 })
  await leer()
  await page.waitForTimeout(800)
  await expect(cartel).toHaveCount(0)
})

test('la campanita cuenta lo que falta leer, lleva a cada cosa y no se repite', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('en-el-navegador', '1'))
  const [yo, beto, , dani] = torneo.players.map(p => p.id)
  const players = torneo.players.map(p => ({ ...p, linked: true, photo_at: '2026-12-31T12:00:00Z' }))
  const dato = { ...torneo, me: yo, players, news: [] as object[], expenses: [], matches: [] as object[], answered: [yo], album: null as string | null, tournament: { ...torneo.tournament, opened_at: null as string | null, started_at: null as string | null } }
  const idea = { id: 'a', name: 'Pool', by: [beto], who: beto, at: '2026-12-30T22:00:00Z', declined: false, game: null, off: null }
  await fakeBase(page, dato)
  await page.route(/rpc\/get_votes/, r => r.fulfill({ json: { games: {}, ideas: [idea, { ...idea, id: 'b', name: 'Truco', by: [dani], who: dani, at: '2026-12-30T23:00:00Z' }, { ...idea, id: 'c', name: 'Tejo', by: [yo], who: yo }] }, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } }))
  const campana = (n: number) => page.getByRole('button', { name: n ? `Notificaciones, ${n} sin leer` : 'Notificaciones', exact: true })
  await page.goto(link)
  await campana(2).click()
  await expect(page.locator('.notices .line')).toHaveCount(3)
  await expect(page.locator('.notices .fresh')).toHaveText([/Dani propuso Truco/, /Beto propuso Pool/])
  await page.getByRole('button', { name: /Dani propuso Truco/ }).click()
  await expect(page.getByRole('heading', { name: 'Los juegos' })).toBeVisible()
  await page.getByRole('button', { name: 'Volver' }).click()
  await page.getByRole('button', { name: 'Volver' }).click()
  await expect(campana(0)).toBeVisible()
  await campana(0).click()
  await expect(page.locator('.notices .fresh')).toHaveCount(0)

  // Con el torneo empezado: un resultado, las dos fotos de la prueba y el arranque. Las propuestas ya no están.
  dato.tournament.opened_at = '2026-12-31T12:00:00Z'; dato.tournament.started_at = '2026-12-31T13:00:00Z'; dato.matches = torneo.matches; dato.album = '2 a'
  await page.goto(link + '?empezo')
  await campana(4).click() // la otra foto es propia
  await expect(page.locator('.notices .line')).toHaveText([/Beto subió una foto/, /FIFA: Ana le ganó a Beto 3 a 1/, /Arrancó el torneo/, /Se abrió la app/])
  await page.locator('.notices .line', { hasText: 'FIFA: Ana' }).click()
  await expect(page.getByRole('dialog', { name: 'Partido' })).toBeVisible()
})

test('sin invitación solo se puede entrar con una cuenta', async ({ page }) => {
  await fromIcon(page)
  await fakeBase(page, null)
  await page.goto(link)
  await expect(page.getByRole('heading', { name: 'Es solo para invitados' })).toBeVisible()
  await expect(page.getByLabel('Mail')).toBeVisible()
  await expect(page.getByRole('button', { name: /crear cuenta/ })).toHaveCount(0)
})

test('con el link del grupo cada uno elige su nombre entre los que faltan', async ({ page }) => {
  const [ana, beto, maxi, dani] = torneo.players
  const answer = { ...torneo, matches: [], tournament: { ...torneo.tournament, opened_at: null }, group: { guess: dani.id }, players: [{ ...ana, linked: true }, beto, maxi, dani] }
  await page.addInitScript(preludio({ nombre: '' }, 'sb-base-auth-token'))
  await page.route(url => url.hostname !== 'localhost', route => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, *' }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (route.request().url().includes('/rpc/join_tournament')) return route.fulfill({ status: 400, json: { code: 'P0001', message: 'Ese nombre ya lo tomó otra persona. Elegí el tuyo.' }, headers: cors })
    return route.fulfill({ json: respuesta({ nombre: '', datos: answer }, route.request().url()), headers: cors })
  })
  await page.routeWebSocket(/base\.invalid/, () => {})
  await page.goto(`${link}#i=${code}`)
  await expect(page.getByRole('heading', { name: '¿Quién sos?' })).toBeVisible()
  await expect(page.locator('.who button')).toHaveText(['Dani¿Sos vos?', 'Beto', 'Maximiliano Fernández'])
  await expect(page.getByRole('button', { name: /No estoy|Cerrar/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Beto' }).click()
  await page.getByRole('button', { name: 'Prefiero este personaje' }).click()
  await expect(page.getByLabel(/Tu apodo/)).toHaveValue('Beto')
  // Otra persona eligió Beto justo antes: se avisa y se vuelve a la lista.
  answer.players = [{ ...ana, linked: true }, { ...beto, linked: true }, maxi, dani]
  const asked = page.waitForRequest(r => r.url().includes('/rpc/join_tournament'))
  await page.getByRole('button', { name: 'Sumarme' }).click()
  expect((await asked).postDataJSON()).toMatchObject({ p_player: beto.id, p_invite: code })
  await expect(page.getByText('lo acaba de elegir otra persona')).toBeVisible()
  await expect(page.locator('.who button')).toHaveCount(2)
})

test('la invitación saluda a su dueño y deja crear la cuenta', async ({ page }) => {
  await fakeBase(page, { ...torneo, invited: torneo.players[1].id })
  await fromIcon(page)
  const asked = page.waitForRequest(r => r.url().includes('/rpc/get_tournament'))
  await page.goto(`${link}#i=${code}`)
  expect((await asked).postDataJSON().p_invite).toBe(code)
  await expect(page.getByText('Esta invitación es para Beto')).toBeVisible()
  expect(await page.locator('.boni').evaluate((i: HTMLImageElement) => i.decode().then(() => i.naturalWidth))).toBeGreaterThan(0)
  expect(page.url()).toContain('#i=' + code)
  await page.getByRole('button', { name: 'Sumarme' }).click()
  await expect(page.getByRole('button', { name: 'Crear cuenta', exact: true })).toBeVisible()
})

test('sin conexión avisa y sigue probando', async ({ page }) => {
  await page.route(url => url.hostname !== 'localhost', route => route.abort())
  await page.goto(link)
  await expect(page.getByText('No se pudo cargar')).toBeVisible()
})

test('quien ya tiene cuenta y abre con mala señal no queda afuera ni esperando sin salida', async ({ page }) => {
  await fromIcon(page)
  await page.clock.install({ time: new Date('2026-12-31T18:00:00Z') })
  // La sesión está vencida y renovarla nunca contesta: es lo que pasa al abrir la app con la señal cortada.
  await page.addInitScript(() => localStorage.setItem('sb-base-auth-token', JSON.stringify({ access_token: 'a.b.c', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: 1, user: { id: 'u', email: 'ana@prueba.com' } })))
  await fakeBase(page, null)
  await page.route(/\/auth\/v1\/token/, () => {})
  await page.goto(link)
  await expect(page.getByText('Cargando el torneo…')).toBeVisible()
  await page.clock.runFor(9000)
  await expect(page.getByRole('button', { name: 'Probar de nuevo' })).toBeVisible()
  // Pasado el tiempo de todos los intentos, sigue sin saberse quién es: no es lo mismo que no estar invitado.
  for (let i = 0; i < 12; i++) await page.clock.runFor(10000)
  await expect(page.getByText('Es solo para invitados')).toHaveCount(0)
  await expect(page.getByText('No se pudo cargar')).toBeVisible()
  // Vuelve la señal: entra solo, sin tocar nada.
  await page.unroute(/\/auth\/v1\/token/)
  await page.route(/\/auth\/v1\/token/, route => route.fulfill({ json: { access_token: 'a.b.c', refresh_token: 's', token_type: 'bearer', expires_in: 3600, expires_at: 1798750000, user: { id: 'u', email: 'ana@prueba.com' } }, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } }))
  await page.route(/get_tournament/, route => route.fulfill({ json: { ...torneo, me: torneo.players[0].id }, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } }))
  // De a poco: si el reloj simulado salta 10 segundos juntos, corta el pedido antes de que llegue la respuesta.
  await expect(async () => {
    await page.clock.runFor(3000)
    await expect(page.getByRole('navigation', { name: 'Secciones' })).toBeVisible({ timeout: 100 })
  }).toPass({ intervals: [50], timeout: 20000 })
})

test('al abrir se aprecia a Boni aunque todo cargue enseguida', async ({ page }) => {
  await fromIcon(page)
  await page.clock.install({ time: new Date('2026-12-31T18:00:00Z') })
  await page.clock.pauseAt(new Date('2026-12-31T18:00:01Z'))
  await fakeBase(page, { ...torneo, me: torneo.players[0].id })
  const answered = page.waitForResponse(/get_tournament/)
  await page.goto(link)
  await answered
  await page.waitForTimeout(300) // con el reloj de la app parado, esto es tiempo de verdad
  await expect(page.getByText('Cargando el torneo…')).toBeVisible()
  await page.clock.runFor(6000)
  await expect(page.getByText('Cargando el torneo…')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: torneo.tournament.name })).toBeVisible()
})

test('la entrada pide el mail', async ({ page }) => {
  await fakeBase(page, null)
  await page.goto('/')
  await expect(page.getByLabel('Mail')).toBeVisible()
})

test('en el celular el link hace instalar la app, y queda una salida', async ({ page }) => {
  await fakeBase(page, { ...torneo, invited: torneo.players[1].id })
  await page.goto(`${link}#i=${code}`)
  await expect(page.getByRole('heading', { name: 'Instalá Boni Day' })).toBeVisible()
  await expect(page.getByText('Beto, esta es tu invitación')).toBeVisible()
  await expect(page.getByText('Agregar a inicio')).toBeVisible()
  // El ícono guarda esta dirección: tiene que llevar la invitación, y el manifiesto no puede cambiarla.
  expect(page.url()).toContain('#i=' + code)
  const manifest = await page.evaluate(async () => (await fetch(document.querySelector<HTMLLinkElement>('link[rel=manifest]')!.href)).json())
  expect(manifest.start_url).toBeUndefined()
  await page.getByRole('button', { name: /seguir en el navegador/ }).click()
  await expect(page.getByText('Esta invitación es para Beto')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Esta invitación es para Beto')).toBeVisible()
})

test('sin invitación, instalar no cuenta nada del torneo', async ({ page }) => {
  await fakeBase(page, null)
  await page.goto(link)
  await expect(page.getByRole('heading', { name: 'Instalá Boni Day' })).toBeVisible()
  await expect(page.locator('body')).not.toContainText(torneo.tournament.name)
})

test('la app instalada acepta una invitación pegada', async ({ page }) => {
  await fromIcon(page)
  await fakeBase(page, null)
  await page.goto(link)
  await page.getByText('Tengo una invitación').click()
  await page.getByLabel(/Copiá el mensaje/).fill('hola')
  await page.getByRole('button', { name: 'Usar mi invitación' }).click()
  await expect(page.getByText('Ahí no hay una invitación')).toBeVisible()
  await page.unrouteAll()
  await fakeBase(page, { ...torneo, invited: torneo.players[1].id })
  await page.getByLabel(/Copiá el mensaje/).fill(`Beto, esta es tu invitación: https://boni-day.vercel.app${link}#i=${code}`)
  await page.getByRole('button', { name: 'Usar mi invitación' }).click()
  await expect(page.getByText('Esta invitación es para Beto')).toBeVisible()
})

test.describe('en un celular que deja instalar con un botón', () => {
  test.use({ userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36' })

  test('instala, y el ícono sigue desde la invitación', async ({ page, context }) => {
    await fakeBase(page, { ...torneo, invited: torneo.players[1].id })
    await page.goto(`${link}#i=${code}`)
    await page.getByRole('button', { name: 'Instalar', exact: true }).click()
    await expect(page.getByText('Agregar a pantalla principal')).toBeVisible()
    const manifest = await page.evaluate(async () => (await fetch(document.querySelector<HTMLLinkElement>('link[rel=manifest]')!.href)).json())
    expect(manifest.start_url).toBe('/')
    await page.evaluate(() => dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt: async () => { dispatchEvent(new Event('appinstalled')) } })))
    await expect(page.getByText('Agregar a pantalla principal')).toHaveCount(0)
    await page.getByRole('button', { name: 'Instalar', exact: true }).click()
    await expect(page.getByRole('heading', { name: '¡Ya casi!' })).toBeVisible()

    const app = await context.newPage()
    await fromIcon(app)
    await fakeBase(app, { ...torneo, invited: torneo.players[1].id })
    await app.goto('/')
    await expect(app.getByText('Esta invitación es para Beto')).toBeVisible()
    expect(app.url()).toContain(`${link}#i=${code}`)
  })
})

test.describe('adentro de otra aplicación', () => {
  test.use({ userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36' })
  test('manda al navegador con la invitación', async ({ page }) => {
    await fakeBase(page, { ...torneo, invited: torneo.players[1].id })
    await page.goto(`${link}#i=${code}`)
    await expect(page.getByRole('link', { name: 'Abrir en el navegador' })).toHaveAttribute('href', `intent://localhost:4174${link}#i=${code}#Intent;scheme=https;end`)
  })
})

test.describe('en una computadora', () => {
  test.use({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36', isMobile: false, hasTouch: false })
  test('se usa en el navegador', async ({ page }) => {
    await fakeBase(page, null)
    await page.goto(link)
    await expect(page.getByRole('heading', { name: 'Es solo para invitados' })).toBeVisible()
  })
})

test('si el rival cargó un resultado, la pregunta se abre sola; si no coinciden, cada uno ve las dos versiones', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('en-el-navegador', '1'))
  const [ana, beto, , dani] = torneo.players.map(p => p.id), [duel, ...rest] = torneo.matches
  const players = torneo.players.map(p => ({ ...p, linked: true, photo_at: '2026-12-31T12:00:00Z' }))
  const see = (me: string, match: object) => ({ ...torneo, me, players, matches: [{ ...duel, loaded_by: ana, review_at: '2026-12-31T15:00:00Z', ...match }, ...rest] })
  await fakeBase(page, see(beto, { review: 'pending' }))
  await page.goto(link)
  const sheet = page.getByRole('dialog', { name: 'Partido' })
  await expect(sheet.getByText('Ana le ganó a Beto 3 a 1')).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Sí, fue así' })).toBeVisible()
  await sheet.getByRole('button', { name: 'No, salió distinto' }).click()
  await expect(sheet.getByRole('heading', { name: '¿Cómo salió, entonces?' })).toBeVisible()

  await page.unrouteAll()
  await fakeBase(page, see(dani, { review: 'disputed', alt_a: 1, alt_b: 3, alt_by: beto, referee: dani }))
  await page.goto(link + '?otro')
  await expect(sheet.getByRole('button', { name: 'Tocá lo que pasó' })).toBeDisabled()
  await sheet.getByRole('button', { name: 'Beto le ganó a Ana 3 a 1' }).click()
  await expect(sheet.getByRole('button', { name: 'Fue así', exact: true })).toBeEnabled()
})

test('la cámara pregunta de qué es la foto, y el álbum la muestra en su momento', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('en-el-navegador', '1'))
  const players = torneo.players.map(p => ({ ...p, linked: true, photo_at: '2026-12-31T12:00:00Z' }))
  await fakeBase(page, { ...torneo, players, me: torneo.players[0].id })
  await page.goto(link)
  await page.getByRole('navigation').getByRole('button', { name: 'Sumar una foto' }).click()
  const add = page.getByRole('dialog', { name: 'Sumar una foto' })
  await expect(add.getByRole('button', { name: 'La noche' })).toHaveAttribute('aria-pressed', 'true')
  await add.getByRole('button', { name: 'FIFA' }).click()
  await expect(add.getByRole('button', { name: 'FIFA' })).toHaveAttribute('aria-pressed', 'true')
  await page.goBack()
  await expect(add).toHaveCount(0)

  await page.getByRole('button', { name: /El álbum/ }).click()
  await page.getByRole('region', { name: 'FIFA' }).getByRole('button', { name: /Foto de Ana, FIFA/ }).click()
  const viewer = page.getByRole('dialog', { name: 'Foto' })
  await expect(viewer.getByRole('img', { name: /Foto de Ana/ })).toBeInViewport()
  await expect(viewer.getByRole('button', { name: 'Borrar' })).toBeVisible()
  await page.keyboard.press('ArrowLeft')
  await expect(viewer.getByRole('img', { name: /Foto de Beto/ })).toBeInViewport()
  await expect(viewer.getByRole('button', { name: 'Borrar' })).toHaveCount(0) // es de otro
  await page.keyboard.press('Escape')
  await expect(viewer).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'La noche' }).locator('.thumb img')).toHaveCount(1)
  await expect(page.getByRole('navigation').getByRole('button', { name: 'Galería' })).toHaveAttribute('aria-current', 'page')

  // Sobre un partido: al cerrar la foto, la hoja sigue abierta.
  await page.goto(link + '?otro#partido/' + torneo.matches[0].id)
  const sheet = page.getByRole('dialog', { name: 'Partido' })
  await expect(sheet.getByText('Sacar foto')).toBeVisible()
  await sheet.getByRole('button', { name: /Foto de Ana/ }).click()
  await expect(viewer.getByText('1 de 1')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(viewer).toHaveCount(0)
  await expect(sheet).toBeVisible()
})

test('se comenta al subir una foto y en la de otro, y le llega a la campanita de quien la subió', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('en-el-navegador', '1'))
  const [yo, beto] = torneo.players.map(p => p.id), headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
  const players = torneo.players.map(p => ({ ...p, linked: true, photo_at: '2026-12-31T12:00:00Z' }))
  const dato = { ...torneo, players, me: yo }, fotos = { photos: album.photos.map(p => ({ ...p, comments: [] as object[] })) }
  const mandados: { p_id: string; p_photo: string; p_body: string }[] = []
  let falla = false
  await fakeBase(page, dato)
  await page.route(/rpc\/get_album/, r => r.fulfill({ json: fotos, headers }))
  await page.route(/rpc\/(add_photo|finish_photo|add_comment|delete_comment)|object\/fotos\//, r => {
    const q = r.request(), url = q.url()
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { ...headers, 'access-control-allow-methods': '*' } })
    if (q.method() === 'GET') return r.fulfill({ path: 'public/app-64.png', headers })
    if (falla) return r.fulfill({ status: 400, json: { code: 'P0001', message: 'Esa foto ya no está.' }, headers })
    if (url.includes('/object/')) return r.fulfill({ json: { Key: 'x' }, headers })
    const x = q.postDataJSON()
    if (url.includes('add_photo')) fotos.photos.unshift({ ...album.photos[0], id: x.p_id, by: yo, game: null as never, match: null as never, comments: [] })
    if (url.includes('add_comment')) { mandados.push(x); fotos.photos.find(p => p.id === x.p_photo)!.comments.push({ id: x.p_id, by: yo, text: x.p_body, at: '2026-12-31T18:00:00Z' }) }
    if (url.includes('delete_comment')) for (const p of fotos.photos) p.comments = p.comments.filter(c => (c as { id: string }).id !== x.p_id)
    dato.album += 'x'
    return r.fulfill({ json: null, headers })
  })
  await page.goto(link + '#galeria')

  // Una foto sola: la hoja ofrece comentarla. Varias, no.
  await page.getByRole('navigation').getByRole('button', { name: 'Sumar una foto' }).click()
  const add = page.getByRole('dialog', { name: 'Sumar una foto' })
  await add.getByLabel('Elegir fotos').setInputFiles('public/app-64.png')
  await expect(add.getByRole('heading', { name: '¿Le ponés un comentario?' })).toBeVisible()
  await expect(add.getByRole('button', { name: 'Enviar' })).toBeDisabled()
  await add.getByLabel('Tu comentario').fill('Llegamos')
  await add.getByRole('button', { name: 'Enviar' }).click()
  await expect(add).toHaveCount(0)
  expect(mandados).toMatchObject([{ p_photo: fotos.photos[0].id, p_body: 'Llegamos' }])
  await expect(page.getByRole('button', { name: /Foto de Ana.*1 comentario/ })).toBeVisible()
  await page.getByRole('navigation').getByRole('button', { name: 'Sumar una foto' }).click()
  await add.getByLabel('Elegir fotos').setInputFiles(['public/app-64.png', 'public/app-512.png'])
  await expect(add).toHaveCount(0)

  // En la de otro. Si falla no se pierde lo escrito, y las flechas del teclado no cambian de foto.
  await page.getByRole('region', { name: 'Galería', exact: true }).getByRole('button', { name: /Foto de Beto/ }).click()
  const viewer = page.getByRole('dialog', { name: 'Foto' }), campo = viewer.getByLabel('Tu comentario')
  await viewer.getByRole('button', { name: 'Comentar' }).click()
  await expect(viewer.getByText('Todavía nadie comentó.')).toBeVisible()
  await campo.fill('¡Qué cara!')
  falla = true
  await campo.press('Enter')
  await expect(page.getByText('Esa foto ya no está.')).toBeVisible()
  await expect(campo).toHaveValue('¡Qué cara!')
  await campo.press('ArrowLeft')
  falla = false
  await campo.press('Enter')
  await expect(viewer.getByRole('listitem')).toHaveText(/Ana.*¡Qué cara!/)
  await expect(campo).toHaveValue('')
  // Girar el celular con los comentarios abiertos no cambia de foto.
  const antes = page.viewportSize()!
  await page.setViewportSize({ width: 844, height: 390 })
  await expect(viewer.getByText('¡Qué cara!')).toBeInViewport()
  await page.setViewportSize(antes)
  await page.keyboard.press('Escape')
  await expect(viewer.getByRole('button', { name: '1 comentario' })).toBeVisible()
  await expect(viewer.getByRole('img', { name: /Foto de Beto/ })).toBeInViewport()
  await viewer.getByRole('button', { name: '1 comentario' }).click()
  await viewer.getByRole('button', { name: 'Borrar' }).click()
  await viewer.getByRole('button', { name: /Seguro/ }).click()
  await expect(viewer.getByText('Todavía nadie comentó.')).toBeVisible()

  // Contestan en una mía: va a la campanita y lleva a la foto.
  const mia = fotos.photos.find(p => p.comments.length)!
  mia.comments.push({ id: 'z', by: beto, text: 'Guarden asado', at: '2026-12-31T19:00:00Z' }); dato.album += 'y'
  await page.goto(link + '?campana#novedades')
  await page.getByRole('button', { name: /Beto comentó tu foto: Guarden asado/ }).click()
  await expect(viewer.getByText('Guarden asado')).toBeVisible()
})

test.describe('en un celular', () => {
  test.use({ isMobile: true, hasTouch: true })

  test('compartir es siempre el ícono solo y abre el menú del celular', async ({ page }) => {
    await page.addInitScript(() => {
      Object.assign(navigator, { canShare: () => true, share: async (x: ShareData) => { document.title = x.files?.[0]?.name ?? x.text ?? '' } })
      sessionStorage.setItem('en-el-navegador', '1')
    })
    const players = torneo.players.map(p => ({ ...p, linked: true, photo_at: '2026-12-31T12:00:00Z' }))
    await fakeBase(page, { ...torneo, players, me: torneo.players[0].id })
    for (const [hash, name, sent] of [['#tabla', 'Compartir las posiciones', /1º /], ['#album/foto/' + album.photos[0].id, 'Compartir la foto', /^boni-day-.*\.jpg$/]] as const) {
      await page.goto(link + '?' + name.length + hash)
      const button = page.getByRole('button', { name })
      await expect(button).toHaveText('')
      await button.click()
      await expect(page).toHaveTitle(sent)
    }
  })
})

test('se eligen varias fotos y se guardan con el menú del celular, aunque pida otro toque', async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('en-el-navegador', '1')
    const w = window as unknown as { shared: string[][] }
    let first = true
    w.shared = []
    Object.defineProperty(navigator, 'canShare', { value: () => true })
    Object.defineProperty(navigator, 'share', { value: async (d: ShareData) => {
      if (first) { first = false; throw new DOMException('tarde', 'NotAllowedError') }
      w.shared.push(d.files!.map(f => f.name))
    } })
  })
  const players = torneo.players.map(p => ({ ...p, linked: true, photo_at: '2026-12-31T12:00:00Z' }))
  await fakeBase(page, { ...torneo, players, me: torneo.players[0].id })
  const pedidas: string[] = []
  page.on('request', r => { if (r.url().includes('/object/fotos/') && !r.url().includes('-m.jpg')) pedidas.push(r.url()) })
  await page.goto(link + '#galeria')
  await page.getByRole('region', { name: 'Galería' }).getByRole('button', { name: 'Descargar' }).click()
  await page.getByRole('region', { name: 'FIFA' }).last().getByRole('button', { name: 'Todas' }).click()
  await page.locator('.picking').getByRole('button', { name: /Foto de Beto/ }).click()
  await page.getByRole('button', { name: 'Descargar 2 fotos' }).click()
  await page.getByRole('button', { name: 'Guardar 2 fotos' }).click()
  await expect(page.getByText('¡Listo!')).toBeVisible()
  const shared = await page.evaluate(() => (window as unknown as { shared: string[][] }).shared)
  expect(shared.map(x => x.length)).toEqual([2])
  expect(new Set(shared[0]).size).toBe(2)
  expect(pedidas).toHaveLength(2) // el segundo toque no las vuelve a bajar
  await page.getByRole('button', { name: 'Volver' }).click()
  await expect(page.locator('.picking')).toHaveCount(0)
})

test.describe('en los demás celulares', () => {
  test.use({ userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36' })
  test('las fotos elegidas se descargan', async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem('en-el-navegador', '1'))
    const players = torneo.players.map(p => ({ ...p, linked: true, photo_at: '2026-12-31T12:00:00Z' }))
    await fakeBase(page, { ...torneo, players, me: torneo.players[0].id })
    const names: string[] = []
    page.on('download', d => names.push(d.suggestedFilename()))
    await page.goto(link + '#elegir')
    for (const name of ['La noche', 'FIFA']) await page.locator('.picking').getByRole('button', { name: 'Todas las de ' + name }).click()
    await page.getByRole('button', { name: 'Descargar 2 fotos' }).click()
    await expect(page.getByText('¡Listo!')).toBeVisible()
    await expect.poll(() => names.length).toBe(2)
    expect(names[0]).toMatch(/^boni-day-2026-12-31-.+\.jpg$/)
  })
})

test('si a alguien le falta partido, quien organiza lo ve en Hoy y al sortear entran todos', async ({ page }) => {
  const e = escenas.find(x => x.nombre === 'organizador: alguien quedó sin partido')!
  await page.addInitScript(preludio(e, 'sb-base-auth-token'))
  type M = { game_id: string; side_a: string[]; side_b: string[]; score_a: number | null }
  const datos = e.datos as { players: { id: string }[]; matches: M[] }
  let sent: { p_games: string[]; p_matches: M[] } | undefined
  await page.route(url => url.hostname !== 'localhost', route => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (route.request().url().includes('/rpc/replace_pending')) sent = route.request().postDataJSON()
    return route.fulfill({ json: respuesta(e, route.request().url()), headers: cors })
  })
  await page.routeWebSocket(/base\.invalid/, () => {})
  await page.goto(direccion(e))
  const host = page.locator('.host')
  await expect(host).toContainText('para que jueguen todos')
  await host.getByRole('button', { name: 'Sortear' }).click()
  await expect.poll(() => sent?.p_games.length ?? 0).toBeGreaterThan(0)
  // Contando lo ya jugado, en cada juego sorteado entran los siete.
  for (const g of sent!.p_games) {
    const own = [...datos.matches.filter(m => m.score_a !== null), ...sent!.p_matches].filter(m => m.game_id === g)
    expect([...new Set(own.flatMap(m => [...m.side_a, ...m.side_b]))].sort()).toEqual(datos.players.map(x => x.id).sort())
  }
})

test('hasta que empieza, un jugador queda en la sala de espera, y al empezar se abre solo', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('en-el-navegador', '1'))
  const yo = torneo.players[0].id, players = torneo.players.map((p, i) => ({ ...p, linked: i < 2, photo_at: '2026-12-31T12:00:00Z' }))
  const dato = { ...torneo, me: yo, players, games: torneo.games.slice(0, 1), matches: [] as object[], news: [], tournament: { ...torneo.tournament, survey_size: 4, survey_done_at: '2026-12-30T20:00:00Z', opened_at: null as string | null } }
  const pedidos: string[] = []
  page.on('request', r => pedidos.push(r.url()))
  await fakeBase(page, dato)
  // Ni con la dirección de otra pantalla.
  for (const hash of ['', '#tabla', '#organizar', '#partido/' + torneo.matches[0].id, '#camara', '#espera']) {
    await page.goto(link + '?' + hash.length + hash)
    await expect(page.getByRole('heading', { name: 'Ya va a comenzar' })).toBeVisible()
    await expect(page.getByRole('navigation')).toHaveCount(0)
  }
  await expect(page.getByText('Ya entraron 2 de 4')).toBeVisible()
  await page.getByRole('button', { name: 'Mi cuenta' }).click()
  await expect(page.getByRole('button', { name: 'Cambiar mi apodo' })).toBeVisible()
  await page.getByRole('button', { name: 'Volver' }).click()
  expect(pedidos.filter(u => u.includes('first_draw'))).toEqual([]) // todavía no se sortea

  dato.tournament.opened_at = '2026-12-31T18:00:00Z'
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(page.getByRole('heading', { name: '¡Arrancó el torneo!' })).toBeVisible()
  await expect.poll(() => pedidos.some(u => u.includes('first_draw'))).toBe(true)
  await page.getByRole('button', { name: '¡A jugar!' }).click()
  await expect(page.getByRole('navigation', { name: 'Secciones' })).toBeVisible()
})

test('con la app abierta y sin arrancar, un jugador la usa sin partidos, y al arrancar se sortea', async ({ page }) => {
  await page.addInitScript(k => { sessionStorage.setItem('en-el-navegador', '1'); localStorage.setItem('recorrido:' + k, '1') }, torneo.tournament.slug)
  const players = torneo.players.map(p => ({ ...p, linked: true, photo_at: '2026-12-31T12:00:00Z' }))
  const dato = { ...torneo, me: players[0].id, players, games: torneo.games, matches: [] as object[], news: [], tournament: { ...torneo.tournament, survey_size: 4, survey_done_at: '2026-12-30T20:00:00Z', opened_at: '2026-12-31T13:00:00Z', started_at: null as string | null } }
  let sorteos = 0
  page.on('request', r => { if (r.url().includes('first_draw')) sorteos++ })
  await fakeBase(page, dato)
  await page.goto(link)
  await expect(page.getByRole('heading', { name: 'Falta poco' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Secciones' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Sortear/ })).toHaveCount(0)
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await page.waitForTimeout(500)
  expect(sorteos).toBe(0)
  dato.tournament.started_at = '2026-12-31T18:00:00Z'
  // Con parejas fijas sortea solo quien organiza; sin ellas, el primero que se entera.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(page.getByRole('heading', { name: 'Sorteando los partidos…' })).toBeVisible()
  await page.waitForTimeout(500)
  expect(sorteos).toBe(0)
  dato.games = torneo.games.slice(0, 1)
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect.poll(() => sorteos).toBeGreaterThan(0)
})

for (const modo of ['al azar', 'armadas a mano', 'cargadas de antes']) test(`quien organiza arranca con parejas fijas ${modo}: se guardan todas contra todas antes de arrancar`, async ({ page }) => {
  await page.addInitScript(({ user, k }) => {
    sessionStorage.setItem('en-el-navegador', '1'); localStorage.setItem('recorrido:' + k, '1')
    localStorage.setItem('sb-base-auth-token', JSON.stringify({ access_token: 'a.eyJleHAiOjk5OTk5OTk5OTl9.b', refresh_token: 'r', token_type: 'bearer', expires_in: 9e8, expires_at: 9999999999, user }))
  }, { k: torneo.tournament.slug, user: { id: '00000000-0000-4000-8000-000000000099', aud: 'authenticated', email: 'a@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-12-30T12:00:00Z' } })
  const players = Array.from({ length: 8 }, (_, i) => ({ id: `00000000-0000-4000-8000-0000000003${10 + i}`, name: 'J' + i, active: true, linked: true, photo_at: '2026-12-31T12:00:00Z' }))
  const games = torneo.games.map(g => ({ ...g, team_size: 2 }))
  const dato = { ...torneo, me: players[0].id, players, games, matches: [] as object[], news: [], drawn: false, answered: players.map(p => p.id),
    tournament: { ...torneo.tournament, survey_size: 8, survey_done_at: '2026-12-31T12:00:00Z', opened_at: '2026-12-31T13:00:00Z', started_at: null as string | null } }
  const nuestras = [[0, 5], [7, 1], [2, 3], [4, 6]].map(t => t.map(i => players[i].id))
  if (modo === 'cargadas de antes') dato.matches = games.flatMap(g => [0, 1, 2].flatMap(i => nuestras.slice(i + 1).map((side_b, k) => ({ id: g.id.slice(0, -2) + i + k, game_id: g.id, side_a: nuestras[i], side_b, position: i * 3 + k, score_a: null, score_b: null, played_at: null, teams_at: '1970-01-01T00:00:00+00:00' }))))
  let cortar = modo !== 'cargadas de antes', sorteos = 0
  await page.route(url => url.hostname !== 'localhost', route => {
    const r = route.request(), url = r.url(), headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    const ok = (json: unknown = null) => route.fulfill({ json, headers })
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (url.includes('/rpc/get_tournament')) return ok(dato)
    if (url.includes('/rpc/get_photos')) return ok({})
    if (url.includes('/rpc/first_draw')) { sorteos++; return ok(true) }
    if (url.includes('/rest/v1/matches') && r.method() === 'POST') {
      if (cortar) { cortar = false; return route.abort() }
      expect(dato.tournament.started_at).toBeNull()
      dato.matches = r.postDataJSON().map((m: object) => ({ score_a: null, score_b: null, played_at: null, ...m })); return ok()
    }
    if (url.includes('/rest/v1/games') && r.method() === 'PATCH') { Object.assign(games.find(g => url.includes(g.id))!, r.postDataJSON()); return ok() }
    if (url.includes('/rest/v1/tournaments') && r.method() === 'PATCH') { Object.assign(dato.tournament, r.postDataJSON()); return ok() }
    if (url.includes('/rest/v1/tournaments')) return ok({ id: dato.tournament.id })
    return ok()
  })
  await page.routeWebSocket(/base\.invalid/, () => {})
  await page.goto(link + '#comienzo')
  if (modo === 'cargadas de antes') await expect(page.locator('.line', { hasText: 'J0 y J5' })).toBeVisible()
  else await expect(page.getByText(/se sortean 4 parejas para toda la noche/)).toBeVisible()
  await expect(page.getByText('partidos de prueba')).toHaveCount(0)
  const boton = page.locator('.scroll').getByRole('button', { name: modo === 'al azar' ? 'Sortear y arrancar' : 'Arrancar con estas parejas' })
  if (modo === 'armadas a mano') {
    const toca = (n: string) => page.locator('.who').getByRole('button', { name: n, exact: true }).click()
    // Una equivocada se separa, y a medio armar no deja arrancar.
    await toca('J0'); await toca('J1')
    await expect(boton).toBeDisabled()
    await page.locator('.line', { hasText: 'J0 y J1' }).getByRole('button', { name: 'Separar' }).click()
    for (const n of [0, 5, 7, 1, 2, 3, 4, 6]) await toca('J' + n)
  }
  const start = async () => { await boton.click(); await page.getByRole('button', { name: /Seguro/ }).click() }
  if (cortar) {
    await start()
    await expect(page.getByText('No se pudo guardar')).toBeVisible()
    expect(dato.tournament.started_at).toBeNull()
  }
  await start()
  await expect.poll(() => dato.tournament.started_at).toBeTruthy()
  const all = dato.matches as { side_a: string[]; side_b: string[] }[]
  expect(all).toHaveLength(12)
  const parejas = new Set(all.flatMap(m => [m.side_a, m.side_b].map(x => [...x].sort().join())))
  expect(parejas.size).toBe(4)
  if (modo !== 'al azar') expect([...parejas].sort()).toEqual(nuestras.map(t => [...t].sort().join()).sort())
  expect(games.map(g => g.rounds)).toEqual([3, 3])
  await page.getByRole('button', { name: 'Ver quién juega con quién' }).first().click()
  await expect(page.getByRole('heading', { name: '¡Salieron las parejas!' })).toBeVisible()
  await expect(page.locator('.group')).toHaveCount(4)
  expect(sorteos).toBe(0)
})

test('quien organiza abre la app sin sortear, y después sortea y arranca con los que están', async ({ page }) => {
  await page.addInitScript(({ user }) => {
    sessionStorage.setItem('en-el-navegador', '1')
    localStorage.setItem('sb-base-auth-token', JSON.stringify({ access_token: 'a.eyJleHAiOjk5OTk5OTk5OTl9.b', refresh_token: 'r', token_type: 'bearer', expires_in: 9e8, expires_at: 9999999999, user }))
  }, { user: { id: '00000000-0000-4000-8000-000000000099', aud: 'authenticated', email: 'a@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-12-30T12:00:00Z' } })
  const players = Array.from({ length: 8 }, (_, i) => ({ id: `00000000-0000-4000-8000-0000000003${10 + i}`, name: 'J' + i, active: true, linked: i < 7, photo_at: '2026-12-31T12:00:00Z' }))
  const dato = { ...torneo, me: players[0].id, players, matches: [] as object[], news: [], drawn: false, answered: players.slice(0, 6).map(p => p.id),
    tournament: { ...torneo.tournament, survey_size: 8, survey_done_at: null as string | null, opened_at: null as string | null, started_at: null as string | null } }
  let sorteo: { side_a: string[]; side_b: string[] }[] = []
  await page.route(url => url.hostname !== 'localhost', route => {
    const r = route.request(), url = r.url(), headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    const ok = (json: unknown = null) => route.fulfill({ json, headers })
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (url.includes('/rpc/get_tournament')) return ok(dato)
    if (url.includes('/rpc/get_photos')) return ok({})
    if (url.includes('/rpc/replace_pending')) { sorteo = r.postDataJSON().p_matches; return ok(true) }
    if (url.includes('/rest/v1/tournaments') && r.method() === 'PATCH') { Object.assign(dato.tournament, r.postDataJSON()); return ok() }
    if (url.includes('/rest/v1/players') && r.method() === 'PATCH') { Object.assign(players.find(p => url.includes(p.id))!, r.postDataJSON()); return ok() }
    if (url.includes('/rest/v1/tournaments')) return ok({ id: dato.tournament.id })
    return ok()
  })
  await page.routeWebSocket(/base\.invalid/, () => {})
  await page.goto(link + '#comienzo')
  await page.getByRole('button', { name: 'Abrir la app' }).click()
  await page.getByRole('button', { name: /Seguro/ }).click()
  await expect.poll(() => dato.tournament.opened_at).toBeTruthy()
  // Ya respondieron todos y la app está abierta: igual no se sortea hasta la orden.
  dato.tournament.survey_done_at = '2026-12-31T12:00:00Z'
  await page.evaluate(k => localStorage.setItem('recorrido:' + k, '1'), torneo.tournament.slug)
  await page.goto(link + '?2#hoy')
  await expect(page.getByRole('heading', { name: 'La app está abierta' })).toBeVisible()
  await page.goto(link + '?3#partidos')
  await expect(page.getByText('Se sortean cuando arranque el torneo.')).toBeVisible()
  await expect(page.getByRole('button', { name: /^Sortear (?!y arrancar)/ })).toHaveCount(0)
  expect(sorteo).toEqual([]); expect(dato.tournament.started_at).toBeNull()
  dato.tournament.survey_done_at = null
  await page.goto(link + '?4#comienzo')
  await expect(page.getByText(/se sortean 4 parejas .*\. Falta que respondan J6 y J7/)).toBeVisible()
  const last = page.locator('.line', { hasText: 'J7' })
  await last.getByRole('button', { name: 'No viene' }).click()
  await last.getByRole('button', { name: /Seguro/ }).click()
  await expect(last.getByRole('button', { name: 'Al final viene' })).toBeVisible()
  expect(dato.tournament.survey_size).toBe(7)
  await expect(page.getByText(/entre los 7\. Falta que respondan J6/)).toBeVisible()
  expect(sorteo).toEqual([])
  await page.locator('.scroll').getByRole('button', { name: 'Sortear y arrancar' }).click()
  await page.getByRole('button', { name: /Seguro/ }).click()
  await expect.poll(() => sorteo.length).toBeGreaterThan(0)
  expect(dato.tournament.started_at).toBeTruthy()
  expect(new Set(sorteo.flatMap(m => [...m.side_a, ...m.side_b]))).toEqual(new Set(players.slice(0, 7).map(p => p.id)))
})

test('cargar un gasto, que no se repita y anotar un pago', async ({ page }) => {
  await fromIcon(page)
  await page.addInitScript(k => { for (const x of ['sinfoto:', 'avisos:']) localStorage.setItem(x + k, '1') }, torneo.tournament.slug)
  const [ana, beto, maxi, dani] = torneo.players.map(p => p.id)
  const dato = { ...torneo, me: ana, expenses: structuredClone(torneo.expenses) as Record<string, unknown>[] }
  const sent: Record<string, unknown>[] = []
  await fakeBase(page, dato)
  let cut = false
  await page.route(/rpc\/save_expense/, async route => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    const a = route.request().postDataJSON(); sent.push(a)
    const twin = dato.expenses.find(x => x.id !== a.p_id && x.amount === a.p_amount && !a.p_again)
    if (twin) return route.fulfill({ json: twin.id, headers })
    if (!dato.expenses.some(x => x.id === a.p_id)) dato.expenses.push({ id: a.p_id, concept: a.p_concept, amount: a.p_amount, kind: a.p_kind, paid_by: a.p_paid_by, shares: a.p_shares, created_by: ana, updated_by: ana, created_at: '2026-12-31T17:00:00Z', updated_at: '2026-12-31T17:00:00Z' })
    if (cut) { cut = false; return route.abort() }
    return route.fulfill({ json: null, headers })
  })
  await page.goto(link + '#cuentas')
  await page.getByRole('button', { name: 'Cerrar' }).click({ timeout: 2000 }).catch(() => {})
  if (!page.url().endsWith('#cuentas')) await page.getByRole('button', { name: /^Cuentas/ }).click()
  await expect(page.getByText('$10.000').first()).toBeVisible()

  await page.getByRole('button', { name: '+ Cargar un gasto' }).click()
  await page.getByLabel('¿Qué se compró?').fill('Hielo')
  await page.getByLabel('¿Cuánto salió?').fill('40.000')
  await page.getByRole('group', { name: 'Entre quiénes' }).getByRole('button', { name: 'Dani' }).click()
  await page.getByRole('button', { name: 'Agregar gasto' }).dblclick()
  await expect(page.getByText('¿No es este, que ya está cargado?')).toBeVisible()
  // La respuesta se pierde: el segundo intento lleva el mismo id.
  cut = true
  await page.getByRole('button', { name: 'Es otro, cargarlo' }).click()
  await expect(page.getByText('No se pudo guardar')).toBeVisible()
  await page.getByRole('button', { name: 'Es otro, cargarlo' }).click()
  await expect(page.getByRole('heading', { name: 'Los gastos' })).toBeVisible()
  expect(new Set(sent.map(x => x.p_id)).size).toBe(1)
  expect(sent.length).toBe(3)
  expect(sent[2].p_shares).toEqual({ [ana]: 1, [beto]: 1, [maxi]: 1 })
  expect(dato.expenses).toHaveLength(2)

  // Por montos no deja guardar si no cierra.
  await page.getByRole('button', { name: '+ Cargar un gasto' }).click()
  await page.getByLabel('¿Qué se compró?').fill('Super')
  await page.getByLabel('¿Cuánto salió?').fill('1000')
  await page.getByRole('button', { name: 'Montos' }).click()
  await page.getByLabel('Cuánto le toca a Dani').fill('900')
  await page.getByRole('button', { name: 'Agregar gasto' }).click()
  await expect(page.getByRole('alert')).toHaveText('Faltan repartir $100.')
  await page.getByLabel('Cuánto le toca a Ana').fill('100')
  await page.getByRole('button', { name: 'Agregar gasto' }).click()
  await expect(page.getByRole('heading', { name: 'Los gastos' })).toBeVisible()
  expect(sent[3].p_shares).toEqual({ [ana]: 100, [dani]: 900 })

  // El pago que propone queda anotado y el saldo se actualiza.
  await page.getByRole('button', { name: 'Ya me pagó' }).first().click()
  await page.getByRole('button', { name: '¿Seguro? Tocá de nuevo' }).click()
  await expect(page.getByText('te pagó').first()).toBeVisible()
  expect(sent[4].p_kind).toBe('payment')
})

for (const [caso, quien, mio, puede] of [['el que cargó uno mismo', 'jugador', true, true], ['el que cargó otro, aunque lo haya pagado uno', 'jugador', false, false], ['cualquiera, si organiza', 'dueño', false, true]] as const)
  test('cambiar o borrar un gasto: ' + caso, async ({ page }) => {
    const base = escenas.find(e => e.nombre === 'gasto: por partes')!, datos = structuredClone(base.datos) as typeof torneo
    const x = datos.expenses.find(x => base.hash!.endsWith(x.id))!, yo = datos.me as unknown as string, otro = datos.players.find(p => p.id !== yo)!.id
    Object.assign(x, mio ? { created_by: yo, paid_by: otro } : { created_by: otro, paid_by: yo })
    const e = { ...base, datos, quien }, headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
    await page.addInitScript(preludio(e, 'sb-base-auth-token'))
    await page.routeWebSocket(/base\.invalid/, () => {})
    await page.route(url => url.hostname !== 'localhost', route => route.fulfill(route.request().method() === 'OPTIONS' ? { status: 204, headers } : { json: respuesta(e, route.request().url()), headers }))
    await page.goto(direccion(e))
    await expect(page.getByText('A cada uno le toca')).toBeVisible()
    await expect(page.getByText('Solo lo puede cambiar o borrar quien lo cargó')).toHaveCount(puede ? 0 : 1)
    await expect(page.getByRole('button', { name: 'Cambiar', exact: true })).toHaveCount(puede ? 1 : 0)
    await expect(page.getByRole('button', { name: 'Borrar este gasto' })).toHaveCount(puede ? 1 : 0)
    // Tampoco entrando directo a la pantalla de cambiarlo.
    await page.goto(direccion(e) + '/cambiar')
    await expect(page.getByLabel('¿Cuánto salió?')).toHaveCount(puede ? 1 : 0)
  })

/** Una base que guarda votos y propuestas, para dos celulares a la vez. */
function votacion() {
  const [ana, beto] = torneo.players, votos: { games: Record<string, Record<string, string>>; ideas: { id: string; name: string; by: string[]; declined: boolean; game: string | null; off: null }[] } = { games: {}, ideas: [] }
  const players = torneo.players.map(p => ({ ...p, linked: true, photo_at: '2026-12-31T12:00:00Z' })), games = [...torneo.games]
  const dato = { ...torneo, players, games, matches: [] as object[], news: [], drawn: false, answered: players.map(p => p.id),
    tournament: { ...torneo.tournament, survey_size: 4, survey_done_at: '2026-12-30T20:00:00Z', opened_at: null } }
  const respuestas: Record<string, Record<string, string[]>> = Object.fromEntries(players.map(p => [p.id, { [games[0].id]: [], [games[1].id]: [beto.id] }]))
  const abrir = async (page: Page, me: string, dueño: boolean) => {
    await page.addInitScript(({ user }) => {
      sessionStorage.setItem('en-el-navegador', '1')
      localStorage.setItem('sb-base-auth-token', JSON.stringify({ access_token: 'a.eyJleHAiOjk5OTk5OTk5OTl9.b', refresh_token: 'r', token_type: 'bearer', expires_in: 9e8, expires_at: 9999999999, user }))
    }, { user: { id: '00000000-0000-4000-8000-000000000099', aud: 'authenticated', email: 'a@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-12-30T12:00:00Z' } })
    await page.routeWebSocket(/base\.invalid/, () => {})
    await page.route(url => url.hostname !== 'localhost', route => {
      const r = route.request(), fn = r.url().split('/').pop()!.split('?')[0], x = r.method() === 'POST' ? r.postDataJSON() : {}
      const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
      if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
      let json: unknown = null
      if (fn === 'get_tournament') json = { ...dato, me, answers: { [me]: respuestas[me] } }
      else if (fn === 'get_votes') json = votos
      else if (fn === 'get_photos') json = {}
      else if (fn === 'get_lobby') json = ['Una frase']
      else if (fn === 'tournaments') json = dueño ? [{ id: dato.tournament.id }] : []
      else if (fn === 'vote_game') { const v = votos.games[x.p_game] ??= {}; if (x.p_vote) v[me] = x.p_vote; else delete v[me] }
      else if (fn === 'propose_game') votos.ideas.push({ id: '00000000-0000-4000-8000-000000000071', name: x.p_name, by: [me], declined: false, game: null, off: null })
      else if (fn === 'want_idea') { const i = votos.ideas.find(i => i.id === x.p_idea)!; i.by = x.p_on ? [...i.by, me] : i.by.filter(y => y !== me) }
      else if (fn === 'games') { json = { id: '00000000-0000-4000-8000-000000000013', note: '', enabled: true, ...x }; games.push(json as typeof games[0]) }
      else if (fn === 'decide_idea') { const i = votos.ideas.find(i => i.id === x.p_idea)!; i.game = x.p_game ?? null; i.declined = x.p_declined }
      else if (fn === 'submit_survey') { respuestas[me] = x.p_choices; json = true }
      else if (fn === 'replace_pending') throw new Error('no se sortea antes de comenzar')
      return route.fulfill({ json, headers })
    })
  }
  return { ana, beto, votos, games, respuestas, abrir }
}

test('en la sala de espera se vota y se propone, quien organiza lo suma y a los demás les falta solo esa pregunta', async ({ page, context }) => {
  const { ana, beto, votos, games, respuestas, abrir } = votacion()
  await abrir(page, beto.id, false)
  await page.goto(link)
  await page.getByRole('button', { name: 'Votar los juegos' }).click()
  const fifa = page.getByRole('group', { name: 'FIFA' }), metegol = page.getByRole('group', { name: 'Metegol' })
  await fifa.getByRole('button', { name: 'No me va' }).click()
  await fifa.getByRole('button', { name: 'Me gusta' }).click()
  await metegol.getByRole('button', { name: 'No me va' }).click()
  await metegol.getByRole('button', { name: 'No me va' }).click() // se arrepiente
  await expect(fifa.getByRole('button', { name: 'Me gusta' })).toHaveAttribute('aria-pressed', 'true')
  await expect(metegol.getByRole('button', { pressed: true })).toHaveCount(0)
  await page.getByLabel('Proponé un juego').fill('Truco')
  await page.getByRole('button', { name: 'Proponer' }).click()
  await expect(page.getByRole('group', { name: 'Truco' }).getByRole('button', { name: 'Lo pedí yo' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Sumar al torneo|Descartar/ })).toHaveCount(0)
  await expect.poll(() => votos.games).toEqual({ [games[0].id]: { [beto.id]: 'gusta' }, [games[1].id]: {} })

  // Quien organiza entra por la misma sala de espera, vota y además decide.
  const otro = await context.newPage()
  await abrir(otro, ana.id, true)
  await otro.goto(link + '#espera')
  await otro.getByRole('button', { name: 'Votar los juegos' }).click()
  await expect(otro.getByText('Votaron 1 de 4.')).toBeVisible()
  await expect(otro.getByRole('group', { name: 'FIFA' })).toContainText('Les gusta (1): Beto')
  const truco = otro.getByRole('group', { name: 'Truco' })
  await truco.getByRole('button', { name: 'Yo también lo quiero' }).click()
  await expect(truco).toContainText('Lo pidieron 2')
  await truco.getByRole('button', { name: 'Sumar al torneo' }).click()
  await otro.getByRole('button', { name: 'Parejas' }).click()
  await otro.getByRole('button', { name: 'Crear juego' }).click()
  await expect(otro.getByRole('group', { name: 'Truco' }).getByRole('button', { name: 'Me gusta' })).toBeVisible()
  expect(games.at(-1)).toMatchObject({ name: 'Truco', team_size: 2 })
  await otro.close()

  // A quien ya había contestado le aparece solo la pregunta del juego nuevo, y lo anterior queda.
  await page.goto(link + '?otra')
  await expect(page.getByRole('heading', { name: '¿Con quién hacés pareja en Truco?' })).toBeVisible()
  await page.getByRole('button', { name: ana.name }).click()
  await page.getByRole('button', { name: 'Enviar' }).click()
  await expect(page.getByRole('heading', { name: 'Ya va a comenzar' })).toBeVisible()
  expect(respuestas[beto.id]).toEqual({ [games[0].id]: [], [games[1].id]: [beto.id], [games[2].id]: [ana.id] })
})

test('la primera vez que entra con el torneo empezado, el recorrido lo lleva de la mano y no guarda nada', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('en-el-navegador', '1'))
  const yo = torneo.players[0].id, clave = 'recorrido:' + torneo.tournament.slug
  const players = torneo.players.map(p => ({ ...p, linked: true, photo_at: '2026-12-31T12:00:00Z' }))
  // El rival cargó un resultado: esa pregunta se abre sola, pero recién cuando termina el recorrido.
  const matches = torneo.matches.map((m, i) => i ? m : { ...m, review: 'pending', review_at: '2026-12-31T15:00:00Z', loaded_by: torneo.players[1].id })
  const dato = { ...torneo, me: yo, players, matches: [] as object[], tournament: { ...torneo.tournament, survey_size: 4, survey_done_at: '2026-12-30T20:00:00Z', opened_at: null as string | null } }
  const escritos: string[] = []
  page.on('request', r => { if (/rpc\/(record|confirm)_result/.test(r.url())) escritos.push(r.url()) })
  await fakeBase(page, dato)
  await page.goto(link)
  await expect(page.getByRole('heading', { name: 'Ya va a comenzar' })).toBeVisible()
  expect(await page.evaluate(k => localStorage.getItem(k), clave)).toBeNull()

  // Arranca justo cuando estaba mirando su cuenta.
  await page.getByRole('button', { name: 'Mi cuenta' }).click()
  await expect(page.getByRole('button', { name: 'Ver cómo se usa la app' })).toHaveCount(0)
  dato.tournament.opened_at = '2026-12-31T18:00:00Z'; dato.matches = matches
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(page.getByText('Ana, te damos la bienvenida')).toBeVisible()
  await expect(page.getByText('¡Arrancó el torneo!')).toHaveCount(0)
  await page.getByRole('button', { name: 'Mostrame' }).click()
  const paso = (name: string) => expect(page.getByRole('dialog', { name })).toBeVisible()
  const seccion = (name: string) => expect(page.locator('nav [aria-current]')).toHaveText(name)
  const seguir = () => page.getByRole('button', { name: 'Siguiente' }).click()
  await paso('Este es el Inicio'); await seccion('Inicio'); await seguir()
  await paso('Los partidos'); await seccion('Partidos'); await seguir()
  await paso('Probá vos')
  await expect(page.getByRole('button', { name: 'Siguiente' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Ana', exact: true }).click()
  await page.getByRole('button', { name: 'Guardar: Ana' }).click()
  await expect(page.getByText('Ana le ganó a Boni')).toBeVisible(); await seguir()
  await paso('La tabla'); await seccion('Tabla'); await seguir()
  await paso('Las fotos'); await seccion('Galería'); await seguir()
  await paso('Las cuentas'); await seccion('Inicio')
  await page.getByRole('button', { name: 'Terminar' }).click()
  await expect(page.getByRole('heading', { name: '¡Listo, Ana!' })).toBeVisible()
  await expect(page.getByRole('dialog', { name: 'Partido' })).toHaveCount(0)
  expect(escritos).toEqual([])
  await page.getByRole('button', { name: 'Ver quién juega con quién', exact: true }).click()
  await expect(page.getByRole('heading', { name: '¡Salieron los partidos!' })).toBeVisible()
  await page.getByRole('button', { name: 'Cerrar' }).click()
  await expect(page.getByRole('dialog', { name: 'Partido' })).toBeVisible()

  // Una sola vez, y de nuevo cuando quiera desde Mi cuenta. Saltarlo también alcanza.
  await page.goto(link + '?otra')
  await expect(page.getByRole('dialog', { name: 'Partido' })).toBeVisible()
  await expect(page.locator('.tour')).toHaveCount(0)
  await page.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).click()
  await page.getByRole('button', { name: 'Mi cuenta' }).click()
  await page.getByRole('button', { name: 'Ver cómo se usa la app' }).click()
  await page.getByRole('button', { name: 'Mostrame' }).click()
  await page.getByRole('button', { name: 'Saltar' }).click()
  await expect(page.locator('.tour')).toHaveCount(0)
  await page.evaluate(k => localStorage.removeItem(k), clave)
  await page.goto(link + '?mas')
  await page.getByRole('button', { name: 'Saltar' }).click()
  await expect(page.locator('.tour')).toHaveCount(0)
  expect(await page.evaluate(k => localStorage.getItem(k), clave)).toBe('1')
})
