// Después de publicar: que el sitio tenga la versión recién compilada en dist/, que abra, y que sin cuenta no muestre datos.
// Solo lee. Con --prueba comprueba un sitio local (npm run preview) y no llama a la base.
import { readFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'

const local = process.argv.includes('--prueba')
const SITE = process.env.SITIO ?? (local ? 'http://localhost:4173' : 'https://boni-day.vercel.app')
const [WAIT_MS, EVERY_MS] = local ? [20_000, 500] : [8 * 60_000, 10_000]

const get = (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(15_000) })
const assets = html => [...html.matchAll(/\/assets\/[\w.-]+/g)].map(m => m[0]).sort().join(' ')
const check = (ok, what) => { if (!ok) throw new Error(what); console.log('Bien:', what) }

const expected = assets(readFileSync('dist/index.html', 'utf8'))
const until = Date.now() + WAIT_MS
for (;;) {
  const found = await get(SITE + '/').then(async r => r.ok ? assets(await r.text()) : `respondió ${r.status}`, e => String(e))
  if (found === expected) break
  if (Date.now() >= until) throw new Error(`${SITE} no tiene esta versión.\nEsperaba: ${expected}\nTiene: ${found}`)
  await wait(EVERY_MS)
}
console.log('Bien: el sitio tiene esta versión')

for (const file of expected.split(' ')) {
  const r = await get(SITE + file)
  check(r.ok && !r.headers.get('content-type')?.includes('text/html'), `abre ${file}`)
}
const page = await get(SITE + '/t/no-existe-este-torneo')
check(page.ok && assets(await page.text()) === expected, 'el link de un torneo abre la app')
check(['content-security-policy', 'x-content-type-options'].every(h => page.headers.get(h)), 'manda los encabezados de seguridad')
const worker = await get(SITE + '/sw.js')
check(worker.ok && /javascript/.test(worker.headers.get('content-type') ?? ''), 'está el archivo que muestra los avisos')

if (!local) {
  const config = readFileSync('src/lib/config.ts', 'utf8')
  const [, url] = config.match(/'(https:\/\/\w+\.supabase\.co)'/), [, key] = config.match(/'(sb_publishable_[\w-]+)'/)
  const headers = { apikey: key, 'content-type': 'application/json' }
  const r = await get(url + '/rest/v1/rpc/get_tournament', { method: 'POST', headers, body: JSON.stringify({ p_slug: 'no-existe-este-torneo' }) })
  check(r.ok && await r.json() === null, 'la base contesta, y sin invitación no muestra nada')
  for (const table of ['players', 'tournaments', 'matches', 'player_invites', 'group_invites', 'expenses']) {
    const t = await get(`${url}/rest/v1/${table}?select=*&limit=1`, { headers })
    check(t.status === 401 || t.status === 403, `sin cuenta no se lee ${table}`)
  }
}
