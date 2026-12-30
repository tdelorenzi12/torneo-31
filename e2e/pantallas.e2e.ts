import { expect, test, type Page } from '@playwright/test'
import { torneo } from './torneo'

const link = `/t/${torneo.tournament.slug}`
let errors: string[]

/** Reemplaza a Supabase: `answer` es lo que devuelve get_tournament. Lo demás de afuera no sale. */
async function fakeBase(page: Page, answer: unknown) {
  await page.route(url => url.hostname !== 'localhost', route =>
    route.request().url().includes('/rpc/get_tournament')
      ? route.fulfill({ json: answer, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } })
      : route.abort())
  await page.routeWebSocket(/base\.invalid/, () => {})
}

test.beforeEach(({ page }) => {
  errors = []
  page.on('pageerror', e => errors.push(e.message))
})
test.afterEach(() => expect(errors).toEqual([]))

test('un jugador recorre las cuatro secciones y las novedades', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-31T18:00:00Z')) // hay textos que dependen del día
  await fakeBase(page, { ...torneo, me: torneo.players[0].id })
  await page.addInitScript(k => localStorage.setItem(k, '1'), 'sinfoto:' + torneo.tournament.slug)
  await page.goto(link)
  await expect(page.getByText('Van 1 de 3 partidos')).toBeVisible()

  const nav = page.getByRole('navigation', { name: 'Secciones' })
  for (const [name, text] of [['Hoy', 'FIFA'], ['Partidos', 'Beto'], ['Tabla', 'Maximiliano Fernández'], ['Cuentas', 'Comida']]) {
    await nav.getByRole('button', { name }).click()
    await expect(nav.getByRole('button', { name })).toHaveAttribute('aria-current', 'page')
    const section = page.getByRole('region', { name, exact: true })
    await expect(section).toContainText(text)
    await expect(section).toBeInViewport({ ratio: 0.9 })
    const extra = await section.evaluate(el => el.scrollWidth - el.clientWidth)
    expect(extra, `${name} se sale de la pantalla`).toBeLessThanOrEqual(0)
  }
  await expect(page.getByRole('button', { name: 'Organizar' })).toHaveCount(0)

  await page.goto(link + '#novedades')
  // Hoy también muestra la última novedad, y durante la transición están las dos.
  await expect(page.getByText('Arrancamos a las 15').last()).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Novedades' }).last()).toBeVisible()
})

test('sin invitación solo se puede entrar con una cuenta', async ({ page }) => {
  await fakeBase(page, null)
  await page.goto(link)
  await expect(page.getByRole('heading', { name: 'Es solo para invitados' })).toBeVisible()
  await expect(page.getByLabel('Mail')).toBeVisible()
  await expect(page.getByRole('button', { name: /crear cuenta/ })).toHaveCount(0)
})

test('la invitación saluda a su dueño y deja crear la cuenta', async ({ page }) => {
  await fakeBase(page, { ...torneo, invited: torneo.players[1].id })
  const code = '0123456789abcdef0123456789abcdef'
  const asked = page.waitForRequest(r => r.url().includes('/rpc/get_tournament'))
  await page.goto(`${link}#i=${code}`)
  expect((await asked).postDataJSON().p_invite).toBe(code)
  await expect(page.getByText('Esta invitación es para Beto')).toBeVisible()
  expect(page.url()).toContain('#i=' + code)
  await page.getByRole('button', { name: 'Sumarme' }).click()
  await expect(page.getByRole('button', { name: 'Crear cuenta', exact: true })).toBeVisible()
})

test('sin conexión avisa y sigue probando', async ({ page }) => {
  await page.route(url => url.hostname !== 'localhost', route => route.abort())
  await page.goto(link)
  await expect(page.getByText('No se pudo cargar')).toBeVisible()
})

test('la entrada pide el mail', async ({ page }) => {
  await fakeBase(page, null)
  await page.goto('/')
  await expect(page.getByLabel('Mail')).toBeVisible()
})

test('si el rival cargó un resultado, la pregunta se abre sola; si no coinciden, cada uno ve las dos versiones', async ({ page }) => {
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
