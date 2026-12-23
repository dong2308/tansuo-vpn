'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const net = require('net');
const { spawn } = require('child_process');
const { ROOT, DATA, ensureDir, readJson, writeJson, mapLimit, isSea } = require('./lib/util');
const { uiFile } = require('./lib/assets');
const { SOURCES } = require('./lib/sources');
const health = require('./lib/health');
const { fetchText } = require('./lib/fetcher');
const { parsePayload, dedupe, isJunkNode } = require('./lib/parse');
const { Mihomo, GROUP_SELECT, GROUP_AUTO, GROUP_CN, GROUP_INTL } = require('./lib/mihomo');
const { regionOf, hasRegionMarker } = require('./lib/region');
const geo = require('./lib/geo');
const sysproxy = require('./lib/sysproxy');

const NODES_FILE = path.join(DATA, 'nodes.json');
const META_FILE = path.join(DATA, 'meta.json');
const SETTINGS_FILE = path.join(DATA, 'settings.json');
const VERSION = '1.1.9';
const KERNEL_EXIT_ERR = '内核意外退出，系统代理已关闭';
const MAX_NODES = 1500;
const ERR_CN_EMPTY = '国内节点暂时全部不可用，请切换到海外';
const ERR_NO_NODES = '暂时没有可用节点，请稍后更新订阅';

// Prefer nodes that physically sit close to mainland China: those are the ones
// that can realistically answer in 10-100 ms.
const REGION_TIERS = [
  [/中国|中國|大陆|大陸|回国|回國|内地|內地|🇨🇳|Mainland/i, 100],
  [/香港|🇭🇰|(^|[^A-Za-z])HK([^A-Za-z]|$)|Hong ?Kong|HKG/i, 100],
  [/台湾|台灣|🇹🇼|(^|[^A-Za-z])TW([^A-Za-z]|$)|Taiwan|台北|新北|彰化|中华电信|中華電信/i, 96],
  [/日本|🇯🇵|(^|[^A-Za-z])JP([^A-Za-z]|$)|Japan|东京|東京|大阪|Tokyo|Osaka|埼玉|Saitama/i, 92],
  [/韩国|韓國|🇰🇷|(^|[^A-Za-z])KR([^A-Za-z]|$)|Korea|首尔|首爾|Seoul/i, 88],
  [/新加坡|🇸🇬|(^|[^A-Za-z])SG([^A-Za-z]|$)|Singapore|狮城|獅城/i, 88],
  [/澳门|澳門|🇲🇴|(^|[^A-Za-z])MO([^A-Za-z]|$)|Macau/i, 84],
  [/马来西亚|馬來西亞|🇲🇾|(^|[^A-Za-z])MY([^A-Za-z]|$)|Malaysia|吉隆坡/i, 76],
  [/泰国|泰國|🇹🇭|(^|[^A-Za-z])TH([^A-Za-z]|$)|Thailand|曼谷/i, 72],
  [/越南|🇻🇳|(^|[^A-Za-z])VN([^A-Za-z]|$)|Vietnam/i, 70],
  [/菲律宾|菲律賓|🇵🇭|(^|[^A-Za-z])PH([^A-Za-z]|$)|Philippines/i, 68],
  [/美国|美國|🇺🇸|(^|[^A-Za-z])US([^A-Za-z]|$)|United States|洛杉矶|洛杉磯|圣何塞|聖何塞|硅谷|西雅图|西雅圖|纽约|紐約|达拉斯|芝加哥|Los Angeles|San Jose|Seattle|New York/i, 56],
];

function regionScore(name) {
  const s = String(name || '');
  for (const [re, score] of REGION_TIERS) if (re.test(s)) return score;
  return 50;
}

const DEFAULTS = {
  mixedPort: 7890,
  controllerPort: 9090,
  uiPort: 17777,
  secret: crypto.randomBytes(12).toString('hex'),
  autoUpdateHours: 2,
  testUrl: 'https://www.gstatic.com/generate_204',
  autoConnect: false,
  pool: 'intl',
  launchAtLogin: false,
  sources: Object.fromEntries(SOURCES.map(s => [s.id, true])),
};

let settings = { ...DEFAULTS, ...readJson(SETTINGS_FILE, {}) };
settings.sources = { ...DEFAULTS.sources, ...(settings.sources || {}) };
const KNOWN_SOURCE = new Set(SOURCES.map(s => s.id));
for (const id of Object.keys(settings.sources)) if (!KNOWN_SOURCE.has(id)) delete settings.sources[id];
delete settings.lanAccess;
if (!settings.secret) settings.secret = DEFAULTS.secret;
writeJson(SETTINGS_FILE, settings);

let meta = readJson(META_FILE, { lastUpdate: 0, delays: {}, sourceStats: [], selected: null, totals: { up: 0, down: 0 } });
if (!meta || typeof meta !== 'object') meta = {};
if (!meta.totals || typeof meta.totals !== 'object') meta.totals = { up: 0, down: 0 };
meta.totals.up = Math.max(0, Number(meta.totals.up) || 0);
meta.totals.down = Math.max(0, Number(meta.totals.down) || 0);
health.ensure(meta);
let nodes = readJson(NODES_FILE, []).filter(n => !isJunkNode(n));
let connected = false;
let updating = false;
let testing = false;
let pendingTest = false;
let nodesGen = 0;
let ownsProxy = false;
let windowPingAt = 0;
let restoreAfterCrash = false;
let totalsDirty = false;
let trafficCtrl = null;

const core = new Mihomo(settings);

function log(...args) {
  const line = `${new Date().toISOString()} ${args.map(a => typeof a === 'string' ? a : JSON.stringify(a)).join(' ')}\n`;
  const file = path.join(DATA, 'server.log');
  try { rotateFile(file); } catch { /* noop */ }
  try { fs.appendFileSync(file, line); } catch { /* noop */ }
  process.stdout.write(line);
}

function rotateFile(file, max = 4 * 1024 * 1024) {
  try {
    if (fs.statSync(file).size <= max) return;
    try { fs.unlinkSync(file + '.1'); } catch { /* noop */ }
    fs.renameSync(file, file + '.1');
  } catch { /* noop */ }
}

