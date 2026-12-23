'use strict';
const path = require('path');
const ROOT = process.cwd();
const { fetchText } = require(path.join(ROOT, 'lib', 'fetcher'));
const { parsePayload, isJunkNode } = require(path.join(ROOT, 'lib', 'parse'));
const { regionOf } = require(path.join(ROOT, 'lib', 'region'));
const { mapLimit } = require(path.join(ROOT, 'lib', 'util'));

const GH = 'https://raw.githubusercontent.com';
const CANDS = [
  ['w1770-sub', `${GH}/w1770946466/Auto_proxy/main/sub/sub_merge.txt`, 'uri'],
  ['w1770-b64', `${GH}/w1770946466/Auto_proxy/main/sub/sub_merge_base64.txt`, 'uri'],
  ['learnhard', `${GH}/learnhard-cn/free_proxy_ss/main/ss/ss.txt`, 'uri'],
  ['mianfeifq', `${GH}/mianfeifq/share/main/data2024.txt`, 'uri'],
  ['jsnzkpg', `${GH}/Jsnzkpg/Jsnzkpg/main/Jsnzkpg`, 'uri'],
  ['tbbatbb', `${GH}/tbbatbb/Proxy/master/dist/v2ray.config.txt`, 'uri'],
  ['barryfar', `${GH}/barry-far/V2ray-Configs/main/All_Configs_Sub.txt`, 'uri'],
  ['epodonios', `${GH}/Epodonios/v2ray-configs/main/All_Configs_Sub.txt`, 'uri'],
  ['leon406', `${GH}/Leon406/SubCrawler/main/sub/share/all`, 'uri'],
  ['mksshare', `${GH}/mksshare/mksshare.github.io/main/README.md`, 'md'],
  ['vpei', `${GH}/vpei/Free-Node-Merge/main/README.md`, 'md'],
  ['ermaozi', `${GH}/ermaozi01/free_clash_vpn/main/subscribe/v2ray.txt`, 'uri'],
  ['aiboboxx', `${GH}/aiboboxx/v2rayfree/main/v2`, 'uri'],
  ['pawdroid', `${GH}/Pawdroid/Free-servers/main/sub`, 'uri'],
];

async function load(id, url, kind) {
  const t0 = Date.now();
  try {
    const txt = await fetchText(url, { timeout: 16000, tries: 1 });
    let nodes = [];
    if (kind === 'md') {
      const links = [...new Set((txt.match(/https?:\/\/[^\s)"'<>`]+/g) || []))];
      for (const l of links.slice(0, 6)) {
        try { const t2 = await fetchText(l, { timeout: 12000, tries: 1 }); const p = parsePayload(t2, /\.ya?ml/i.test(l) ? 'clash' : 'uri'); if (p.length) { nodes = p; break; } } catch {}
      }
    } else nodes = parsePayload(txt, kind);
    const clean = nodes.filter(n => !isJunkNode(n));
    const cn = clean.filter(n => regionOf(n.name) === 'cn');
    return `${id.padEnd(12)} ok ${String(Date.now() - t0).padStart(6)}ms total=${String(clean.length).padStart(4)} cn=${String(cn.length).padStart(3)} ${cn.slice(0,2).map(n=>n.name).join(' | ').slice(0,70)}`;
  } catch (e) {
    return `${id.padEnd(12)} ERR ${Date.now() - t0}ms ${String(e.message).split('\n')[0].slice(0, 60)}`;
  }
}

(async () => {
  const out = await mapLimit(CANDS, 4, ([id, url, kind]) => load(id, url, kind));
  for (const line of out) console.log(line);
})();