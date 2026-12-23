'use strict';
const path = require('path');

let YAML = null;
try {
  YAML = require('../vendor/js-yaml');
} catch { YAML = null; }

const SUPPORTED = new Set([
  'ss', 'vmess', 'vless', 'trojan', 'hysteria', 'hysteria2', 'tuic',
  'anytls', 'socks5', 'http', 'wireguard', 'snell',
]);

// sing-box outbound types -> mihomo proxy types. Selector/urltest/direct/block
// outbounds are routing helpers, not servers, and are skipped.
const SINGBOX_TYPES = {
  shadowsocks: 'ss',
  vmess: 'vmess',
  vless: 'vless',
  trojan: 'trojan',
  hysteria: 'hysteria',
  hysteria2: 'hysteria2',
  tuic: 'tuic',
  anytls: 'anytls',
  socks: 'socks5',
  http: 'http',
};

function b64decode(input) {
  let s = String(input || '').trim().replace(/-/g, '+').replace(/_/g, '/');
  if (s.length % 4) s += '='.repeat(4 - (s.length % 4));
  try { return Buffer.from(s, 'base64').toString('utf8'); } catch { return ''; }
}

function cleanName(name, fallback) {
  let n = String(name || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  if (!n) n = fallback || 'node';
  return n.slice(0, 90);
}

function toPort(v) {
  const n = Number.parseInt(String(v).trim(), 10);
  return Number.isFinite(n) && n > 0 && n < 65536 ? n : 0;
}

function hostOf(u) {
  // URL keeps IPv6 brackets, which mihomo accepts as server value
  return u.hostname;
}

function commonOpts(url, opts) {
  const q = url.searchParams;
  if (q.get('sni') || q.get('peer')) opts.servername = q.get('sni') || q.get('peer');
  if (q.get('allowInsecure') === '1' || q.get('insecure') === '1' || q.get('skip-cert-verify') === '1') {
    opts['skip-cert-verify'] = true;
  }
  if (q.get('alpn')) opts.alpn = q.get('alpn').split(',').map(s => s.trim()).filter(Boolean);
  if (q.get('fp')) opts['client-fingerprint'] = q.get('fp');
  return opts;
}

function transportOpts(url, opts) {
  const q = url.searchParams;
  const net = (q.get('type') || q.get('net') || 'tcp').toLowerCase();
  const host = q.get('host') || '';
  if (net === 'ws') {
    opts.network = 'ws';
    opts['ws-opts'] = { path: q.get('path') || '/', headers: host ? { Host: host } : {} };
  } else if (net === 'grpc') {
    opts.network = 'grpc';
    opts['grpc-opts'] = { 'grpc-service-name': q.get('serviceName') || q.get('servicename') || '' };
  } else if (net === 'h2' || net === 'http') {
    opts.network = 'h2';
    opts['h2-opts'] = { path: q.get('path') || '/', host: host ? host.split(',') : [] };
  }
  return opts;
}

function parseVmess(uri) {
  const json = JSON.parse(b64decode(uri.slice(8)));
  const server = String(json.add || '').trim();
  const port = toPort(json.port);
  if (!server || !port || !json.id) return null;
  const net = String(json.net || 'tcp').toLowerCase();
  const p = {
    name: cleanName(json.ps, server),
    type: 'vmess',
    server,
    port,
    uuid: String(json.id).trim(),
    alterId: Number.parseInt(json.aid, 10) || 0,
    cipher: json.scy || 'auto',
    udp: true,
  };
  if (String(json.tls || '').toLowerCase() === 'tls') {
    p.tls = true;
    p.servername = String(json.sni || json.host || server).trim();
  }
  if (net === 'ws') {
    p.network = 'ws';
    p['ws-opts'] = { path: json.path || '/', headers: json.host ? { Host: String(json.host) } : {} };
  } else if (net === 'grpc') {
    p.network = 'grpc';
    p['grpc-opts'] = { 'grpc-service-name': json.path || '' };
  } else if (net === 'h2') {
    p.network = 'h2';
    p['h2-opts'] = { path: json.path || '/', host: json.host ? String(json.host).split(',') : [] };
  }
  if (json.fp) p['client-fingerprint'] = String(json.fp);
  if (json.alpn) p.alpn = String(json.alpn).split(',').map(s => s.trim()).filter(Boolean);
  return p;
}

function parseSs(uri) {
  let rest = uri.slice(5).split('#')[0].split('?')[0];
  let name = '';
  try { name = decodeURIComponent(uri.split('#')[1] || ''); } catch { name = ''; }
  let method = '', password = '', host = '', port = 0;

  if (rest.includes('@')) {
    const at = rest.lastIndexOf('@');
    let userinfo = rest.slice(0, at);
    const addr = rest.slice(at + 1);
    if (!userinfo.includes(':')) {
      const dec = b64decode(userinfo);
      if (!dec.includes(':')) return null;
      userinfo = dec;
    }
    const idx = userinfo.indexOf(':');
    method = decodeURIComponent(userinfo.slice(0, idx));
    password = decodeURIComponent(userinfo.slice(idx + 1));
    const m = addr.match(/^\[?([^\]]+?)\]?:(\d+)$/);
    if (!m) return null;
    host = m[1];
    port = toPort(m[2]);
  } else {
    const dec = b64decode(rest);
    const m = dec.match(/^([^:]+):([^@]*)@\[?([^\]]+?)\]?:(\d+)$/);
    if (!m) return null;
    method = m[1];
    password = m[2];
    host = m[3];
    port = toPort(m[4]);
  }
  if (!host || !port || !method) return null;
  return {
    name: cleanName(name, host),
    type: 'ss',
    server: host,
    port,
    cipher: method,
    password,
    udp: true,
  };
}

