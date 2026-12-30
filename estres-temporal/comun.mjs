// Prueba de carga contra una copia de prueba, nunca contra el torneo real. Se borra al terminar.
import { createClient } from '@supabase/supabase-js'
import crypto from 'node:crypto'
import fs from 'node:fs'
import { createRequire } from 'node:module'
export const R = createRequire(import.meta.url)('./rules.cjs')
export const REF = 'dzvaqfkmbbkqkydhskrr', URL_ = `https://${REF}.supabase.co`, KEY = 'sb_publishable_yiwPJm2qGCNjfcO5gqO8ZQ_C5e3Zaoz'
if (REF === 'qyke' + 'pftvznrzrbtskgqt') throw Error('Esta es la base real')
const { pw, s } = JSON.parse(fs.readFileSync(new URL('./copia2.json', import.meta.url)))
export const N = ['Tomi', 'Ana', 'Beto', 'Caro', 'Dani', 'Eze', 'Fede', 'Gabi'], PW = pw
export const md = x => crypto.createHash('md5').update(x).digest('hex').replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, '$1-$2-$3-$4-$5')
export const T = k => { const slug = s.find(x => x.startsWith(k)); return { slug, id: md(slug), P: N.map(n => md(`${slug}:p:${n}`)), G: [0, 1, 2, 3, 4].map(i => md(`${slug}:g:${i}`)), mail: N.map(n => `${n.toLowerCase()}@${slug}.example`) } }
export const sleep = ms => new Promise(r => setTimeout(r, ms)), pct = (x, p) => { const a = [...x].sort((m, n) => m - n); return a.length ? Math.round(a[Math.min(a.length - 1, Math.floor(a.length * p))]) : 0 }
export const cap = { max: 80e6, bytes: 0 }, bad = [], err = {}
export const ok = (c, t) => { console.log(c ? 'ok  ' : 'MAL ', t); if (!c) { bad.push(t); process.exitCode = 1 } }
const meter = async (u, i) => { if (cap.bytes > cap.max) throw Error('tope de descarga'); const r = await fetch(u, i); const b = await r.arrayBuffer(); cap.bytes += b.byteLength; return new Response([204, 304].includes(r.status) ? null : b, { status: r.status, headers: r.headers }) }
export const client = (o = {}) => createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false, ...o }, global: { fetch: meter } })
export const login = async (c, mail) => { const t = performance.now(), { data, error } = await c.auth.signInWithPassword({ email: mail, password: PW }); return { ms: performance.now() - t, error, session: data?.session } }
export const rpc = async (c, name, args, into) => { const t = performance.now(), { data, error, status } = await c.rpc(name, args), ms = performance.now() - t; into?.push(ms); if (error) { const k = `${name} ${status} ${error.message}`.slice(0, 110); err[k] = (err[k] || 0) + 1 } return { ok: !error, data, ms, status } }
export const draw = (c, t, s) => rpc(c, 'first_draw', { p_tournament: t.id, p_matches: R.drawGames(s.games.filter(g => g.enabled), s.players.filter(p => p.active), []) })
export const end = () => { console.log(`descargado sin comprimir ${(cap.bytes / 1e6).toFixed(1)} MB; rechazos`, err); console.log(bad.length ? 'FALLARON ' + bad.length : 'TODO BIEN'); process.exit() }
