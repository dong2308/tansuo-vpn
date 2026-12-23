'use strict';
// Builds the single-file Windows executable:
//   esbuild bundle -> SEA blob -> copy node.exe -> icon/version (rcedit) -> inject blob
// rcedit must run *before* postject, otherwise the injected section overwrites
// the version resource and Chinese version strings come out garbled.
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const ESBUILD = path.join(ROOT, 'tools', 'bin', 'esbuild.exe');
const RCEDIT = path.join(ROOT, 'tools', 'bin', 'rcedit-x64.exe');
const ICON = fs.existsSync(path.join(ROOT, 'build', 'tansuo.ico'))
  ? path.join(ROOT, 'build', 'tansuo.ico')
  : path.join(ROOT, 'data', 'tansuo.ico');
const OUT = path.join(ROOT, 'dist', '探索VPN.exe');
const BLOB = path.join(ROOT, 'build', 'sea-prep.blob');
const VERSION = '1.1.9.0';
const PRODUCT = '探索VPN';

const POSTJECT_CANDIDATES = [
  path.join(ROOT, 'tools', 'bin', 'postject', 'dist', 'cli.js'),
  path.join(process.env.LOCALAPPDATA || '', 'Temp', 'tansuo-build', 'node_modules', 'postject', 'dist', 'cli.js'),
];

function run(cmd, args, opts = {}) {
  return execFileSync(cmd, args, { stdio: 'inherit', ...opts });
}

function postjectCli() {
  const found = POSTJECT_CANDIDATES.find(p => fs.existsSync(p));
  if (!found) throw new Error('未找到 postject，请先安装到 tools/bin/postject');
  return found;
}

// 1. bundle the server (UI files are embedded as SEA assets, not bundled)
run(ESBUILD, [
  'server.js',
  '--bundle',
  '--platform=node',
  '--target=node20',
  '--format=cjs',
  '--outfile=build/bundle.js',
], { cwd: ROOT });

// 2. turn the bundle into a SEA blob
run(process.execPath, ['--experimental-sea-config', 'build/sea-config.json'], { cwd: ROOT });

// 3. copy the node runtime and stamp icon + version info
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.copyFileSync(process.execPath, OUT);
if (fs.existsSync(ICON) && fs.existsSync(RCEDIT)) {
  run(RCEDIT, [
    OUT,
    '--set-icon', ICON,
    '--set-file-version', VERSION,
    '--set-product-version', VERSION,
    '--set-version-string', 'CompanyName', PRODUCT,
    '--set-version-string', 'FileDescription', PRODUCT + ' - 轻量代理客户端',
    '--set-version-string', 'ProductName', PRODUCT,
    '--set-version-string', 'LegalCopyright', 'Copyright © 2026 ' + PRODUCT,
    '--set-version-string', 'OriginalFilename', PRODUCT + '.exe',
  ], { cwd: ROOT });
}

// 4. inject the blob (postject prints a harmless signature warning)
run(process.execPath, [
  postjectCli(), OUT, 'NODE_SEA_BLOB', BLOB,
  '--sentinel-fuse', 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2',
  '--overwrite',
], { cwd: ROOT });

// 5. keep release/ in sync when it exists
const release = path.join(ROOT, 'release', '探索VPN.exe');
if (fs.existsSync(path.dirname(release))) fs.copyFileSync(OUT, release);

const hash = crypto.createHash('sha256').update(fs.readFileSync(OUT)).digest('hex').toUpperCase();
console.log('SEA exe built:', OUT);
console.log('size:', fs.statSync(OUT).size, 'bytes');
console.log('sha256:', hash);