function saveMeta() { writeJson(META_FILE, meta); }
function saveSettings() { writeJson(SETTINGS_FILE, settings); }

// ---------- traffic totals ----------
// Keep our own subscription to the kernel's traffic stream so "累计" survives
// page reloads and restarts. The UI only displays these numbers now.
function startTrafficSampler() {
  if (trafficCtrl) return;
  const ctrl = new AbortController();
  trafficCtrl = ctrl;
  (async () => {
    while (!ctrl.signal.aborted) {
      try {
        const r = await fetch(`http://127.0.0.1:${settings.controllerPort}/traffic`, {
          headers: { authorization: `Bearer ${settings.secret}` },
          signal: ctrl.signal,
        });
        if (!r.ok || !r.body) throw new Error('traffic ' + r.status);
        const reader = r.body.getReader();
        const dec = new TextDecoder();
        let buf = '';
        while (!ctrl.signal.aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          const lines = buf.split('\n');
          buf = lines.pop() || '';
          for (const line of lines) {
            if (!line.trim()) continue;
            try {
              const j = JSON.parse(line);
              const down = Number(j.down) || 0;
              const up = Number(j.up) || 0;
              if (down > 0 || up > 0) {
                meta.totals.down += down;
                meta.totals.up += up;
                totalsDirty = true;
              }
            } catch { /* partial line */ }
          }
        }
      } catch { /* kernel down or aborted */ }
      if (!ctrl.signal.aborted) await new Promise(r => setTimeout(r, 2000));
    }
  })();
}

function stopTrafficSampler() {
  if (trafficCtrl) {
    try { trafficCtrl.abort(); } catch { /* noop */ }
    trafficCtrl = null;
  }
  if (totalsDirty) {
    totalsDirty = false;
    try { saveMeta(); } catch { /* noop */ }
  }
}

async function fetchSource(src) {
  const target = typeof src.url === 'function' ? await src.url() : src.url;
  const urls = Array.isArray(target) ? target : [target];
  const started = Date.now();
  const texts = await Promise.all(urls.map(u => fetchText(u, { timeout: 15000 }).catch(() => '')));
  // Parse each address separately: daily exports are often separate base64
  // blobs or separate YAML documents, and concatenating them would break both
  // decoders. Duplicates between the files are removed later by pickFromSource.
  const parsed = [];
  for (const t of texts) {
    if (!t || !t.trim()) continue;
    parsed.push(...parsePayload(t, src.kind));
  }
  if (!texts.some(t => t && t.trim())) throw new Error('全部地址抓取失败');
  return { id: src.id, name: src.name, count: parsed.length, ms: Date.now() - started, nodes: parsed };
}

const FLAG_RE = /[\u{1F1E6}-\u{1F1FF}]{2}/u;