function parseVless(uri) {
  const u = new URL(uri);
  if (!u.username || !u.hostname) return null;
  const port = toPort(u.port);
  if (!port) return null;
  const p = {
    name: cleanName(decodeURIComponent(u.hash.slice(1)), u.hostname),
    type: 'vless',
    server: hostOf(u),
    port,
    uuid: decodeURIComponent(u.username),
    udp: true,
  };
  const q = u.searchParams;
  if (q.get('flow')) p.flow = q.get('flow');
  const sec = (q.get('security') || '').toLowerCase();
  if (sec === 'tls') p.tls = true;
  if (sec === 'reality') {
    p.tls = true;
    p.servername = q.get('sni') || q.get('host') || hostOf(u);
    p['reality-opts'] = {
      'public-key': q.get('pbk') || '',
      'short-id': q.get('sid') || '',
    };
  }
  if (sec === 'tls') p.servername = q.get('sni') || q.get('host') || hostOf(u);
  commonOpts(u, p);
  transportOpts(u, p);
  return p;
}

function parseTrojan(uri) {
  const u = new URL(uri);
  if (!u.username || !u.hostname) return null;
  const port = toPort(u.port);
  if (!port) return null;
  const p = {
    name: cleanName(decodeURIComponent(u.hash.slice(1)), u.hostname),
    type: 'trojan',
    server: hostOf(u),
    port,
    password: decodeURIComponent(u.username),
    udp: true,
  };
  commonOpts(u, p);
  transportOpts(u, p);
  return p;
}

function parseHysteria2(uri) {
  const u = new URL(uri);
  const port = toPort(u.port);
  if (!u.hostname || !port) return null;
  const p = {
    name: cleanName(decodeURIComponent(u.hash.slice(1)), u.hostname),
    type: 'hysteria2',
    server: hostOf(u),
    port,
    password: decodeURIComponent(u.username || u.password || ''),
  };
  const q = u.searchParams;
  if (q.get('sni')) p.sni = q.get('sni');
  if (q.get('insecure') === '1') p['skip-cert-verify'] = true;
  if (q.get('obfs')) { p.obfs = q.get('obfs'); p['obfs-password'] = q.get('obfs-password') || ''; }
  if (q.get('alpn')) p.alpn = q.get('alpn').split(',');
  return p;
}

function parseTuic(uri) {
  const u = new URL(uri);
  const port = toPort(u.port);
  if (!u.hostname || !port) return null;
  const p = {
    name: cleanName(decodeURIComponent(u.hash.slice(1)), u.hostname),
    type: 'tuic',
    server: hostOf(u),
    port,
    uuid: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password || ''),
    udp: true,
  };
  const q = u.searchParams;
  if (q.get('sni')) p.sni = q.get('sni');
  if (q.get('alpn')) p.alpn = q.get('alpn').split(',');
  if (q.get('congestion_control')) p['congestion-controller'] = q.get('congestion_control');
  if (q.get('allow_insecure') === '1') p['skip-cert-verify'] = true;
  return p;
}

