'use strict';

// GitHub raw is often blocked/reset on some networks. Each source URL is tried
// through several public mirrors at the same time; the first usable answer wins
// and the rest are aborted. Racing beats trying them one by one because a dead
// mirror costs the full timeout before the next one even starts.
const MIRRORS = [
  u => 'https://gh-proxy.com/' + u,
  u => 'https://ghproxy.net/' + u,
  u => 'https://ghfast.top/' + u,
  u => 'https://gh.nxnow.top/' + u,
  u => 'https://hk.gh-proxy.com/' + u,
];

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) TansuoVPN/1.0';

const GITHUB_RE = /^https?:\/\/(raw\.githubusercontent\.com|github\.com|gist\.githubusercontent\.com)\//i;
// A link that already points at a GitHub accelerator, e.g.
// https://ghfast.top/https://github.com/user/repo/releases/download/...
const PROXIED_RE = /^https?:\/\/[^/]+\/https?:\/\/(raw\.githubusercontent\.com|github\.com|gist\.githubusercontent\.com)\//i;

// Mirrors only make sense for GitHub URLs; other subscriptions go direct.
// Pasted accelerator links are kept, but the inner URL is also raced through
// the other mirrors so a dead accelerator does not take the source down.
function candidatesFor(url) {
  if (PROXIED_RE.test(url)) {
    const inner = url.slice(url.indexOf('http', url.indexOf('://') + 3));
    return [...new Set([url, ...MIRRORS.map(f => f(inner)), inner])];
  }
  return GITHUB_RE.test(url) ? [...MIRRORS.map(f => f(url)), url] : [url];
}

async function fetchOnce(url, signal) {
  const r = await fetch(url, {
    headers: { 'user-agent': UA, accept: '*/*' },
    signal,
    redirect: 'follow',
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const text = await r.text();
  if (text.length < 20) throw new Error('empty body');
  return text;
}

async function fetchText(url, { timeout = 15000, tries = 2 } = {}) {
  const candidates = candidatesFor(url);
  let lastErr;
  for (let round = 0; round < tries; round++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeout);
    try {
      return await Promise.any(candidates.map(c => fetchOnce(c, ctrl.signal)));
    } catch (e) {
      lastErr = e && Array.isArray(e.errors) ? e.errors[0] : e;
    } finally {
      clearTimeout(timer);
      ctrl.abort();
    }
    if (round + 1 < tries) await new Promise(r => setTimeout(r, 600));
  }
  const why = lastErr && lastErr.message ? lastErr.message : 'timeout';
  throw new Error(`fetch failed: ${url} (${why})`);
}

async function fetchJson(url, opts) {
  return JSON.parse(await fetchText(url, opts));
}

module.exports = { fetchText, fetchJson, MIRRORS };
