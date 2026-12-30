import { N, T, bad, cap, client, draw, end, login, md, ok, pct, rpc, sleep, URL_, KEY } from './comun.mjs'
const t = T('rafaga'); cap.max = 110e6
const c = N.map(() => client()), l = await Promise.all(c.map((x, i) => login(x, t.mail[i])))
ok(l.every(x => x.session), `ocho entran a la vez desde la misma red: máx ${pct(l.map(x => x.ms), 1)} ms`); if (bad.length) { console.log(l.map(x => x.error?.message)); process.exit() }
const lat = []; for (let i = 0; i < 10; i++) await rpc(c[1], 'push_info', { p_slug: t.slug }, lat); console.log('un pedido mínimo desde esta máquina: p50', pct(lat, .5), 'ms')
const s0 = (await rpc(c[0], 'get_tournament', { p_slug: t.slug })).data
const d = await Promise.all(c.map(x => draw(x, t, s0))), s1 = (await rpc(c[0], 'get_tournament', { p_slug: t.slug })).data
ok(s1.matches.length === 14, `ocho piden el sorteo a la vez: ${s1.matches.length} partidos`)
// Una noche real: 24 gastos. Después cada celular corrige el suyo, así el torneo no crece.
await Promise.all(c.map(async (x, i) => { for (const e of s1.expenses.filter(e => e.paid_by === t.P[i])) await rpc(x, 'delete_expense', { p_id: e.id }) }))
const own = Array.from({ length: 40 }, () => crypto.randomUUID()), spend = (x, i, concept, a, into) => rpc(x, 'save_expense', { p_tournament: t.id, p_id: own[i], p_concept: concept, p_amount: a, p_paid_by: t.P[i % 8], p_kind: 'equal', p_shares: Object.fromEntries(t.P.map(p => [p, 1])), p_seen: null, p_again: true }, into)
for (let i = 0; i < 24; i++) await spend(c[i % 8], i, 'base ' + i, 1000 + i)
for (const n of [8, 16, 24, 40]) {
  const w = [], r = [], seen = [], stamp = new Map(), dev = [], lastOf = new Map(); let sent = 0, k = 0
  await Promise.all(Array.from({ length: n }, async (_, i) => {
    const me = c[i % 8], live = client(); let timer
    const refresh = async () => { const x = await rpc(me, 'get_tournament', { p_slug: t.slug }, r); for (const e of x.data?.expenses ?? []) { const id = i + '|' + e.concept; if (stamp.has(e.concept) && !stamp.has(id)) { stamp.set(id, 1); seen.push(performance.now() - stamp.get(e.concept)) } } }
    const ch = live.channel('torneo:' + t.slug).on('broadcast', { event: 'cambio' }, () => { clearTimeout(timer); timer = setTimeout(refresh, 300) })
    const st = await new Promise(f => ch.subscribe(s => s !== 'CLOSED' && f(s))); dev.push({ i, me, live, ch, refresh, st })
  }))
  const first = []; const t0 = performance.now(); await Promise.all(dev.map(x => x.refresh())); first.push(performance.now() - t0)
  const stop = Date.now() + 9000
  await Promise.all(dev.map(async x => { while (Date.now() < stop) { await sleep(Math.random() * (3000)); const e = `r${n}-${k++}`; stamp.set(e, performance.now()); const g = await spend(x.me, x.i, e, 1000 + k, w); if (g.ok) { sent++; lastOf.set(x.i, e); x.ch.send({ type: 'broadcast', event: 'cambio', payload: {} }); x.refresh() } } }))
  await sleep(3000); await Promise.all(dev.map(x => x.live.removeAllChannels()))
  console.log(`${n} celulares, conectados en vivo ${dev.filter(x => x.st === 'SUBSCRIBED').length}; ${sent} guardados en 9 s; guardar p50 ${pct(w, .5)} p95 ${pct(w, .95)} máx ${pct(w, 1)}; leer (${r.length}) p50 ${pct(r, .5)} p95 ${pct(r, .95)} máx ${pct(r, 1)}; abrir todos juntos ${Math.round(first[0])}; lo ven los demás p50 ${pct(seen, .5)} p95 ${pct(seen, .95)} ms`)
  ok(pct(w, .95) < (n < 40 ? 1000 : 3000), `${n}: guardar p95 dentro de lo pedido`); ok(n > 16 || pct(seen, .95) < 3000, `${n}: lo ven los demás en menos de 3 s`)
  const now = (await rpc(c[0], 'get_tournament', { p_slug: t.slug })).data.expenses, mineOk = dev.every(x => now.find(e => e.id === own[x.i])?.concept === (lastOf.get(x.i) ?? now.find(e => e.id === own[x.i])?.concept)); ok(mineOk, `${n}: en la base quedó lo último que guardó cada uno`)
}
// Un partido entero por la base: choques a la vez desde lejos
const m = s1.matches.filter(x => x.side_a.length === 1 && x.score_a === null), idx = p => t.P.indexOf(p), rr = (x, p, a, b) => rpc(c[idx(p)], 'record_result', { p_match: x.id, p_a: a, p_b: b, p_fix: false })
await Promise.all(m.slice(0, 4).flatMap(x => [rr(x, x.side_a[0], 1, 0), rr(x, x.side_b[0], 0, 1)])); await Promise.all(m.slice(4, 8).flatMap(x => [rr(x, x.side_a[0], 1, 0), rr(x, x.side_b[0], 1, 0)]))
const z = (await rpc(c[0], 'get_tournament', { p_slug: t.slug })).data.matches, by = q => q.map(x => z.find(y => y.id === x.id).review).join()
ok(by(m.slice(0, 4)) === 'disputed,disputed,disputed,disputed' && by(m.slice(4, 8)) === 'ok,ok,ok,ok', `choques: ${by(m.slice(0, 8))}`)
// Muchos ingresos juntos desde la misma red
const many = await Promise.all(Array.from({ length: 40 }, (_, i) => login(client(), t.mail[i % 8]))); console.log('40 ingresos juntos desde la misma red: entran', many.filter(x => x.session).length, '| rechazados:', many.find(x => x.error)?.error.message ?? 'ninguno')
end()