function parseAnyTls(uri) {
  const u = new URL(uri);
  const port = toPort(u.port);
  if (!u.hostname || !port) return null;
  const p = {
    name: cleanName(decodeURIComponent(u.hash.slice(1)), u.hostname),
    type: 'anytls',
    server: hostOf(u),
    port,
    password: decodeURIComponent(u.username || ''),
  };
  const q = u.searchParams;
  if (q.get('sni')) p.sni = q.get('sni');
  if (q.get('insecure') === '1') p['skip-cert-verify'] = true;
  return p;
}

function parseUri(uri) {
  try {
    const lower = uri.slice(0, 20).toLowerCase();
    if (lower.startsWith('vmess://')) return parseVmess(uri);
    if (lower.startsWith('vless://')) return parseVless(uri);
    if (lower.startsWith('trojan://')) return parseTrojan(uri);
    if (lower.startsWith('ss://')) return parseSs(uri);
    if (lower.startsWith('hysteria2://') || lower.startsWith('hy2://')) return parseHysteria2(uri);
    if (lower.startsWith('tuic://')) return parseTuic(uri);
    if (lower.startsWith('anytls://')) return parseAnyTls(uri);
  } catch { return null; }
  return null;
}

function normalizeClashProxy(p) {
  if (!p || typeof p !== 'object') return null;
  const type = String(p.type || '').toLowerCase();
  if (!SUPPORTED.has(type)) return null;
  const server = String(p.server || '').trim();
  const port = toPort(p.port);
  if (!server || !port) return null;
  const out = { ...p, type, server, port, name: cleanName(p.name, server) };
  for (const k of Object.keys(out)) {
    if (out[k] === null || out[k] === undefined) delete out[k];
  }
  return out;
}

function splitFlow(body) {
  const parts = [];
  let cur = '', quote = null;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (quote) {
      cur += ch;
      if (ch === quote && body[i - 1] !== '\\') quote = null;
    } else if (ch === '"' || ch === "'") { quote = ch; cur += ch; }
    else if (ch === ',' || ch === '，') { parts.push(cur); cur = ''; }
    else cur += ch;
  }
  if (cur.trim()) parts.push(cur);
  return parts;
}

function scalar(v) {
  let s = String(v).trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1);
  }
  if (/^-?\d+$/.test(s)) return Number(s);
  if (/^(true|false)$/i.test(s)) return s.toLowerCase() === 'true';
  if (s === 'null' || s === '~') return null;
  return s;
}

// Tolerant parser for flow-style clash proxies. Some public repos emit YAML that
// strict parsers reject (unquoted IPv6, stray quotes); mihomo is forgiving, so we are too.
function parseFlowProxies(text) {
  const out = [];
  let inProxies = false;
  for (const raw of String(text).split(/\r?\n/)) {
    if (/^proxies\s*:/.test(raw)) { inProxies = true; continue; }
    if (!inProxies) continue;
    if (inProxies && /^[A-Za-z_][\w-]*\s*:/.test(raw) && !/^proxies\s*:/.test(raw)) break;
    const m = raw.match(/^\s*-\s*\{(.*)\}\s*$/);
    if (!m) continue;
    const obj = {};
    for (const part of splitFlow(m[1])) {
      const idx = part.indexOf(':');
      if (idx < 0) continue;
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      if (!k) continue;
      obj[k] = scalar(v);
    }
    if (obj.server && obj.port && obj.type) out.push(obj);
  }
  return out;
}

