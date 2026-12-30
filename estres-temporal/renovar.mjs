import { N, T, client, end, login, ok, rpc, sleep, err } from './comun.mjs'
const t = T('pantalla'), dev = []; let heard = 0
for (const [i] of N.entries()) { const c = client(), l = await login(c, t.mail[i]); if (!l.session) { console.log(l.error); process.exit(1) } const d = { c, old: l.session.access_token }; d.ch = c.channel('torneo:' + t.slug).on('broadcast', { event: 'cambio' }, () => heard++); await new Promise(f => d.ch.subscribe(s => s === 'SUBSCRIBED' && f())); dev.push(d) }
await sleep(3000)
const r = await Promise.all(dev.map(async d => { const { data, error } = await d.c.auth.refreshSession(); return !error && data.session.access_token !== d.old })); ok(r.every(Boolean), 'los ocho renuevan la sesión a la vez')
await sleep(1000); const s = await Promise.all(dev.map(d => rpc(d.c, 'get_tournament', { p_slug: t.slug }))); ok(s.every(x => x.data?.me), 'siguen adentro con la sesión nueva')
for (const d of dev) { d.ch.send({ type: 'broadcast', event: 'cambio', payload: {} }); await sleep(150) } await sleep(2500); ok(heard === 56, `avisos en vivo después de renovar: ${heard} de 56`)
end()