// Free lists often repeat a Telegram spam string as the node name. Strip it so
// the list is readable, then use the source's country file as the region signal.
function cleanSpam(name) {
  return String(name || '')
    .replace(/(?:🔥)?Join\+?Telegram:?@?\S*/gi, ' ')
    .replace(/TG频道:?@?\S*/gi, ' ')
    .replace(/@[A-Za-z0-9_]{3,}/g, ' ')
    .replace(/[🔥🟣🟡🔴🟢🔵🟠⚡]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tagRegion(n, src) {
  let base = cleanSpam(n.name) || '';
  const meaningful = base.replace(/[\u{1F1E6}-\u{1F1FF}]/gu, '').replace(/#\d+/g, '').trim();
  // Names that are only emoji/symbols ("🔒") carry no information; fall back to
  // the server address so the node list stays readable and unique.
  if (!/[\p{L}\p{N}]/u.test(meaningful)) base = `${n.server}:${n.port}`;
  if (!src || !src.flag) return { ...n, name: base.slice(0, 90) };
  if (FLAG_RE.test(base) || hasRegionMarker(base)) return { ...n, name: base.slice(0, 90) };
  return { ...n, name: (src.flag + ' ' + base).slice(0, 90) };
}
const SOURCE_CAP = new Map(SOURCES.map(s => [s.id, s.cap || 140]));
function srcCap(id) { return SOURCE_CAP.get(id) || 140; }

// Keep a source's nodes that are most likely to be low latency. Nearby regions
// come first because the cap would otherwise be eaten by huge global dumps.
function pickFromSource(list, cap) {
  const seen = new Set();
  const clean = [];
  for (const n of list) {
    if (isJunkNode(n)) continue;
    // Different UUIDs/passwords on the same host:port are different accounts,
    // not duplicates; dropping them cost us a large share of the free nodes
    // (especially the China pool, where one relay IP often carries many users).
    const key = [n.type, n.server, n.port, n.uuid || n.password || '', n.network || '', n.servername || ''].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    clean.push(n);
  }
  clean.sort((a, b) => {
    const ra = regionOf(a.name) === 'cn' ? 1 : 0;
    const rb = regionOf(b.name) === 'cn' ? 1 : 0;
    if (ra !== rb) return rb - ra;
    return regionScore(b.name) - regionScore(a.name);
  });
  return clean.slice(0, cap);
}

async function runUpdate(trigger = 'manual') {
  if (updating) return { ok: false, error: '正在更新中' };
  updating = true;
  try {
    log('update start:', trigger);
    const enabled = SOURCES.filter(s => settings.sources[s.id] !== false);
    const results = await mapLimit(enabled, 6, async (src) => {
      try { return { src, ...(await fetchSource(src)), ok: true }; }
      catch (e) { return { id: src.id, name: src.name, count: 0, error: e.message, ok: false, nodes: [] }; }
    });

    const pools = [];
    const stats = [];
    const domestic = [];
    for (const r of results) {
      const clean = r.ok ? pickFromSource(r.nodes.map(n => tagRegion(n, r.src)), srcCap(r.id)) : [];
      if (r.ok) {
        pools.push(clean);
        for (const n of clean) if (regionOf(n.name) === 'cn') domestic.push(n);
      }
      stats.push({ id: r.id, name: r.name, count: clean.length, ms: r.ms, error: r.error || null });
    }
    // Domestic nodes are scarce, so they are collected first and never diluted
    // by the round-robin share that each of the 29 sources gets.
    const restPools = pools.map(p => p.filter(n => regionOf(n.name) !== 'cn'));
    const all = [];
    let more = true;
    for (let i = 0; more; i++) {
      more = false;
      for (const pool of restPools) {
        if (pool[i]) { all.push(pool[i]); more = true; }
      }
    }
    let merged = dedupe([...domestic, ...all]);
    try { const tagged = await geo.markDomestic(merged); if (tagged) log('geo: tagged domestic nodes', tagged); } catch (e) { log('geo failed', e.message); }
    // geo prefixes "🇨🇳 " onto names, which can make two different nodes share
    // a name; mihomo refuses duplicate proxy names, so de-duplicate again.
    merged = dedupe(merged);
    // Re-order after geo so newly discovered domestic nodes survive the cap.
    merged = merged.filter(n => regionOf(n.name) === 'cn')
      .concat(merged.filter(n => regionOf(n.name) !== 'cn'));
    if (merged.length > MAX_NODES) merged = merged.slice(0, MAX_NODES);

    if (merged.length < 10) {
      meta.sourceStats = stats;
      meta.lastError = '本次更新可用节点太少，已保留旧节点';
      saveMeta();
      log('update failed, kept', nodes.length, 'old nodes');
      return { ok: false, error: meta.lastError, stats };
    }

    nodes = merged;
    nodesGen++;
    writeJson(NODES_FILE, nodes);
    meta.sourceStats = stats;
    meta.lastError = null;
    meta.lastUpdate = Date.now();
    meta.delays = {};
    if (meta.selected && !nodes.some(n => n.name === meta.selected)) meta.selected = null;
    saveMeta();
    log('update ok:', nodes.length, 'nodes');

    core.writeConfig(nodes);
    if (core.ready) {
      try { await reloadSafe(); } catch (e) { log('reload failed', e.message); }
    }

    testAll().catch(e => log('test error', e.message));
    return { ok: true, count: nodes.length, stats };
  } finally {
    updating = false;
  }
}

// Raw TCP round-trip. Cheap enough to run on every candidate and it is the
// closest thing to "how far is this server". Unreachable servers are dropped
// before the more expensive proxy test.
function tcpRtt(host, port, timeout = 1200) {
  return new Promise((resolve) => {
    const target = String(host).replace(/^\[|\]$/g, '');
    const started = process.hrtime.bigint();
    const sock = net.connect({ host: target, port });
    let done = false;
    const finish = (ms) => {
      if (done) return;
      done = true;
      sock.destroy();
      resolve(ms);
    };
    sock.setTimeout(timeout);
    sock.once('connect', () => finish(Math.round(Number(process.hrtime.bigint() - started) / 1e6)));
    sock.once('timeout', () => finish(-1));
    sock.once('error', () => finish(-1));
  });
}

async function testAll() {
  if (testing) { pendingTest = true; return; }
  if (!core.ready || !nodes.length) return;
  testing = true;
  const gen = nodesGen;
  const started = Date.now();
  try {
    log('speed test start:', nodes.length);
    const delays = {};
    const jitters = {};

    // Phase 0: physical reachability + RTT, wide concurrency.
    const reach = [];
    await mapLimit(nodes, 200, async (n) => {
      const ms = await tcpRtt(n.server, n.port, 1200);
      if (ms > 0) reach.push({ n, tcp: ms });
    });
    reach.sort((a, b) => a.tcp - b.tcp);
    log('tcp probe done:', reach.length, 'reachable in', Date.now() - started, 'ms');

    // Phase 1: full proxy check on reachable nodes, nearest first.
    await mapLimit(reach.map(x => x.n), 40, async (n) => {
      delays[n.name] = await core.delay(n.name, 3000);
    });
    const survivors = reach.map(x => x.n).filter(n => delays[n.name] > 0);
    log('quick probe done:', survivors.length, 'candidates in', Date.now() - started, 'ms');

    // Phase 2: re-measure the closest survivors so latency is stable and the
    // spread between the two samples (jitter) can be scored.
    const doubleCheck = survivors.slice(0, 240);
    await mapLimit(doubleCheck, 12, async (n) => {
      const d1 = delays[n.name];
      const d2 = await core.delay(n.name, 4000);
      if (d2 > 0) {
        delays[n.name] = Math.round((d1 + d2) / 2);
        jitters[n.name] = Math.abs(d1 - d2);
      } else {
        delays[n.name] = d1;
        jitters[n.name] = 0;
      }
    });

    // If the subscription was replaced while we were measuring, these results
    // describe nodes that no longer exist: throw them away and test again.
    if (gen !== nodesGen) {
      log('nodes changed during test, discarding results');
      pendingTest = true;
    } else {
      // Feed this round into the rolling health history used for ranking.
      for (const n of nodes) {
        const d = delays[n.name];
        health.record(meta, n.name, d > 0 ? d : -1, jitters[n.name] || 0);
      }
      health.prune(meta, nodes.map(n => n.name));
      meta.delays = delays;
      meta.lastTest = Date.now();
      saveMeta();
      const vals = Object.values(delays).filter(d => d > 0);
      log('speed test done, alive:', vals.length, 'best:', vals.length ? Math.min(...vals) + 'ms' : '-');
      await applyRanking();
    }
  } finally {
    testing = false;
  }
  if (pendingTest) {
    pendingTest = false;
    setTimeout(() => { testAll().catch(e => log('test error', e.message)); }, 800);
  }
}

function delayOf(name) {
  const d = (meta.delays || {})[name];
  return d > 0 ? d : 1e9;
}

// mihomo validates the whole proxy list on reload and reports the first bad
// index. Drop offenders and retry so one broken public node can never take the
// whole subscription down.
async function reloadSafe() {
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      await core.reload();
      return true;
    } catch (e) {
      const m = /proxy\s+(\d+)/i.exec(e.message || '');
      const idx = m ? Number(m[1]) : -1;
      if (idx < 0 || idx >= nodes.length) {
        log('reload failed', e.message);
        return false;
      }
      log('dropping invalid proxy #' + idx, nodes[idx].name);
      nodes.splice(idx, 1);
      writeJson(NODES_FILE, nodes);
      core.writeConfig(nodes);
    }
  }
  return false;
}

// Sort by stability score (not raw latency) and trim the kernel config to the
// useful set. Stable-but-slightly-slower nodes must survive: they are exactly
// what keeps a connection from dropping every few minutes.
async function applyRanking() {
  const delaySorted = nodes.slice().sort((a, b) => delayOf(a.name) - delayOf(b.name));
  const alive = delaySorted.filter(n => delayOf(n.name) < 1e9);
  const scored = alive.slice().sort((a, b) =>
    health.score(meta, b.name, delayOf(b.name), b.type) - health.score(meta, a.name, delayOf(a.name), a.type));
  // Domestic nodes are rare, so they are never dropped by the trim even when
  // the current test says they are unreachable.
  const domestic = nodes.filter(n => regionOf(n.name) === 'cn')
    .sort((a, b) => health.score(meta, b.name, delayOf(b.name), b.type) - health.score(meta, a.name, delayOf(a.name), a.type))
    .slice(0, 400);
  if (alive.length >= 15) {
    const keep = [];
    const used = new Set();
    const push = (n) => { if (!used.has(n.name)) { used.add(n.name); keep.push(n); } };
    // 320 most stable + 240 fastest, then the domestic reserve and a small
    // pending pool that gets another chance on the next round.
    scored.slice(0, 320).forEach(push);
    alive.slice(0, 240).forEach(push);
    domestic.forEach(push);
    if (meta.selected && !used.has(meta.selected)) {
      const sel = nodes.find(n => n.name === meta.selected);
      if (sel) push(sel);
    }
    delaySorted.filter(n => delayOf(n.name) >= 1e9)
      .sort((a, b) => health.score(meta, b.name, -1, b.type) - health.score(meta, a.name, -1, a.type))
      .slice(0, 80).forEach(push);
    nodes = keep;
  } else {
    nodes = delaySorted;
  }
  // Group order follows stability: fallback groups try the steadiest node first.
  nodes.sort((a, b) => health.score(meta, b.name, delayOf(b.name), b.type) - health.score(meta, a.name, delayOf(a.name), a.type));
  // Curated "best & steadiest" list, refreshed every test cycle (every 2h
  // update). Keep 16 per pool; if too few have history yet, fall back to the
  // fastest alive nodes so the groups are never empty.
  const pickBest = (pool) => {
    const alive = nodes.filter(n => delayOf(n.name) > 0 && ((pool === 'cn') === (regionOf(n.name) === 'cn')));
    const stable = alive.filter(n => health.stability(meta, n.name) >= 0.5);
    return (stable.length >= 6 ? stable : alive).slice(0, 16).map(n => n.name);
  };
  meta.bestCn = pickBest('cn');
  meta.bestIntl = pickBest('intl');
  meta.bestAt = Date.now();
  const bestSet = new Set([...meta.bestCn, ...meta.bestIntl]);
  if (bestSet.size) {
    nodes = [
      ...nodes.filter(n => bestSet.has(n.name)),
      ...nodes.filter(n => !bestSet.has(n.name)),
    ];
  }
  health.prune(meta, nodes.map(n => n.name));
  writeJson(NODES_FILE, nodes);
  try {
    core.writeConfig(nodes);
    if (core.ready) await reloadSafe();
  } catch (e) { log('write config after test failed', e.message); }
  saveMeta();
}

function rankedNodes() {
  const d = meta.delays || {};
  return nodes.map(n => ({
    name: n.name,
    type: n.type,
    server: n.server,
    delay: d[n.name] === undefined ? null : d[n.name],
    fast: d[n.name] > 0 && d[n.name] <= 100,
    stability: Math.round(health.stability(meta, n.name) * 100) / 100,
    stable: d[n.name] > 0 && health.stability(meta, n.name) >= 0.7,
    region: regionOf(n.name),
  })).sort((a, b) => {
    const da = a.delay && a.delay > 0 ? a.delay : 1e9;
    const db = b.delay && b.delay > 0 ? b.delay : 1e9;
    return da - db;
  });
}

function state() {
  const dmap = meta.delays || {};
  const live = nodes.map(n => dmap[n.name]).filter(d => d > 0);
  return {
    connected,
    coreReady: core.ready,
    updating,
    testing,
    lastError: meta.lastError || core.lastError || null,
    settings: {
      autoUpdateHours: settings.autoUpdateHours,
      testUrl: settings.testUrl,
      autoConnect: settings.autoConnect,
      launchAtLogin: !!settings.launchAtLogin,
      mixedPort: settings.mixedPort,
      sources: settings.sources,
      pool: settings.pool,
    },
    lastUpdate: meta.lastUpdate || 0,
    lastTest: meta.lastTest || 0,
    best: {
      cn: (meta.bestCn || []).length,
      intl: (meta.bestIntl || []).length,
      at: meta.bestAt || 0,
    },
    nextUpdate: nextUpdateAt || 0,
    selected: meta.selected || null,
    totals: { up: meta.totals.up || 0, down: meta.totals.down || 0 },
    sourceStats: meta.sourceStats || [],
    sources: SOURCES.map(s => ({ id: s.id, name: s.name, homepage: s.homepage, region: s.region || 'intl' })),
    nodes: rankedNodes(),
    alive: live.length,
    fast: live.filter(d => d <= 100).length,
    fastest: live.length ? Math.min(...live) : 0,
    domestic: nodes.filter(n => regionOf(n.name) === 'cn').length,
    domesticAlive: nodes.filter(n => regionOf(n.name) === 'cn' && dmap[n.name] > 0).length,
    domesticFast: nodes.filter(n => regionOf(n.name) === 'cn' && dmap[n.name] > 0 && dmap[n.name] <= 100).length,
    bestDomestic: (() => {
      const v = nodes.filter(n => regionOf(n.name) === 'cn').map(n => dmap[n.name]).filter(d => d > 0);
      return v.length ? Math.min(...v) : 0;
    })(),
    version: VERSION,
  };
}

function poolOfNode(n) {
  return regionOf(n.name) === 'cn' ? 'cn' : 'intl';
}

function poolAlive(pool) {
  const d = meta.delays || {};
  const members = nodes.filter(n => (pool === 'cn') === (poolOfNode(n) === 'cn'));
  if (!members.length) return false;
  const measured = members.filter(n => d[n.name] !== undefined);
  // Right after an update nothing has been measured yet. Refusing to connect
  // here was wrong: the url-test group can still pick a working node.
  if (!measured.length) return true;
  return measured.some(n => d[n.name] > 0);
}

async function connect(on) {
  if (on) {
    if (!core.ready) return { ok: false, error: '内核尚未就绪' };
    const pool = settings.pool === 'cn' ? 'cn' : 'intl';
    if (!poolAlive(pool)) return { ok: false, error: pool === 'cn' ? ERR_CN_EMPTY : ERR_NO_NODES };
    let target = pool === 'cn' ? GROUP_CN : GROUP_INTL;
    const sel = meta.selected ? nodes.find(n => n.name === meta.selected) : null;
    if (sel && poolOfNode(sel) === pool) {
      target = sel.name; // keep the node the user picked
    } else if (sel) {
      meta.selected = null;
      saveMeta();
    }
    try {
      await core.select(GROUP_SELECT, target);
    } catch (e) {
      log('select failed', e.message);
      return { ok: false, error: '切换节点失败：' + e.message };
    }
    if (!sysproxy.enable(settings.mixedPort)) {
      return { ok: false, error: '开启系统代理失败，请检查安全软件是否拦截了注册表写入' };
    }
    ownsProxy = true;
    connected = true;
    startTrafficSampler();
  } else {
    stopTrafficSampler();
    restoreAfterCrash = false;
    let off = sysproxy.disable();
    if (!off) off = sysproxy.disable();
    ownsProxy = !off;
    connected = false;
    if (!off) {
      return { ok: false, connected: false, pool: settings.pool, error: '关闭系统代理失败，请在 Windows 设置中手动关闭' };
    }
  }
  return { ok: true, connected, pool: settings.pool };
}

async function selectNode(name) {
  const want = String(name || '').trim();
  if (!want) {
    meta.selected = null;
    saveMeta();
    if (connected) {
      const group = settings.pool === 'cn' ? GROUP_CN : GROUP_INTL;
      try { await core.select(GROUP_SELECT, group); } catch (e) { return { ok: false, error: e.message }; }
    }
    return { ok: true };
  }
  const node = nodes.find(n => n.name === want);
  if (!node) return { ok: false, error: '节点不存在或已被清理，请刷新列表' };
  // Picking a node is an explicit statement about which pool the user wants;
  // otherwise the next 连接 would silently discard the choice.
  const nodePool = poolOfNode(node);
  if (settings.pool !== nodePool) { settings.pool = nodePool; saveSettings(); }
  meta.selected = node.name;
  saveMeta();
  if (connected) {
    try { await core.select(GROUP_SELECT, node.name); } catch (e) { return { ok: false, error: e.message }; }
  }
  return { ok: true };
}

async function applySettings(patch) {
  if (!patch || typeof patch !== 'object') return { ok: false, error: '参数错误' };
  const poolBefore = settings.pool;
  const urlBefore = settings.testUrl;

  if (patch.autoUpdateHours !== undefined) {
    const h = Number(patch.autoUpdateHours);
    if (Number.isFinite(h)) settings.autoUpdateHours = Math.min(24, Math.max(0.5, h));
  }
  if (patch.testUrl !== undefined) {
    const u = String(patch.testUrl || '').trim();
    if (u && !/^https?:\/\/\S+$/i.test(u)) return { ok: false, error: '测速地址必须是 http(s) 链接' };
    settings.testUrl = u || DEFAULTS.testUrl;
  }
  if (patch.autoConnect !== undefined) settings.autoConnect = !!patch.autoConnect;
  if (patch.launchAtLogin !== undefined && !!patch.launchAtLogin !== settings.launchAtLogin) {
    settings.launchAtLogin = !!patch.launchAtLogin;
    setLaunchAtLogin(settings.launchAtLogin);
  }
  if (patch.sources && typeof patch.sources === 'object') {
    for (const [id, val] of Object.entries(patch.sources)) {
      if (!KNOWN_SOURCE.has(id)) continue;
      settings.sources[id] = !!val;
    }
  }
  if (patch.pool === 'cn' || patch.pool === 'intl') settings.pool = patch.pool;
  settings.autoUpdateHours = Math.min(24, Math.max(0.5, Number(settings.autoUpdateHours) || 2));
  saveSettings();
  scheduleAutoUpdate();
  core.testUrl = settings.testUrl;

  if (urlBefore !== settings.testUrl && core.ready) {
    try {
      core.writeConfig(nodes);
      await reloadSafe();
    } catch (e) { log('apply test url failed', e.message); }
  }
  if (poolBefore !== settings.pool) {
    if (meta.selected) { meta.selected = null; saveMeta(); }
    if (connected) {
      const target = settings.pool === 'cn' ? GROUP_CN : GROUP_INTL;
      try { await core.select(GROUP_SELECT, target); } catch (e) { log('pool switch failed', e.message); }
    }
  }
  return { ok: true };
}

// ---------- update timer ----------
let timer = null;
let nextUpdateAt = 0;
function scheduleAutoUpdate() {
  if (timer) clearTimeout(timer);
  const hours = Number(settings.autoUpdateHours) || 2;
  nextUpdateAt = Date.now() + hours * 3600 * 1000;
  timer = setTimeout(async () => {
    nextUpdateAt = 0;
    try { await runUpdate('auto'); } catch (e) { log('auto update failed', e.message); }
    scheduleAutoUpdate();
  }, hours * 3600 * 1000);
  timer.unref?.();
}

// ---------- http ----------
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    let done = false;
    const fail = (e) => { if (done) return; done = true; reject(e); };
    req.on('data', (c) => {
      if (done) return;
      data += c;
      if (data.length > 1e6) {
        const e = new Error('请求体过大');
        e.status = 413;
        fail(e);
        // Stop buffering but drain the rest so the client can read the 413.
        req.removeAllListeners('data');
        req.resume();
      }
    });
    req.on('end', () => {
      if (done) return;
      done = true;
      try { resolve(data ? JSON.parse(data) : {}); }
      catch (e) { e.status = 400; reject(e); }
    });
    req.on('error', fail);
    req.on('aborted', () => fail(new Error('客户端已断开')));
  });
}