// sing-box exports use a different schema from Clash: outbounds carry
// server_port, a nested tls object and a transport object. Translate them into
// the mihomo proxy fields the rest of the app already understands.
function singBoxProxy(o) {
  if (!o || typeof o !== 'object') return null;
  const type = SINGBOX_TYPES[String(o.type || '').toLowerCase()];
  if (!type) return null;
  const server = String(o.server || '').trim();
  const port = toPort(o.server_port);
  if (!server || !port) return null;

  const p = {
    name: cleanName(o.tag, server),
    type,
    server,
    port,
  };

  if (type === 'ss') {
    p.cipher = o.method;
    p.password = o.password;
    p.udp = true;
  } else if (type === 'vmess') {
    p.uuid = o.uuid;
    p.alterId = Number.parseInt(o.alter_id, 10) || 0;
    p.cipher = o.security || 'auto';
    p.udp = true;
  } else if (type === 'vless') {
    p.uuid = o.uuid;
    if (o.flow) p.flow = o.flow;
    p.udp = true;
  } else if (type === 'trojan' || type === 'anytls' || type === 'hysteria2') {
    p.password = o.password;
    p.udp = true;
  } else if (type === 'tuic') {
    p.uuid = o.uuid;
    p.password = o.password;
    p.udp = true;
  } else if (type === 'hysteria') {
    p['auth-str'] = o.auth_str || o.authStr || o.password || '';
    // mihomo requires up/down for the hysteria protocol.
    p.up = `${Number(o.up_mbps) || 20} Mbps`;
    p.down = `${Number(o.down_mbps) || 20} Mbps`;
    p.udp = true;
  } else if (type === 'socks5' || type === 'http') {
    if (o.username) p.username = o.username;
    if (o.password) p.password = o.password;
  }

  const tls = o.tls && o.tls.enabled ? o.tls : null;
  if (tls) {
    if (type === 'vmess' || type === 'vless') p.tls = true;
    const sni = tls.server_name || tls.serverName || '';
    if (sni) {
      // mihomo names the SNI field differently for VMess/VLESS and for the
      // TLS-always protocols (trojan / hysteria / tuic / anytls).
      if (type === 'vmess' || type === 'vless') p.servername = String(sni);
      else p.sni = String(sni);
    }
    if (tls.insecure) p['skip-cert-verify'] = true;
    if (Array.isArray(tls.alpn) && tls.alpn.length) p.alpn = tls.alpn.map(String);
    if (tls.utls && tls.utls.enabled && tls.utls.fingerprint) {
      p['client-fingerprint'] = String(tls.utls.fingerprint);
    }
    if (type === 'vless' && tls.reality && tls.reality.enabled) {
      p['reality-opts'] = {
        'public-key': tls.reality.public_key || '',
        'short-id': tls.reality.short_id || '',
      };
    }
  }

  const tr = o.transport;
  if (tr && tr.type) {
    const tt = String(tr.type).toLowerCase();
    if (tt === 'ws') {
      const headers = {};
      if (tr.headers && typeof tr.headers === 'object') {
        for (const [k, v] of Object.entries(tr.headers)) headers[k] = String(v);
      }
      p.network = 'ws';
      p['ws-opts'] = { path: tr.path || '/', headers };
    } else if (tt === 'grpc') {
      p.network = 'grpc';
      p['grpc-opts'] = { 'grpc-service-name': tr.service_name || tr.serviceName || '' };
    } else if (tt === 'http' || tt === 'h2') {
      const host = tr.host ? (Array.isArray(tr.host) ? tr.host : [tr.host]) : [];
      p.network = 'h2';
      p['h2-opts'] = { path: tr.path || '/', host: host.map(String) };
    }
  }

  for (const k of Object.keys(p)) {
    if (p[k] === null || p[k] === undefined) delete p[k];
  }
  return p;
}

function parseSingBox(text) {
  let doc;
  try { doc = JSON.parse(String(text || '').replace(/^\uFEFF/, '').trim()); } catch { return []; }
  const list = Array.isArray(doc) ? doc : (doc && Array.isArray(doc.outbounds) ? doc.outbounds : null);
  if (!list) return [];
  return list.map(singBoxProxy).filter(Boolean);
}

function parseClash(text) {
  if (YAML) {
    try {
      const doc = YAML.load(text);
      if (doc) {
        const list = Array.isArray(doc) ? doc : doc.proxies;
        if (Array.isArray(list)) {
          const mapped = list.map(normalizeClashProxy).filter(Boolean);
          if (mapped.length) return mapped;
        }
      }
    } catch { /* fall through to tolerant parser */ }
  }
  return parseFlowProxies(text).map(normalizeClashProxy).filter(Boolean);
}

