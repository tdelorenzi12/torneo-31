import { expect, it } from 'vitest'
import html from '../../index.html?raw'
import vercel from '../../vercel.json?raw'
import config from './config.ts?raw'

const policy: string = JSON.parse(vercel).headers[0].headers.find((h: { key: string }) => h.key === 'Content-Security-Policy').value

// Si no coinciden, el navegador bloquea en silencio: la app no se instala bien o no llega a la base.
it('la política del sitio deja pasar el código escrito en index.html', async () => {
  const [, code] = html.match(/<script>([\s\S]*?)<\/script>/)!
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code))
  expect(policy).toContain(`'sha256-${btoa(String.fromCharCode(...new Uint8Array(hash)))}'`)
})

it('la política del sitio deja llegar a la base', () => {
  const [, host] = config.match(/'https:\/\/([\w.]+)'/)!
  expect(policy).toContain(`https://${host} wss://${host}`)
})
