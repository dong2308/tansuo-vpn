'use strict';
const os = require('os');

// Virtual adapters (Hyper-V, VMware, WSL, VPN clients) are IPv4 too, and picking
// one of those makes the "phone URL" unreachable from the real Wi-Fi network.
const VIRTUAL = /(?:vEthernet|VMware|VirtualBox|Hyper-V|Loopback|Tailscale|ZeroTier|WSL|Docker|Npcap|TAP-|OpenVPN|WireGuard|VPN)/i;

function score(name, addr) {
  if (/^169\.254\./.test(addr)) return -1;
  if (VIRTUAL.test(name)) return -1;
  if (/^192\.168\./.test(addr)) return 100;
  if (/^10\./.test(addr)) return 80;
  if (/^172\.(?:1[6-9]|2\d|3[01])\./.test(addr)) return 60;
  return 10;
}

function lanIp() {
  let best = '';
  let bestScore = -2;
  const nets = os.networkInterfaces();
  for (const [name, list] of Object.entries(nets)) {
    for (const i of list || []) {
      if (i.internal) continue;
      if (i.family !== 'IPv4' && i.family !== 4) continue;
      if (i.address.startsWith('127.')) continue;
      const s = score(name, i.address);
      if (s > bestScore) { bestScore = s; best = i.address; }
    }
  }
  return best || '127.0.0.1';
}

function isLoopback(addr) {
  const a = String(addr || '').replace(/^::ffff:/i, '');
  return !a || a === '::1' || /^127\./.test(a);
}

function cookieKey(req) {
  const m = /(?:^|;\s*)tk=([^;]+)/.exec(String(req.headers.cookie || ''));
  return m ? decodeURIComponent(m[1]) : '';
}

module.exports = { lanIp, isLoopback, cookieKey };