function serveStatic(req, res) {
  let p;
  try { p = decodeURIComponent(req.url.split('?')[0]); }
  catch { res.writeHead(400); res.end('bad request'); return; }
  if (p === '/' || p === '') p = '/index.html';
  const name = p.replace(/^\/+/, '');
  const buf = uiFile(name);
  if (!buf) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, {
    'content-type': MIME[path.extname(name)] || 'application/octet-stream',
    'content-length': buf.length,
    'cache-control': 'no-store',
  });
  res.end(buf);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    const p = url.pathname;

    if (p === '/api/state') return json(res, 200, state());
    if (p === '/api/update' && req.method === 'POST') return json(res, 200, await runUpdate('manual'));
    if (p === '/api/test' && req.method === 'POST') {
      if (!core.ready) return json(res, 200, { ok: false, error: '内核尚未就绪' });
      if (!nodes.length) return json(res, 200, { ok: false, error: '还没有节点，请先更新订阅' });
      testAll();
      return json(res, 200, { ok: true });
    }
    if (p === '/api/connect' && req.method === 'POST') return json(res, 200, await connect(!!(await readBody(req)).on));
    if (p === '/api/select' && req.method === 'POST') return json(res, 200, await selectNode((await readBody(req)).name));
    if (p === '/api/settings' && req.method === 'POST') return json(res, 200, await applySettings(await readBody(req)));
    if (p === '/api/logs') {
      try {
        const lines = Math.min(2000, Math.max(1, Number(url.searchParams.get('lines') || 200) || 200));
        const text = fs.readFileSync(path.join(DATA, 'core.log'), 'utf8');
        return json(res, 200, { text: text.split('\n').slice(-lines).join('\n') });
      } catch { return json(res, 200, { text: '' }); }
    }
    if (p === '/api/traffic') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
      const ctrl = new AbortController();
      req.on('close', () => ctrl.abort());
      try {
        const r = await fetch(`http://127.0.0.1:${settings.controllerPort}/traffic`, {
          headers: { authorization: `Bearer ${settings.secret}` },
          signal: ctrl.signal,
        });
        const reader = r.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          res.write(value);
        }
      } catch { /* client closed */ }
      return res.end();
    }
    if (p === '/api/open' && req.method === 'POST') { openWindow(); return json(res, 200, { ok: true }); }
    // The page calls this when it loads inside the app window. The server is the
    // long-lived process, so the window-lock helper it starts survives even when
    // a short-lived second instance was the one that opened the window.
    if (p === '/api/window' && req.method === 'POST') { windowPingAt = Date.now(); lockWindowSize(); return json(res, 200, { ok: true }); }
    if (p === '/api/quit' && req.method === 'POST') {
      json(res, 200, { ok: true });
      setTimeout(() => { shutdown(); process.exit(0); }, 200);
      return;
    }

    serveStatic(req, res);
  } catch (e) {
    if (res.headersSent) {
      try { res.end(); } catch { /* noop */ }
      return;
    }
    const code = e && e.status ? e.status : (e instanceof SyntaxError ? 400 : 500);
    const msg = code === 400 ? '请求格式错误' : (e && e.message) || '服务器错误';
    try { json(res, code, { ok: false, error: msg }); } catch { /* noop */ }
  }
});

