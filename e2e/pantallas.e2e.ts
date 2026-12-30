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

test('un invitado recorre las cuatro secciones', async ({ page }) => {
  await fakeBase(page, torneo)
  await page.goto(link)
  await expect(page.getByRole('heading', { name: 'Torneo de prueba' })).toBeVisible()
  await expect(page.getByText('Van 1 de 3 partidos')).toBeVisible()

  const nav = page.getByRole('navigation', { name: 'Secciones' })
  const detail = page.locator('section.detail')
  for (const [name, text] of [['Tabla', ''], ['Partidos', 'Para jugar ya'], ['Cuentas', '$'], ['Novedades', 'Arrancamos a las 15']]) {
    await nav.getByRole('button', { name }).click()
    await expect(nav.getByRole('button', { name })).toHaveAttribute('aria-current', 'page')
    if (text) await expect(detail).toContainText(text)
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    expect(extra, `${name} se sale de la pantalla`).toBeLessThanOrEqual(0)
  }
  await expect(page.getByRole('button', { name: 'Organizar' })).toHaveCount(0)
})

test('un link mal copiado lo dice', async ({ page }) => {
  await fakeBase(page, null)
  await page.goto('/t/no-existe-abcdefghjk')
  await expect(page.getByText('No encontramos este torneo')).toBeVisible()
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
