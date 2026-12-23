'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { ROOT, DATA, ensureDir, isSea } = require('./util');
const { isDomestic } = require('./region');

const CONFIG = path.join(DATA, 'config.yaml');
const LOG = path.join(DATA, 'core.log');
const CORE_NAME = process.platform === 'win32' ? 'mihomo.exe' : 'mihomo';

function coreExe() {
  const p = path.join(ROOT, 'core', CORE_NAME);
  if (!isSea) return p;
  try {
    const { sea } = require('./util');
    const buf = Buffer.from(sea.getRawAsset('core/' + CORE_NAME));
    const stamp = path.join(ROOT, 'core', '.mihomo.sha');
    const want = require('crypto').createHash('sha1').update(buf).digest('hex').slice(0, 16);
    try { if (fs.existsSync(p) && fs.readFileSync(stamp, 'utf8').trim() === want) return p; } catch { /* retry */ }
    fs.mkdirSync(path.join(ROOT, 'core'), { recursive: true });
    fs.writeFileSync(p + '.tmp', buf);
    fs.renameSync(p + '.tmp', p);
    fs.writeFileSync(stamp, want);
  } catch (e) { /* fall back to dev layout */ }
  return p;
}

const GROUP_SELECT = '🚀 节点选择';
const GROUP_AUTO = '♻️ 自动选择';
const GROUP_CN = '🇨🇳 国内节点';
const GROUP_INTL = '🌍 国外节点';

function q(s) { return JSON.stringify(String(s)); }

function rotateLog(file, max = 8 * 1024 * 1024) {
  try {
    if (fs.statSync(file).size <= max) return;
    try { fs.unlinkSync(file + '.1'); } catch { /* noop */ }
    fs.renameSync(file, file + '.1');
  } catch { /* noop */ }
}

function emitProxy(n) {
  return '  - ' + JSON.stringify(n);
}

function buildConfig({ nodes, mixedPort, controllerPort, secret, testUrl }) {
  const names = nodes.map(n => n.name);
  const groupNodes = names.length ? names : ['DIRECT'];
  // nodes arrive stability-first after a test run; the auto group only needs to
  // watch the steadiest handful instead of all several hundred.
  const autoNodes = groupNodes.slice(0, 60);
  const domNodes = nodes.filter(n => isDomestic(n.name)).map(n => n.name).slice(0, 16);
  const intlNodes = nodes.filter(n => !isDomestic(n.name)).map(n => n.name).slice(0, 16);
  const lines = [
    `mixed-port: ${mixedPort}`,
    'allow-lan: false',
    'bind-address: 127.0.0.1',
    'mode: rule',
    'log-level: warning',
    'ipv6: false',
    'unified-delay: true',
    'tcp-concurrent: true',
    `external-controller: 127.0.0.1:${controllerPort}`,
    `secret: ${q(secret)}`,
    'dns:',
    '  enable: true',
    '  ipv6: false',
    '  enhanced-mode: fake-ip',
    '  fake-ip-range: 198.18.0.1/16',
    '  fake-ip-filter: ["*.lan", "*.local", "localhost.ptlogin2.qq.com", "*.msftconnecttest.com", "*.msftncsi.com"]',
    '  default-nameserver: ["223.5.5.5", "119.29.29.29"]',
    '  nameserver: ["https://doh.pub/dns-query", "https://dns.alidns.com/dns-query"]',
    '  fallback: ["tls://8.8.8.8:853", "tls://1.1.1.1:853"]',
    '  fallback-filter: {geoip: false}',
  ];
  if (!nodes.length) {
    lines.push('proxies: []');
  } else {
    lines.push('proxies:');
    for (const n of nodes) lines.push(emitProxy(n));
  }
  lines.push('proxy-groups:');
  lines.push('  - ' + JSON.stringify({
    name: GROUP_AUTO,
    type: 'url-test',
    url: testUrl,
    interval: 120,
    tolerance: 50,
    lazy: false,
    timeout: 3000,
    'expected-status': 204,
    proxies: autoNodes,
  }));
  // Domestic/overseas groups use fallback instead of url-test: they stick to
  // the current node until it actually fails, so a few dozen milliseconds of
  // jitter no longer switches the whole tunnel several times an hour.
  lines.push('  - ' + JSON.stringify({
    name: GROUP_CN,
    type: 'fallback',
    url: testUrl,
    interval: 60,
    lazy: false,
    timeout: 3000,
    'expected-status': 204,
    proxies: domNodes.length ? domNodes : ['DIRECT'],
  }));
  lines.push('  - ' + JSON.stringify({
    name: GROUP_INTL,
    type: 'fallback',
    url: testUrl,
    interval: 60,
    lazy: false,
    timeout: 3000,
    'expected-status': 204,
    proxies: intlNodes.length ? intlNodes : autoNodes,
  }));
  lines.push('  - ' + JSON.stringify({
    name: GROUP_SELECT,
    type: 'select',
    proxies: [GROUP_AUTO, GROUP_CN, GROUP_INTL, ...groupNodes],
  }));
  lines.push('rules:');
  const cn = ['cn', 'baidu.com', 'qq.com', 'tencent.com', 'taobao.com', 'tmall.com', 'jd.com',
    'bilibili.com', 'zhihu.com', 'weibo.com', '163.com', '126.com', 'alicdn.com', 'alipay.com',
    'douyin.com', 'bytedance.com', 'mi.com', 'huawei.com', 'csdn.net', 'iqiyi.com', 'youku.com'];
  for (const d of cn) lines.push(`  - DOMAIN-SUFFIX,${d},DIRECT`);
  lines.push(`  - MATCH,${GROUP_SELECT}`);
  return lines.join('\n') + '\n';
}