// ---------- window ----------
const EDGE_PATHS = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
function startupVbs() {
  return path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', '探索VPN.vbs');
}

// Startup entry is a tiny .vbs instead of a .lnk: wscript runs the exe with the
// console hidden, and it always targets the real executable path (process.execPath)
// even when the exe has been renamed or moved.
function vbsStr(s) {
  return '"' + String(s).replace(/"/g, '""') + '"';
}

function setLaunchAtLogin(on) {
  const file = startupVbs();
  try {
    if (!on) {
      fs.rmSync(file, { force: true });
      try { fs.rmSync(path.join(path.dirname(file), '探索VPN.lnk'), { force: true }); } catch { /* noop */ }
      return;
    }
    const exe = process.execPath;
    const args = isSea ? '--no-open' : `"${path.join(ROOT, 'server.js')}" --no-open`;
    const body =
      "' 探索VPN 开机自启（隐藏控制台）\r\n" +
      'Set sh = CreateObject("WScript.Shell")\r\n' +
      `sh.Run ${vbsStr('"' + exe + '" ' + args)}, 0, False\r\n`;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // UTF-16LE + BOM so Chinese paths survive the WSH parser.
    fs.writeFileSync(file, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(body, 'utf16le')]));
  } catch (e) {
    log('launchAtLogin failed', e.message);
  }
}

