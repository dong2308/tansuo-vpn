'use strict';
const { execFileSync } = require('child_process');

const KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings';
const BYPASS = '<local>;localhost;127.*;10.*;172.16.*;172.17.*;172.18.*;172.19.*;172.2*;172.30.*;172.31.*;192.168.*';

function reg(args) {
  try {
    execFileSync('reg', args, { stdio: 'ignore', windowsHide: true });
    return true;
  } catch {
    return false;
  }
}

// Returns true only when the registry actually reports the proxy as enabled, so
// the UI never claims "connected" while a security tool silently blocked us.
function enable(port) {
  const a = reg(['add', KEY, '/v', 'ProxyEnable', '/t', 'REG_DWORD', '/d', '1', '/f']);
  const b = reg(['add', KEY, '/v', 'ProxyServer', '/t', 'REG_SZ', '/d', `127.0.0.1:${port}`, '/f']);
  const c = reg(['add', KEY, '/v', 'ProxyOverride', '/t', 'REG_SZ', '/d', BYPASS, '/f']);
  return a && b && c && status();
}

function disable() {
  return reg(['add', KEY, '/v', 'ProxyEnable', '/t', 'REG_DWORD', '/d', '0', '/f']) && !status();
}

function currentServer() {
  try {
    const out = execFileSync('reg', ['query', KEY, '/v', 'ProxyServer'], { encoding: 'utf8', windowsHide: true });
    const m = out.match(/ProxyServer\s+REG_SZ\s+(.+?)\s*$/m);
    return m ? m[1] : '';
  } catch {
    return '';
  }
}

function status() {
  try {
    const out = execFileSync('reg', ['query', KEY, '/v', 'ProxyEnable'], { encoding: 'utf8', windowsHide: true });
    return /0x1\b/.test(out);
  } catch {
    return false;
  }
}

module.exports = { enable, disable, status, currentServer };