class Mihomo {
  constructor(opts) {
    this.mixedPort = opts.mixedPort;
    this.controllerPort = opts.controllerPort;
    this.secret = opts.secret;
    this.testUrl = opts.testUrl;
    this.proc = null;
    this.ready = false;
    this.lastError = '';
    this.restarts = 0;
  }

  get apiBase() { return `http://127.0.0.1:${this.controllerPort}`; }

  headers() {
    return { authorization: `Bearer ${this.secret}`, 'content-type': 'application/json' };
  }

  async api(pathname, { method = 'GET', body, timeout = 8000 } = {}) {
    const r = await fetch(this.apiBase + pathname, {
      method,
      headers: this.headers(),
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeout),
    });
    const text = await r.text();
    if (!r.ok) throw new Error(`${method} ${pathname} -> ${r.status} ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : null;
  }

  writeConfig(nodes) {
    ensureDir(DATA);
    const yaml = buildConfig({
      nodes,
      mixedPort: this.mixedPort,
      controllerPort: this.controllerPort,
      secret: this.secret,
      testUrl: this.testUrl,
    });
    // Write then rename: a crash mid-write can never leave a truncated config
    // that would make the kernel refuse to start on the next launch.
    const tmp = CONFIG + '.tmp';
    fs.writeFileSync(tmp, yaml);
    fs.renameSync(tmp, CONFIG);
    return yaml;
  }

  start() {
    if (this.proc) return;
    const CORE = coreExe();
    if (!fs.existsSync(CORE)) throw new Error('未找到 core/mihomo.exe，请先运行安装脚本');
    ensureDir(DATA);
    rotateLog(LOG);
    this.stopping = false;
    const out = fs.createWriteStream(LOG, { flags: 'a' });
    out.write(`\n===== ${new Date().toISOString()} start =====\n`);
    this.proc = spawn(CORE, ['-d', DATA, '-f', CONFIG], { cwd: ROOT, windowsHide: true });
    this.proc.stdout.pipe(out);
    this.proc.stderr.pipe(out);
    this.proc.on('exit', (code) => {
      this.proc = null;
      this.ready = false;
      try { out.end(); } catch { /* noop */ }
      this.lastError = `内核已退出（${code}）`;
      if (this.stopping) return;
      try { if (this.onExit) this.onExit(code); } catch { /* noop */ }
      this.scheduleRestart();
    });
    this.proc.on('error', (e) => {
      this.lastError = e.message;
      this.proc = null;
      this.ready = false;
      if (!this.stopping) this.scheduleRestart();
    });
  }

  // Back off when the kernel keeps dying (bad config / port stolen / antivirus
  // quarantined the binary) instead of restarting every 3 seconds forever.
  scheduleRestart() {
    if (this.stopping || this.restartTimer) return;
    if (Date.now() - (this.readyAt || 0) > 60000) this.restarts = 0;
    const wait = Math.min(60000, 3000 * Math.pow(2, Math.min(this.restarts || 0, 4)));
    this.restarts = (this.restarts || 0) + 1;
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      if (this.stopping) return;
      try { this.start(); } catch { /* noop */ }
      // A restarted kernel must be probed again: without this, `ready` stayed
      // false forever and the UI kept reporting "内核尚未就绪" after any crash.
      this.waitReady(20000).then((ok) => {
        if (!ok) return;
        try { if (this.onReady) this.onReady(); } catch { /* noop */ }
      }).catch(() => {});
    }, wait);
  }

  async waitReady(ms = 20000) {
    const deadline = Date.now() + ms;
    while (Date.now() < deadline) {
      try {
        await this.api('/version', { timeout: 1500 });
        this.ready = true;
        this.readyAt = Date.now();
        this.lastError = '';
        return true;
      } catch { await new Promise(r => setTimeout(r, 400)); }
    }
    this.ready = false;
    return false;
  }

  async reload() {
    await this.api('/configs', { method: 'PUT', body: { path: CONFIG }, timeout: 20000 });
  }

  async select(group, name) {
    await this.api(`/proxies/${encodeURIComponent(group)}`, { method: 'PUT', body: { name } });
  }

  async proxies() {
    const data = await this.api('/proxies');
    return data.proxies || {};
  }

  async delay(name, timeout = 4000) {
    const u = `/proxies/${encodeURIComponent(name)}/delay?timeout=${timeout}&url=${encodeURIComponent(this.testUrl)}`;
    try {
      const r = await this.api(u, { timeout: timeout + 3000 });
      return typeof r.delay === 'number' ? r.delay : -1;
    } catch { return -1; }
  }

  stop() {
    this.stopping = true;
    if (this.restartTimer) { clearTimeout(this.restartTimer); this.restartTimer = null; }
    if (this.proc) {
      try { this.proc.kill(); } catch { /* noop */ }
      this.proc = null;
    }
    this.ready = false;
  }
}

module.exports = { Mihomo, GROUP_SELECT, GROUP_AUTO, GROUP_CN, GROUP_INTL, buildConfig };