function ensureLaunchAtLogin() {
  if (!settings.launchAtLogin) return;
  if (!fs.existsSync(startupVbs())) setLaunchAtLogin(true);
}
function openWindow(attempt = 0) {
  const url = `http://127.0.0.1:${settings.uiPort}/?app=1`;
  const edge = EDGE_PATHS.find(p => fs.existsSync(p));
  try {
    if (edge) {
      // A private profile keeps the app window isolated from the user's normal
      // Edge session and stops Edge from restoring an old (possibly maximized)
      // window size. The ?app=1 marker gives the page a unique title so the
      // lock script can never grab an unrelated browser window.
      const profile = path.join(DATA, 'edge-profile');
      fs.mkdirSync(profile, { recursive: true });
      const started = Date.now();
      spawn(edge, [
        `--app=${url}`,
        `--user-data-dir=${profile}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--window-size=430,880',
        '--disable-features=msEdgeSidebar',
      ], { detached: true, stdio: 'ignore' }).unref();
      lockWindowSize();
      // A previous Edge session may still hold the private profile for a few
      // seconds after exit; in that case the new process hands the launch to the
      // old one and no window ever appears. Retry while the page has not pinged.
      if (attempt < 2) {
        setTimeout(() => {
          if (windowPingAt < started) openWindow(attempt + 1);
        }, 6000).unref();
      }
    } else {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch (e) { log('open window failed', e.message); }
}

// Edge app windows are resizable by default, so the phone-shaped layout can be
// dragged out of proportion. Once the window appears, strip WS_THICKFRAME and
// WS_MAXIMIZEBOX through user32; the window then keeps the 430x880 size and the
// maximize button disappears. The script waits for the title because Edge
// creates the window a few hundred ms after spawn.
function lockWindowSize() {
  const script = `
$ErrorActionPreference='SilentlyContinue'
$sig=@'
using System;
using System.Runtime.InteropServices;
public class TansuoWin {
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string cls, string title);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int idx);
  [DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr h, int idx, int val);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT r);
  public struct RECT { public int Left, Top, Right, Bottom; }
}
'@
Add-Type -TypeDefinition $sig
$title=[string][char]0x63A2+[char]0x7D22+'VPN'+[char]0x200B
# Edge may replace the window while the page loads and may restore a saved
# max/old size afterwards, so the guard keeps running for the whole session:
# 400ms checks until the window settles, then 1s. Chromium still paints its own
# maximize button and SC_MAXIMIZE is processed even without WS_MAXIMIZEBOX, so a
# click is undone (restored + resized) on the next tick. The outer size is
# derived from the live client area so the page stays exactly 430x880 at any DPI.
$idle=0
for($i=0;;$i++){
  $h=[TansuoWin]::FindWindow('Chrome_WidgetWin_1',$title)
  if($h -eq [IntPtr]::Zero){
    $idle++
    if($idle -ge 10){ break }
  } else {
    $idle=0
    # A minimized window reports a tiny client area; leave it minimized (the user
    # may want it in the taskbar) and correct the size again once it is restored.
    if(-not [TansuoWin]::IsIconic($h)){
    if([TansuoWin]::IsZoomed($h)){ [TansuoWin]::ShowWindow($h,9) | Out-Null }
    $style=[TansuoWin]::GetWindowLong($h,-16)
    $dpi=[TansuoWin]::GetDpiForWindow($h)
    if($dpi -le 0){$dpi=96}
    $tw=[int]([math]::Round(430*$dpi/96))
    $th=[int]([math]::Round(880*$dpi/96))
    $wr=New-Object TansuoWin+RECT
    [TansuoWin]::GetWindowRect($h,[ref]$wr) | Out-Null
    $cr=New-Object TansuoWin+RECT
    [TansuoWin]::GetClientRect($h,[ref]$cr) | Out-Null
    $cw=$cr.Right-$cr.Left
    $ch=$cr.Bottom-$cr.Top
    $ow=($wr.Right-$wr.Left)+($tw-$cw)
    $oh=($wr.Bottom-$wr.Top)+($th-$ch)
    $drift=([math]::Abs($cw-$tw) -gt 1) -or ([math]::Abs($ch-$th) -gt 1)
    if((($style -band 0x00050000) -ne 0) -or $drift){
      $new=$style -band (-bnot (0x00040000 -bor 0x00010000))
      [TansuoWin]::SetWindowLong($h,-16,$new) | Out-Null
      [TansuoWin]::SetWindowPos($h,[IntPtr]::Zero,0,0,$ow,$oh,0x0036) | Out-Null
    }
    }
  }
  if($i -lt 40){ Start-Sleep -Milliseconds 400 } else { Start-Sleep -Milliseconds 1000 }
}
`;
  try {
    // Written as a file instead of -EncodedCommand: some Windows builds reject
    // the long encoded payload before PowerShell even starts.
    const file = path.join(DATA, 'lock-window.ps1');
    fs.writeFileSync(file, script, 'utf8');
    spawn('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-WindowStyle', 'Hidden', '-File', file,
    ], { stdio: 'ignore', windowsHide: true }).unref();
  } catch (e) { log('lock window failed', e.message); }
}

// ---------- boot ----------
function listenWithFallback(port, tries = 20) {
  return new Promise((resolve, reject) => {
    let p = port;
    let left = tries;
    const attempt = () => {
      const onError = (e) => {
        server.removeListener('listening', onListening);
        if (e.code === 'EADDRINUSE' && left > 0) {
          left--;
          p++;
          setImmediate(attempt);
        } else {
          reject(e);
        }
      };
      const onListening = () => {
        server.removeListener('error', onError);
        resolve(p);
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(p, '127.0.0.1');
    };
    attempt();
  });
}

async function probe(port) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/state`, { signal: AbortSignal.timeout(900) });
    if (!r.ok) return false;
    const j = await r.json();
    return typeof j.version === 'string' && Array.isArray(j.nodes);
  } catch { return false; }
}