function looksLikeBase64Block(text) {
  const s = text.trim();
  if (s.includes('://')) return false;
  if (!/^[A-Za-z0-9+/=_\-\s]+$/.test(s)) return false;
  return s.replace(/\s/g, '').length > 40;
}

function parseUriList(text) {
  let body = text.trim();
  if (looksLikeBase64Block(body)) body = b64decode(body);
  const out = [];
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const p = parseUri(line);
    if (p) out.push(p);
  }
  return out;
}

function parsePayload(text, kind) {
  const t = String(text || '');
  // sing-box configs are JSON documents; only treat them as such when the body
  // really starts with an object, so a YAML file mentioning "outbounds" in a
  // comment cannot be misread.
  if (kind === 'singbox' || /^\uFEFF?\s*\{[\s\S]*"outbounds"\s*:/.test(t)) {
    const fromJson = parseSingBox(t);
    if (fromJson.length) return fromJson;
  }
  if (kind === 'clash' || /^proxies\s*:/m.test(t) || /^proxy-groups\s*:/m.test(t)) {
    const fromYaml = parseClash(t);
    if (fromYaml.length) return fromYaml;
  }
  return parseUriList(t);
}

function dedupe(nodes) {
  // Node names must not collide with mihomo's built-in targets or with the
  // proxy-group names we generate, otherwise the kernel rejects the config.
  const reserved = new Set([
    'DIRECT', 'REJECT', 'REJECT-DROP', 'PASS', 'GLOBAL', 'COMPATIBLE',
    '🚀 节点选择', '♻️ 自动选择', '🇨🇳 国内节点', '🌍 国外节点',
  ]);
  const seen = new Map();
  const names = new Set();
  const out = [];
  for (const n of nodes) {
    const secret = n.uuid || n.password || '';
    const key = [n.type, n.server, n.port, secret, n.network || '', n.servername || ''].join('|');
    if (seen.has(key)) continue;
    seen.set(key, true);
    let name = n.name;
    if (reserved.has(name.toUpperCase())) name = name + ' 节点';
    let i = 2;
    while (names.has(name)) name = `${n.name} #${i++}`;
    names.add(name);
    out.push({ ...n, name });
  }
  return out;
}

const SS_CIPHER_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{1,39}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NETWORKS = new Set(['tcp', 'ws', 'grpc', 'h2', 'http', 'quic']);

function isJunkNode(n) {
  const server = String(n.server || '');
  if (!server || server.length > 253 || /\s/.test(server)) return true;
  if (/[\u0000-\u001f\u007f]/.test(server)) return true;
  if (/^127\./.test(server) || /^0\.0\.0\.0$/.test(server) || /^10\./.test(server)) return true;
  if (/^192\.168\./.test(server)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(server)) return true;
  if (/^(192\.0\.2|198\.51\.100|203\.0\.113)\./.test(server)) return true;
  if (/^(localhost|example\.com)$/i.test(server)) return true;
  const name = String(n.name || '');
  if (/(剩余|过期|到期|官网|订阅|发布|网址|域名|防范|劫持|广告|流量|套餐|购买|重置|群组|电报|TG群)/i.test(name)) return true;
  if (Number(n.port) === 1) return true;
  if (!n.server || !n.port) return true;

  const type = String(n.type || '').toLowerCase();
  if (n.network && !NETWORKS.has(String(n.network).toLowerCase())) return true;

  if (type === 'ss') {
    const cipher = String(n.cipher || '');
    if (!SS_CIPHER_RE.test(cipher)) return true;
    if (cipher.toLowerCase() === 'none') return true;
    if (!n.password) return true;
  }
  if (type === 'vmess' || type === 'vless') {
    if (!UUID_RE.test(String(n.uuid || ''))) return true;
  }
  if (type === 'trojan' || type === 'anytls' || type === 'hysteria2') {
    if (!n.password) return true;
  }
  if (type === 'tuic') {
    if (!UUID_RE.test(String(n.uuid || ''))) return true;
    if (!n.password) return true;
  }
  return false;
}

module.exports = { parsePayload, parseClash, parseSingBox, parseUriList, parseUri, dedupe, cleanName, isJunkNode };
