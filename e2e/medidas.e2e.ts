import { expect, test } from '@playwright/test'
import { direccion, escenas, preludio, respuesta } from './escenas'
import { celulares, revisar } from './revisar'

// Cada pantalla en cada tamaño: nada cortado, tapado ni imposible de tocar.
// FOTOS=carpeta guarda una captura de cada una.
const fotos = process.env.FOTOS
test.use({ reducedMotion: 'reduce', deviceScaleFactor: fotos ? 2 : 1 })

for (const e of escenas) test(`entra en todas las pantallas: ${e.nombre}`, async ({ page }) => {
  await page.addInitScript(preludio(e, 'sb-base-auth-token'))
  const bloqueado: string[] = [] // lo que la política de vercel.json no deja pasar
  page.on('console', m => { if (/Content Security Policy/i.test(m.text())) bloqueado.push(m.text()) })
  let cortado = false
  await page.route(url => url.hostname !== 'localhost', route => {
    if (cortado || e.nombre === 'cargando sin señal') return route.abort()
    if (e.nombre === 'cargando') return // no contesta nunca
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    if (route.request().url().includes('/storage/v1/object/fotos/') && route.request().method() === 'GET') return route.fulfill({ path: 'public/app-512.png', headers: cors })
    return route.fulfill(route.request().method() === 'OPTIONS' ? { status: 204, headers: cors } : { json: respuesta(e, route.request().url()), headers: cors })
  })
  await page.routeWebSocket(/base\.invalid/, () => {})
  await page.goto(direccion(e))
  await page.locator(e.nombre.startsWith('cargando') ? '.splash h1' : '#root :is(h1, h2, .tens):not(.splash *)').first().waitFor()
  await expect(page.getByText('Entrando…')).toHaveCount(0)
  await page.waitForTimeout(150)
  if (e.nombre === 'cargando sin señal') await page.getByText('Probar de nuevo').waitFor()
  if (e.nombre === 'sin conexión') {
    cortado = true
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await page.getByText('Sin conexión').waitFor()
  }
  for (const texto of e.tocar ?? []) {
    await page.locator('button:visible, summary:visible').filter({ hasText: texto }).or(page.getByRole('button', { name: texto, exact: true })).last().click()
    await page.waitForTimeout(100)
  }
  await page.evaluate(() => document.fonts.ready)

  const mal: string[] = []
  for (const c of celulares) {
    await page.setViewportSize({ width: c.ancho, height: c.alto })
    await page.evaluate(c => { for (const [k, v] of [['top', c.arriba], ['bottom', c.abajo], ['side', c.costados]]) document.documentElement.style.setProperty('--' + k, `${v ?? 0}px`) }, c)
    // Como recién abierta en ese celular: al cambiar solo el tamaño, WebKit deja altos viejos.
    await page.evaluate(() => { for (const r of document.querySelectorAll<HTMLElement>('#root, .veil')) { r.style.display = 'none'; void r.offsetHeight; r.style.display = '' } })
    await page.waitForTimeout(30)
    mal.push(...(await page.evaluate(revisar, c)).map(x => `${c.nombre}: ${x}`))
    if (fotos) await page.screenshot({ path: `${fotos}/${c.nombre}/${e.nombre.replace(/[^\p{L}\d]+/gu, '-')}.png` })
  }
  expect([...mal, ...bloqueado], mal.join('\n')).toEqual([])
})