async function main() {
  ensureDir(DATA);
  ensureLaunchAtLogin();
  for (let p = Number(settings.uiPort) || 17777; p < (Number(settings.uiPort) || 17777) + 5; p++) {
    if (await probe(p)) {
      settings.uiPort = p;
      log('already running on', p);
      if (!process.argv.includes('--no-open')) openWindow();
      return;
    }
  }

  settings.uiPort = await listenWithFallback(Number(settings.uiPort) || 17777);
  saveSettings();
  log('探索VPN ui on http://127.0.0.1:' + settings.uiPort);

  if (!settings.autoConnect && sysproxy.currentServer() === `127.0.0.1:${settings.mixedPort}`) {
    sysproxy.disable();
  }
  ownsProxy = false;

  core.writeConfig(nodes);
  core.start();
  const ready = await core.waitReady();
  log('core ready:', ready);
  if (ready && meta.lastError === KERNEL_EXIT_ERR) { meta.lastError = null; saveMeta(); }

  if (meta.selected && !nodes.some(n => n.name === meta.selected)) {
    meta.selected = null;
    saveMeta();
  }
  if (ready && meta.selected) {
    try { await core.select(GROUP_SELECT, meta.selected); } catch { /* noop */ }
  }

  const stale = !meta.lastUpdate || Date.now() - meta.lastUpdate > settings.autoUpdateHours * 3600 * 1000;
  if (!nodes.length || stale) runUpdate('boot').catch(e => log('boot update failed', e.message));
  else if (ready) testAll();

  if (settings.autoConnect) {
    setTimeout(() => connect(true).catch(() => {}), 1500);
  }
  scheduleAutoUpdate();

  // Persist traffic totals while connected (in-memory updates are instant, disk
  // writes are batched so we do not rewrite meta.json every second).
  setInterval(() => {
    if (!totalsDirty) return;
    totalsDirty = false;
    try { saveMeta(); } catch { /* noop */ }
  }, 30000).unref?.();

  // failover: check every 30s, re-check once before switching, and only commit
  // to a candidate that answers a real proxy request. A dead pool triggers an
  // automatic refresh instead of leaving the user offline.
  setInterval(async () => {
    if (!connected || !core.ready) return;
    const pool = settings.pool === 'cn' ? 'cn' : 'intl';
    const target = meta.selected || (pool === 'cn' ? GROUP_CN : GROUP_INTL);
    let d = await core.delay(target, 4000);
    if (d <= 0) {
      await new Promise(r => setTimeout(r, 1500));
      d = await core.delay(target, 4000);
    }
    if (d > 0) {
      if (meta.selected) { health.record(meta, meta.selected, d, 0); saveMeta(); }
      return;
    }
    if (meta.selected) health.record(meta, meta.selected, -1, 0);
    const poolNodes = rankedNodes().filter(n =>
      n.delay > 0 && n.delay < 1800 && n.stability >= 0.5 &&
      ((pool === 'cn') === (n.region === 'cn')));
    const encrypted = poolNodes.filter(n => n.type !== 'http' && n.type !== 'socks5');
    const candidates = (encrypted.length ? encrypted : poolNodes).slice(0, 5);
    for (const c of candidates) {
      try {
        await core.select(GROUP_SELECT, c.name);
        await new Promise(r => setTimeout(r, 800));
        const nd = await core.delay(c.name, 3000);
        if (nd > 0) {
          meta.selected = c.name;
          health.record(meta, c.name, nd, 0);
          meta.lastError = `当前节点失效，已自动切换到 ${c.name}`;
          saveMeta();
          log('failover ->', c.name, nd + 'ms');
          return;
        }
        health.record(meta, c.name, -1, 0);
      } catch { /* try next candidate */ }
    }
    meta.lastError = '当前线路全部失效，正在自动刷新节点池…';
    saveMeta();
    log('failover: no candidate, refreshing pool');
    if (Date.now() - (meta.lastUpdate || 0) > 10 * 60 * 1000) {
      runUpdate('failover').catch(e => log('failover update failed', e.message));
    }
  }, 30000).unref?.();

  // Watchdog: some security tools and VPN clients silently flip the Windows
  // proxy switch back. Re-assert it while the user believes they are connected.
  setInterval(() => {
    if (!connected) return;
    const want = `127.0.0.1:${settings.mixedPort}`;
    if (!sysproxy.status() || sysproxy.currentServer() !== want) {
      try {
        const ok = sysproxy.enable(settings.mixedPort);
        log('system proxy restored:', ok);
        meta.lastError = ok ? '系统代理曾被关闭，已自动恢复' : '系统代理被安全软件拦截，请手动检查';
        saveMeta();
      } catch { /* noop */ }
    }
  }, 60000).unref?.();

  if (!process.argv.includes('--no-open')) setTimeout(openWindow, 600);
}

