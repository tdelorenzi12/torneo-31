import { N, R, T, cap, client, draw, end, err, login, ok, pct, rpc, sleep } from './comun.mjs'
const t = T('larga'), MIN = +(process.env.MIN || 75); cap.max = 120e6
const w = [], r = [], late = [], dev = []; let sent = 0, renew = 0, out = 0, drops = 0, heard = 0, saves = 0
for (const [i] of N.entries()) { const c = client({ autoRefreshToken: true }); const l = await login(c, t.mail[i]); if (!l.session) { console.log(l.error); process.exit(1) } c.auth.onAuthStateChange(e => { if (e === 'TOKEN_REFRESHED') renew++; if (e === 'SIGNED_OUT') out++ }); let timer; const d = { i, c, s: null }; d.refresh = async () => { const x = await rpc(c, 'get_tournament', { p_slug: t.slug }, r); if (x.ok && !x.data) err['quedó afuera'] = (err['quedó afuera'] || 0) + 1; if (x.data) d.s = x.data }; d.ch = c.channel('torneo:' + t.slug).on('broadcast', { event: 'cambio' }, () => { heard++; clearTimeout(timer); timer = setTimeout(d.refresh, 300) }).subscribe(s => { if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(s)) drops++ }); dev.push(d) }
await sleep(2000); await dev[0].refresh(); if (!dev[0].s.matches.length) await draw(dev[0].c, t, dev[0].s); await Promise.all(dev.map(d => d.refresh()))
const base = dev[0].s.expenses.length, own = dev.map(() => crypto.randomUUID()), made = new Set(); const stop = Date.now() + MIN * 60000, polls = dev.map(d => setInterval(d.refresh, 20000)); let n = 0, mark = Date.now()
while (Date.now() < stop) {
  await sleep(15000 + Math.random() * 25000); const d = dev[n % 8], s = d.s, me = t.P[d.i]; let g, what
  const conf = s.matches.find(m => m.review === 'pending' && [...m.side_a, ...m.side_b].includes(me) && m.side_a.includes(me) !== m.side_a.includes(m.loaded_by)), play = s.matches.find(m => m.score_a === null && [...m.side_a, ...m.side_b].includes(me))
  if (conf) g = await rpc(d.c, 'confirm_result', { p_match: conf.id, p_a: conf.score_a, p_b: conf.score_b }, w)
  else if (play && n % 3) { if (play.side_a.length === 2) await rpc(d.c, 'draw_teams', { p_match: play.id }); g = await rpc(d.c, 'record_result', { p_match: play.id, p_a: 1, p_b: 0, p_fix: false }, w) }
  else { what = 1; g = await rpc(d.c, 'save_expense', { p_tournament: t.id, p_id: own[d.i], p_concept: 'larga ' + n, p_amount: 1000 + n, p_paid_by: me, p_kind: 'equal', p_shares: Object.fromEntries(t.P.map(p => [p, 1])), p_seen: null, p_again: true }, w); if (g.ok) { made.add(d.i); saves = made.size } }
  if (g.ok) { sent++; d.ch.send({ type: 'broadcast', event: 'cambio', payload: {} }); await d.refresh() } n++
  if (Date.now() - mark > 600000) { mark = Date.now(); console.log(new Date().toISOString().slice(11, 16), `guardados ${sent}, lecturas ${r.length}, sesiones renovadas ${renew}, cortes ${drops}, avisos en vivo ${heard}`) }
}
polls.forEach(clearInterval); await sleep(3000); await Promise.all(dev.map(d => d.refresh()))
ok(new Set(dev.map(d => JSON.stringify({ ...d.s, me: 0 }))).size === 1, 'al final los ocho ven lo mismo'); ok(dev[0].s.expenses.length === base + saves, `gastos ${dev[0].s.expenses.length} de ${saves}`)
ok(MIN < 60 || renew >= 8, `sesiones renovadas ${renew}`); ok(!out && !Object.keys(err).length, `nadie quedó afuera; rechazos ${Object.keys(err).length}`); ok(heard >= sent * 7 * .98, `avisos en vivo recibidos ${heard} de ${sent * 7}; cortes ${drops}`)
console.log(`guardar (${w.length}) p50 ${pct(w, .5)} p95 ${pct(w, .95)} máx ${pct(w, 1)}; leer (${r.length}) p50 ${pct(r, .5)} p95 ${pct(r, .95)} máx ${pct(r, 1)} ms`); end()
