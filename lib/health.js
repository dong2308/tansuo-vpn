'use strict';

// Rolling per-node health history. Free nodes flap constantly, so a single
// latency sample is a poor stability signal: a node that succeeded once and
// failed five times looks identical to a rock-solid one. Every test round
// decays the old counters and adds the new result, so recent behaviour wins.

const DECAY = 0.8;

function ensure(meta) {
  if (!meta.health || typeof meta.health !== 'object' || Array.isArray(meta.health)) meta.health = {};
  return meta.health;
}

function record(meta, name, delay, jitter = 0) {
  if (!name) return;
  const all = ensure(meta);
  const h = all[name] || { ok: 0, fail: 0, delay: 0, jitter: 0, last: 0, streak: 0 };
  h.ok = (Number(h.ok) || 0) * DECAY;
  h.fail = (Number(h.fail) || 0) * DECAY;
  if (delay > 0) {
    h.ok += 1;
    h.streak = 0;
    h.delay = Math.round(delay);
    h.jitter = Math.max(0, Math.round(jitter) || 0);
  } else {
    h.fail += 1;
    h.streak = (Number(h.streak) || 0) + 1;
    h.delay = -1;
  }
  h.last = Date.now();
  all[name] = h;
}

// Laplace-smoothed success rate: a brand-new node starts at 0.5 instead of 0
// or 1, so one lucky or unlucky sample cannot dominate the ranking.
function stability(meta, name) {
  const h = meta.health && meta.health[name];
  if (!h) return 0.5;
  const ok = Number(h.ok) || 0;
  const fail = Number(h.fail) || 0;
  return (ok + 1) / (ok + fail + 2);
}

// Stability first, then latency, then jitter. A node that just failed several
// rounds in a row is pushed down even if its last good latency was low.
// Plain HTTP/SOCKS proxies are kept as a last resort but rank below encrypted
// tunnel nodes: they are the most common source of stalls and dropped sessions.
const OPEN_PROXY = new Set(['http', 'socks5']);

function score(meta, name, delay, type) {
  const d = delay > 0 ? delay : 1e9;
  const h = (meta.health && meta.health[name]) || null;
  const jitter = h ? Number(h.jitter) || 0 : 0;
  const streak = h ? Number(h.streak) || 0 : 0;
  let s = stability(meta, name) * 10000
    - Math.min(d, 3000)
    - Math.min(jitter, 2000) * 0.5
    - Math.min(streak, 10) * 50;
  if (OPEN_PROXY.has(String(type || '').toLowerCase())) s -= 1200;
  return s;
}

function prune(meta, names) {
  const all = ensure(meta);
  const keep = new Set(names || []);
  for (const name of Object.keys(all)) if (!keep.has(name)) delete all[name];
}

module.exports = { ensure, record, stability, score, prune };