core.onReady = () => {
  log('core restarted and ready');
  if (meta.lastError === KERNEL_EXIT_ERR) { meta.lastError = null; saveMeta(); }
  if (meta.selected) {
    core.select(GROUP_SELECT, meta.selected).catch(() => {});
  }
  // A kernel crash must not leave the user silently offline: restore the
  // system proxy and the previous selection once the restarted core is ready.
  if (restoreAfterCrash) {
    restoreAfterCrash = false;
    setTimeout(async () => {
      log('restoring connection after kernel restart');
      try {
        const r = await connect(true);
        if (!r.ok) {
          log('auto reconnect failed:', r.error);
          meta.lastError = '内核重启后自动恢复失败：' + r.error;
          saveMeta();
          if (Date.now() - (meta.lastUpdate || 0) > 10 * 60 * 1000) {
            runUpdate('reconnect').catch(e => log('reconnect update failed', e.message));
          }
        }
      } catch (e) {
        log('auto reconnect error', e.message);
      }
    }, 800);
  }
};

core.onExit = () => {
  if (!connected) return;
  restoreAfterCrash = true;
  stopTrafficSampler();
  try { sysproxy.disable(); } catch { /* noop */ }
  ownsProxy = false;
  connected = false;
  meta.lastError = KERNEL_EXIT_ERR;
  try { saveMeta(); } catch { /* noop */ }
};

function shutdown() {
  stopTrafficSampler();
  restoreAfterCrash = false;
  if (ownsProxy) {
    try { sysproxy.disable(); } catch { /* noop */ }
    ownsProxy = false;
  }
  connected = false;
  try { core.stop(); } catch { /* noop */ }
  if (totalsDirty) {
    totalsDirty = false;
    try { saveMeta(); } catch { /* noop */ }
  }
}
process.on('SIGINT', () => { shutdown(); process.exit(0); });
process.on('SIGTERM', () => { shutdown(); process.exit(0); });
// Only the instance that actually enabled the proxy may turn it off. Without
// this guard, launching a second copy (which exits immediately after detecting
// the running instance) would silently disable the first copy's system proxy.
process.on('exit', () => { if (ownsProxy) { try { sysproxy.disable(); } catch { /* noop */ } } });

main().catch(e => { log('fatal', e); process.exit(1); });
