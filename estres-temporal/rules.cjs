"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// ../../../../../../home/claude/torneo-31/src/lib/rules.ts
var rules_exports = {};
__export(rules_exports, {
  GAME_POINTS: () => GAME_POINTS,
  affinity: () => affinity,
  announced: () => announced,
  askOf: () => askOf,
  asksFor: () => asksFor,
  balances: () => balances,
  changeRounds: () => changeRounds,
  dayOf: () => dayOf,
  drawGames: () => drawGames,
  drawPending: () => drawPending,
  hasVotes: () => hasVotes,
  inDispute: () => inDispute,
  isFinal: () => isFinal,
  isPlayed: () => isPlayed,
  needsRedraw: () => needsRedraw,
  needsTeams: () => needsTeams,
  nextFor: () => nextFor,
  nextUp: () => nextUp,
  outcome: () => outcome,
  owed: () => owed,
  parseAmount: () => parseAmount,
  ranking: () => ranking,
  resultFor: () => resultFor,
  settleUp: () => settleUp,
  settled: () => settled,
  sideOf: () => sideOf,
  standings: () => standings,
  surveyState: () => surveyState,
  unplayed: () => unplayed
});
module.exports = __toCommonJS(rules_exports);
var GAME_POINTS = 6;
var isPlayed = (m) => m.score_a !== null && m.score_b !== null;
var inDispute = (m) => isPlayed(m) && m.review === "disputed";
var settled = (m) => isPlayed(m) && !inDispute(m);
var near = (a, b) => Math.abs(a - b) < 1e-9;
function counted({ games, matches }) {
  const on = new Set(games.filter((g) => g.enabled).map((g) => g.id));
  return matches.filter((m) => on.has(m.game_id));
}
function standings(s, closed = false, winner = null) {
  const matches = counted(s);
  const rows = s.players.filter((p) => p.active).map((player) => {
    const byGame = /* @__PURE__ */ new Map();
    let won = 0, drawn = 0, lost = 0;
    for (const m of matches) {
      const onA = m.side_a.includes(player.id);
      if (!onA && !m.side_b.includes(player.id)) continue;
      const g = byGame.get(m.game_id) ?? { raw: 0, played: 0, assigned: 0 };
      byGame.set(m.game_id, g);
      g.assigned++;
      if (!settled(m)) continue;
      g.played++;
      const diff = (m.score_a - m.score_b) * (onA ? 1 : -1);
      if (diff > 0) {
        won++;
        g.raw += 3;
      } else if (diff === 0) {
        drawn++;
        g.raw += 1;
      } else lost++;
    }
    let points = 0, possible = 0, played = 0, assigned = 0;
    for (const g of byGame.values()) {
      points += GAME_POINTS * g.raw / (3 * g.assigned);
      possible += GAME_POINTS * g.played / g.assigned;
      played += g.played;
      assigned += g.assigned;
    }
    return {
      player,
      played,
      assigned,
      won,
      drawn,
      lost,
      points,
      possible,
      rate: possible ? points / possible : 0,
      eligible: played > 0 && played * 2 >= assigned
    };
  });
  const desc = (x, y) => near(x, y) ? 0 : y - x;
  const level = (a, b) => closed ? Number(b.eligible) - Number(a.eligible) || desc(a.rate, b.rate) : desc(a.points, b.points);
  const effort = (a, b) => closed ? desc(a.points, b.points) : desc(b.possible, a.possible);
  const duels = new Map(rows.map((r) => {
    const tied = new Set(rows.filter((o) => o !== r && !level(r, o) && !effort(r, o)).map((o) => o.player.id));
    const id = r.player.id;
    return [id, matches.filter(settled).reduce((sum, m) => {
      const side = sideOf(m, id);
      if (!side || !(side === "a" ? m.side_b : m.side_a).some((x) => tied.has(x))) return sum;
      return sum + { won: 3, drawn: 1, lost: 0 }[resultFor(m, id)];
    }, 0)];
  }));
  return rows.sort((a, b) => level(a, b) || Number(b.player.id === winner) - Number(a.player.id === winner) || effort(a, b) || duels.get(b.player.id) - duels.get(a.player.id) || a.player.name.localeCompare(b.player.name, "es"));
}
function outcome(s, closed, tiebreakWinner) {
  const matches = counted(s);
  const undrawn = s.games.filter((g) => g.enabled && !matches.some((m) => m.game_id === g.id));
  const pending = matches.filter((m) => !settled(m)).length;
  const any = matches.some(settled);
  const open = { kind: "open", undrawn, pending, allPlayed: any && !pending && !undrawn.length };
  if (!closed || undrawn.length || !any) return open;
  const rows = standings(s, true).filter((r) => r.played > 0);
  if (!rows.length) return open;
  const pool = rows.some((r) => r.eligible) ? rows.filter((r) => r.eligible) : rows;
  const best = Math.max(...pool.map((r) => r.rate));
  const top = pool.filter((r) => near(r.rate, best)).map((r) => r.player);
  if (top.length === 1) return { kind: "champion", player: top[0] };
  const winner = top.find((p) => p.id === tiebreakWinner);
  return winner ? { kind: "champion", player: winner } : { kind: "tie", players: top };
}
function shuffle(xs, rnd) {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function drawPending(game, players, played, rnd = Math.random, answers = {}, load = /* @__PURE__ */ new Map()) {
  const ids = players.filter((p) => p.active).map((p) => p.id);
  const voted = hasVotes(game, answers);
  const size = game.team_size, need = size * 2, n = ids.length;
  if (n < need) return null;
  const done = new Map(ids.map((id) => [id, 0]));
  for (const m of played) for (const id of [...m.side_a, ...m.side_b]) {
    if (done.has(id)) done.set(id, done.get(id) + 1);
  }
  const left = new Map(ids.map((id) => [id, Math.max(0, game.rounds - done.get(id))]));
  const sum = () => [...left.values()].reduce((a, b) => a + b, 0);
  if (!sum()) return [];
  while (sum() % need || Math.max(...left.values()) > sum() / need) {
    const [pick] = shuffle(ids, rnd).sort((x, y) => left.get(x) - left.get(y) || done.get(x) - done.get(y) || (load.get(x) ?? 0) - (load.get(y) ?? 0));
    left.set(pick, left.get(pick) + 1);
  }
  const seen0 = /* @__PURE__ */ new Map();
  const pairKeys = (a, b) => {
    const keys = [];
    if (size === 2) keys.push("p" + [...a].sort().join(), "p" + [...b].sort().join());
    for (const x of a) for (const y of b) keys.push("r" + [x, y].sort().join());
    return keys;
  };
  for (const m of played) for (const k of pairKeys(m.side_a, m.side_b)) seen0.set(k, (seen0.get(k) ?? 0) + 1);
  const start = played.reduce((max, m) => Math.max(max, m.position + 1), 0);
  if (voted) return drawVoted(game, left, seen0, start, rnd, answers);
  let best = [], bestCost = Infinity;
  for (let attempt = 0; attempt < 200 && bestCost > 0; attempt++) {
    const rest = new Map(left), seen = new Map(seen0), out = [];
    let cost = 0;
    const count = [...rest.values()].reduce((a, b) => a + b, 0) / need;
    for (let i = 0; i < count; i++) {
      const pick = shuffle([...rest.keys()].filter((id) => rest.get(id) > 0), rnd).sort((x, y) => rest.get(y) - rest.get(x)).slice(0, need);
      const mixed = shuffle(pick, rnd);
      const side_a = mixed.slice(0, size), side_b = mixed.slice(size);
      for (const k of pairKeys(side_a, side_b)) {
        const times = seen.get(k) ?? 0;
        cost += times * (k[0] === "p" ? 5 : 1);
        seen.set(k, times + 1);
      }
      pick.forEach((id) => rest.set(id, rest.get(id) - 1));
      out.push({ game_id: game.id, side_a, side_b, position: start + i });
    }
    if (cost < bestCost) {
      bestCost = cost;
      best = out;
    }
  }
  return best;
}
function drawGames(games, players, kept, rnd = Math.random, answers = {}) {
  const load = /* @__PURE__ */ new Map(), again = new Set(games.map((g) => g.id));
  const add = (m) => [...m.side_a, ...m.side_b].forEach((id) => load.set(id, (load.get(id) ?? 0) + 1));
  kept.filter((m) => !again.has(m.game_id)).forEach(add);
  return games.flatMap((g) => {
    const own = kept.filter((m) => m.game_id === g.id), next = drawPending(g, players, own, rnd, answers, load) ?? [];
    [...own, ...next].forEach(add);
    return next;
  });
}
function changeRounds(s, game, rounds, answers = {}, rnd = Math.random) {
  const own = s.matches.filter((m) => m.game_id === game.id), next = { ...game, rounds };
  if (!own.length || s.players.filter((p) => p.active).length < game.team_size * 2) return { remove: [], add: [] };
  const plan = (remove) => ({ remove, add: drawGames([next], s.players, s.matches.filter((m) => !remove.includes(m)), rnd, answers) });
  const size = (p) => p.add.length - p.remove.length;
  if (rounds >= game.rounds) return plan([]);
  const loose = own.filter((m) => !isPlayed(m) && !m.teams_at), now = new Set(nextUp(s).map((m) => m.id));
  let most = [];
  for (let attempt = 0; attempt < 100; attempt++) {
    const count = /* @__PURE__ */ new Map(), out = [];
    own.flatMap(peopleIn).forEach((id) => count.set(id, (count.get(id) ?? 0) + 1));
    for (const m of shuffle(loose, rnd).sort((a, b) => Number(now.has(a.id)) - Number(now.has(b.id)))) {
      if (peopleIn(m).some((id) => count.get(id) <= rounds)) continue;
      peopleIn(m).forEach((id) => count.set(id, count.get(id) - 1));
      out.push(m);
    }
    if (out.length > most.length) most = out;
  }
  const few = plan(most), all = plan(loose);
  return size(all) < size(few) ? all : few;
}
function drawVoted(game, left, seen0, start, rnd, answers) {
  const size = game.team_size, need = size * 2;
  const key = (x, y) => [x, y].sort().join();
  const costOf = (slots) => {
    const seen = new Map(seen0);
    let cost = 0;
    for (let i = 0; i < slots.length; i += need) {
      const m = slots.slice(i, i + need);
      cost += (need - new Set(m).size) * 1e3;
      for (let x = 0; x < need; x++) for (let y = x + 1; y < need; y++) {
        const k = "r" + key(m[x], m[y]), n = seen.get(k) ?? 0;
        cost += n ? n * (size === 2 ? 3 : 12) : -affinity(game, answers, m[x], m[y]) / size;
        seen.set(k, n + 1);
      }
    }
    return cost;
  };
  let best = [], bestCost = Infinity;
  for (let attempt = 0; attempt < 12; attempt++) {
    const slots = shuffle([...left].flatMap(([id, n]) => Array(n).fill(id)), rnd);
    let cost = costOf(slots);
    for (let better = true; better; ) {
      better = false;
      for (let i = 0; i < slots.length; i++) for (let j = i + 1; j < slots.length; j++) {
        if (slots[i] === slots[j]) continue;
        [slots[i], slots[j]] = [slots[j], slots[i]];
        const next = costOf(slots);
        if (next < cost - 1e-9) {
          cost = next;
          better = true;
        } else [slots[i], slots[j]] = [slots[j], slots[i]];
      }
    }
    if (cost < bestCost) {
      bestCost = cost;
      best = slots;
    }
  }
  const out = [];
  for (let i = 0; i < best.length; i += need) out.push({ game_id: game.id, side_a: best.slice(i, i + size), side_b: best.slice(i + size, i + need), position: 0 });
  return shuffle(out, rnd).map((m, i) => ({ ...m, position: start + i }));
}
var chosen = (g, answers, from) => answers[from]?.[g.id] ?? [];
var hasVotes = (g, answers) => Object.keys(answers).some((id) => chosen(g, answers, id).length > 0);
function affinity(g, answers, x, y) {
  const vote = (from, to) => [3, 2][chosen(g, answers, from).indexOf(to)] ?? 0;
  const a = vote(x, y), b = vote(y, x);
  return a + b + (a && b ? 2 : 0);
}
var needsTeams = (m) => m.side_a.length === 2 && !m.teams_at && !isPlayed(m);
function surveyState(s) {
  const t = s.tournament;
  if (t.survey_done_at) return "done";
  if (t.closed_at || s.matches.length || s.drawn || !s.games.some((g) => g.enabled)) return "off";
  return s.players.filter((p) => p.active).length < t.survey_size ? "joining" : "open";
}
function needsRedraw(s) {
  const active = s.players.filter((p) => p.active).map((p) => p.id);
  return s.games.filter((g) => {
    const all = s.matches.filter((m) => m.game_id === g.id);
    if (!g.enabled || !all.length || active.length < g.team_size * 2) return false;
    const people = (ms) => new Set(ms.flatMap((m) => [...m.side_a, ...m.side_b]));
    return active.some((id) => all.filter((m) => peopleIn(m).includes(id)).length < g.rounds) || [...people(all.filter((m) => !isPlayed(m)))].some((id) => !active.includes(id));
  });
}
function unplayed(s) {
  return s.games.filter((g) => g.enabled).map((game) => {
    const done = new Set(s.matches.filter((m) => m.game_id === game.id && isPlayed(m)).flatMap((m) => [...m.side_a, ...m.side_b]));
    return { game, players: s.players.filter((p) => p.active && !done.has(p.id)) };
  }).filter((x) => x.players.length);
}
function nextUp(s) {
  const all = counted(s), done = /* @__PURE__ */ new Set(), begun = /* @__PURE__ */ new Set();
  const steps = [
    ...all.filter((m) => m.side_a.length === 2 && m.teams_at).map((m) => ({ m, at: m.teams_at, start: true })),
    ...all.filter(isPlayed).map((m) => ({ m, at: m.played_at ?? "", start: false }))
  ].sort((a, b) => a.at.localeCompare(b.at) || Number(b.start) - Number(a.start) || a.m.position - b.m.position);
  const step = (keep) => suggest({
    ...s,
    matches: s.matches.map((m) => ({ ...m, teams_at: begun.has(m.id) ? m.teams_at : null, ...done.has(m.id) ? {} : { score_a: null, score_b: null } }))
  }, keep);
  let now = step([]);
  for (const { m, start } of steps) {
    if (start) {
      begun.add(m.id);
      if (!done.has(m.id)) now = [m, ...now.filter((x) => !peopleIn(x).some((id) => peopleIn(m).includes(id)))];
    } else done.add(m.id);
    now = step(now);
  }
  const ids = new Set(now.map((m) => m.id));
  return s.matches.filter((m) => ids.has(m.id)).sort((a, b) => now.findIndex((m) => m.id === a.id) - now.findIndex((m) => m.id === b.id));
}
var peopleIn = (m) => [...m.side_a, ...m.side_b];
function suggest(s, keep) {
  const matches = counted(s), load = /* @__PURE__ */ new Map();
  for (const m of matches) if (isPlayed(m)) for (const id of peopleIn(m)) load.set(id, (load.get(id) ?? 0) + 1);
  const weight = (m) => peopleIn(m).reduce((sum, id) => sum + (load.get(id) ?? 0), 0) / peopleIn(m).length;
  const pending = matches.filter((m) => !isPlayed(m)).sort((a, b) => Number(!!b.teams_at) - Number(!!a.teams_at) || weight(a) - weight(b) || a.position - b.position);
  const kept = pending.filter((m) => keep.some((k) => k.id === m.id));
  const games = s.games.filter((g) => g.enabled).sort((a, b) => b.team_size - a.team_size);
  const fill = (out) => {
    const busy = new Set(out.flatMap(peopleIn));
    for (const g of games) {
      if (out.some((m2) => m2.game_id === g.id)) continue;
      const m = pending.find((m2) => m2.game_id === g.id && !peopleIn(m2).some((id) => busy.has(id)));
      if (!m) continue;
      out.push(m);
      peopleIn(m).forEach((id) => busy.add(id));
    }
    return { out, busy: busy.size };
  };
  let best = fill([...kept]);
  const taken = new Set(kept.flatMap(peopleIn)), on = new Set(kept.map((m) => m.game_id));
  for (const m of pending) {
    if (on.has(m.game_id) || peopleIn(m).some((id) => taken.has(id))) continue;
    const other = fill([...kept, m]);
    if (other.busy > best.busy) best = other;
  }
  return best.out;
}
function nextFor(s, playerId) {
  const mine = (m) => m.side_a.includes(playerId) || m.side_b.includes(playerId);
  const ready = nextUp(s).find(mine);
  if (ready) return { match: ready, now: true };
  const later = counted(s).filter((m) => !isPlayed(m) && mine(m)).sort((a, b) => a.position - b.position)[0];
  return later ? { match: later, now: false } : null;
}
function dayOf(s, playerId) {
  const mine = counted(s).filter((m) => [...m.side_a, ...m.side_b].includes(playerId));
  const played = mine.filter(isPlayed).sort((a, b) => (a.played_at ?? "").localeCompare(b.played_at ?? "") || a.position - b.position);
  const next = nextFor(s, playerId)?.match;
  const place = (m) => s.games.findIndex((g) => g.id === m.game_id) * 1e3 + m.position;
  const later = mine.filter((m) => !isPlayed(m) && m.id !== next?.id).sort((a, b) => place(a) - place(b));
  return [...played, ...next ? [next] : [], ...later];
}
var isFinal = (m) => isPlayed(m) && m.review !== "pending" && m.review !== "disputed";
var announced = (before, now) => now.filter((m) => {
  const old = before.find((x) => x.id === m.id);
  return isFinal(m) && !(old && isFinal(old) && old.score_a === m.score_a && old.score_b === m.score_b);
}).sort((a, b) => Date.parse(a.review_at ?? a.played_at ?? "") - Date.parse(b.review_at ?? b.played_at ?? ""));
var sideOf = (m, id) => id && m.side_a.includes(id) ? "a" : id && m.side_b.includes(id) ? "b" : null;
function askOf(m, me, owner) {
  if (inDispute(m)) return (m.referee ? m.referee === me : owner) ? "decide" : null;
  const mine = sideOf(m, me);
  return isPlayed(m) && m.review === "pending" && mine && mine !== sideOf(m, m.loaded_by) ? "confirm" : null;
}
var asksFor = (s, me, owner) => counted(s).filter((m) => askOf(m, me, owner)).sort((a, b) => (a.review_at ?? "").localeCompare(b.review_at ?? ""));
function resultFor(m, playerId) {
  const diff = (m.score_a - m.score_b) * (m.side_a.includes(playerId) ? 1 : -1);
  return diff > 0 ? "won" : diff < 0 ? "lost" : "drawn";
}
var ranking = (s, closed = false, winner = null) => standings(s, closed, winner).map((r, i) => ({ ...r, pos: i + 1 }));
function parseAmount(text) {
  const t = text.replace(/[$\s]/g, "");
  const n = /^[1-9]\d{0,2}(\.\d{3})+(,\d{1,2})?$/.test(t) ? Number(t.replace(/\./g, "").replace(",", ".")) : /^\d+([.,]\d{1,2})?$/.test(t) ? Number(t.replace(",", ".")) : 0;
  return n > 0 ? n : null;
}
function deal(amount, weights, turn) {
  const all = weights.reduce((sum, [, w]) => sum + w, 0), n = weights.length;
  const parts = weights.map(([id, w], i) => {
    const exact = amount * w / all, base = Math.floor(exact + 1e-6);
    return { id, base, rest: exact - base, order: (i + turn) % n };
  });
  const left = amount - parts.reduce((sum, x) => sum + x.base, 0);
  const extra = new Set([...parts].sort((x, y) => Math.abs(y.rest - x.rest) > 1e-6 ? y.rest - x.rest : x.order - y.order).slice(0, left).map((x) => x.id));
  return Object.fromEntries(parts.map((x) => [x.id, x.base + (extra.has(x.id) ? 1 : 0)]));
}
function owed(x, champion = "", discount = 0) {
  const entries = Object.entries(x.shares).map(([id, w]) => [id, Number(w)]).sort(([a], [b]) => a < b ? -1 : 1), n = entries.length;
  if (x.kind === "exact" || x.kind === "payment") return Object.fromEntries(entries);
  const off = x.kind === "equal" && n > 1 && champion in x.shares ? discount : 0;
  const turn = [...x.id].reduce((sum, c) => sum + c.charCodeAt(0), 0);
  return deal(Number(x.amount), off ? entries.map(([id]) => [id, id === champion ? (100 - off) * (n - 1) : 100 * (n - 1) + off]) : entries, turn);
}
function balances(s, champion = "", discount = 0) {
  const net = Object.fromEntries(s.players.map((p) => [p.id, 0]));
  for (const x of s.expenses) {
    net[x.paid_by] = (net[x.paid_by] ?? 0) + Number(x.amount);
    for (const [id, part] of Object.entries(owed(x, champion, discount))) net[id] = (net[id] ?? 0) - part;
  }
  return net;
}
function settleUp(net) {
  const by = (sign) => Object.entries(net).filter(([, n]) => n * sign > 0).map(([id, n]) => ({ id, left: n * sign })).sort((a, b) => b.left - a.left || (a.id < b.id ? -1 : 1));
  const debts = by(-1), dues = by(1), out = [];
  const pay = (d, c) => {
    const amount = Math.min(d.left, c.left);
    d.left -= amount;
    c.left -= amount;
    if (amount) out.push({ from: d.id, to: c.id, amount });
  };
  for (const d of debts) {
    const c = dues.find((c2) => c2.left === d.left);
    if (c) pay(d, c);
  }
  for (const d of debts) for (const c of dues) pay(d, c);
  return out;
}
