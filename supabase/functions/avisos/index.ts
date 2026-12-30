// Manda los avisos pendientes a los celulares. No recibe nada: qué mandar y a quién lo dice la base (push_claim),
// así que llamarla de más no tiene efecto. Por eso puede ir sin verificar quién llama (verify_jwt en false).
import webpush from 'npm:web-push@3.6.7'

type Item = { phone: string; notice: string; endpoint: string; p256dh: string; auth: string; title: string; body: string; url: string; ttl: number }
type Claim = { key: { public: string; private: string } | null; items: Item[] }

const URL_BASE = Deno.env.get('SUPABASE_URL')!, KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

async function rpc(name: string, args: unknown = {}) {
  const r = await fetch(`${URL_BASE}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: KEY, authorization: `Bearer ${KEY}`, 'content-type': 'application/json' }, body: JSON.stringify(args) })
  if (!r.ok) throw new Error(`${name}: ${r.status} ${await r.text()}`)
  const text = await r.text()
  return text ? JSON.parse(text) : null
}

/** Devuelve el código del servicio de avisos, o 0 si no se pudo llegar: en ese caso se reintenta al minuto. */
async function send(x: Item, key: { public: string; private: string }) {
  try {
    const q = webpush.generateRequestDetails({ endpoint: x.endpoint, keys: { p256dh: x.p256dh, auth: x.auth } }, JSON.stringify({ id: x.notice, title: x.title, body: x.body, url: x.url }), {
      TTL: x.ttl, urgency: 'high', vapidDetails: { subject: 'https://boni-day.vercel.app', publicKey: key.public, privateKey: key.private },
    })
    const r = await fetch(q.endpoint, { method: 'POST', headers: q.headers as Record<string, string>, body: new Uint8Array(q.body!), signal: AbortSignal.timeout(10000) })
    if (!r.ok) console.error(x.notice, new URL(x.endpoint).host, r.status, (await r.text()).slice(0, 200))
    return r.status
  } catch (e) {
    console.error(x.notice, String(e))
    return 0
  }
}

Deno.serve(async () => {
  let claim: Claim = await rpc('push_claim')
  if (!claim.key) {
    const k = webpush.generateVAPIDKeys()
    await rpc('push_set_key', { p_public: k.publicKey, p_private: k.privateKey })
    claim = { ...await rpc('push_claim'), items: claim.items }
  }
  const results = await Promise.all(claim.items.map(async x => ({ phone: x.phone, notice: x.notice, status: await send(x, claim.key!) })))
  if (results.length) await rpc('push_report', { p_results: results })
  return Response.json({ sent: results.length })
})
