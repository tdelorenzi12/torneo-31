import crypto from 'node:crypto'
import { N, T, cap, client, end, login, ok, pct, rpc } from './comun.mjs'
const t = T('fotos'); cap.max = 90e6
const c = N.map(() => client()); for (const [i, x] of c.entries()) { const l = await login(x, t.mail[i]); if (!l.session) { console.log(l.error); process.exit(1) } }
const big = crypto.randomBytes(355000), small = crypto.randomBytes(18000), times = [], ids = []; let bad = 0
await Promise.all(c.map(async (x, i) => { for (let k = 0; k < (i < 4 ? 8 : 7); k++) { const id = crypto.randomUUID(), s = performance.now(), b = x.storage.from('fotos'), up = (f, d) => b.upload(f, d, { contentType: 'image/jpeg' }); const a = await rpc(x, 'add_photo', { p_id: id, p_tournament: t.id, p_match: null, p_game: k % 2 ? t.G[k % 5] : null }), u = await up(`${t.id}/${id}.jpg`, big), v = await up(`${t.id}/${id}-m.jpg`, small), z = await rpc(x, 'finish_photo', { p_id: id }); times.push(performance.now() - s); if (a.ok && z.ok && !u.error && !v.error) ids.push(id); else { bad++; console.log(u.error?.message, v.error?.message) } } }))
ok(ids.length === 60 && !bad, `60 fotos con ocho subiendo a la vez: ${ids.length}`); ok(pct(times, .95) < 10000, `cada foto p50 ${pct(times, .5)} p95 ${pct(times, .95)} máx ${pct(times, 1)} ms`)
const al = (await rpc(c[3], 'get_album', { p_slug: t.slug })).data; ok(al.photos.length === 60, 'la galería muestra ' + al.photos.length)
const th = [], fu = []; let lost = 0; const get = async (x, f, into) => { const s = performance.now(), { data, error } = await x.storage.from('fotos').download(f); into.push(performance.now() - s); if (error || !data.size) lost++ }
await Promise.all(c.map(async x => { const q = [...ids]; await Promise.all(Array.from({ length: 6 }, async () => { for (let i = q.pop(); i; i = q.pop()) await get(x, `${t.id}/${i}-m.jpg`, th) })) }))
await Promise.all(c.map(async (x, k) => { const q = ids.slice(k, k + 20); await Promise.all(Array.from({ length: 3 }, async () => { for (let i = q.pop(); i; i = q.pop()) await get(x, `${t.id}/${i}.jpg`, fu) })) }))
ok(!lost, `bajadas perdidas ${lost}`); console.log(`miniaturas (${th.length}) p50 ${pct(th, .5)} p95 ${pct(th, .95)}; enteras (${fu.length}) p50 ${pct(fu, .5)} p95 ${pct(fu, .95)} ms`)
const anon = client(), a1 = await anon.storage.from('fotos').download(`${t.id}/${ids[0]}.jpg`), o = client(); await login(o, T('rafaga').mail[1]); const a2 = await o.storage.from('fotos').download(`${t.id}/${ids[0]}.jpg`), a3 = await rpc(o, 'get_album', { p_slug: t.slug }), a4 = await rpc(anon, 'get_tournament', { p_slug: t.slug }); ok(a1.error && a2.error && !a3.data && !a4.data, 'quien no es del torneo no baja fotos ni ve nada')
end()
