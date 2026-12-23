'use strict';
const path = require('path');
const ROOT = process.cwd();
const { fetchText } = require(path.join(ROOT, 'lib', 'fetcher'));
const { parsePayload, isJunkNode } = require(path.join(ROOT, 'lib', 'parse'));
const { regionOf } = require(path.join(ROOT, 'lib', 'region'));

const GH = 'https://raw.githubusercontent.com';
const CANDS = [
  ['ripao-cn', `${GH}/ripaojiedian/freenode/main/sub`, 'uri'],
  ['pawdroid', `${GH}/Pawdroid/Free-servers/main/sub`, 'uri'],
  ['eternity', `${GH}/mahdibland/ShadowsocksAggregator/master/Eternity.yml`, 'clash'],
  ['mianfeifq', `${GH}/mianfeifq/share/main/data2024.txt`, 'uri'],
  ['freefq', `${GH}/freefq/free/master/v2`, 'uri'],
  ['aiboboxx', `${GH}/aiboboxx/v2rayfree/main/v2`, 'uri'],
  ['ermaozi', `${GH}/ermaozi01/free_clash_vpn/main/sub.yaml`, 'clash'],
  ['learnhard', `${GH}/learnhard-cn/free_proxy_ss/main/ss/ss.txt`, 'uri'],
  ['zhangkai', `${GH}/zhangkaiitugithub/passcro/main/speednodes.yaml`, 'clash'],
  ['jsnzkpg', `${GH}/Jsnzkpg/Jsnzkpg/main/Jsnzkpg`, 'uri'],
  ['tbbatbb', `${GH}/tbbatbb/Proxy/master/dist/v2ray.config.txt`, 'uri'],
  ['barry-far', `${GH}/barry-far/V2ray-Configs/main/All_Configs_Sub.txt`, 'uri'],
  ['epodonios', `${GH}/Epodonios/v2ray-configs/main/All_Configs_Sub.txt`, 'uri'],
  ['leon406', `${GH}/Leon406/SubCrawler/main/sub/share/all`, 'uri'],
  ['mksshare', `${GH}/mksshare/mksshare.github.io/main/README.md`, 'md'],
  ['free-nodes', `${GH}/free-nodes/free-nodes/main/README.md`, 'md'],
  ['w1770', `${GH}/w1770946466/Auto_proxy/main/Long_term_subscription_num`, 'uri'],
  ['snakem982-cn', `${GH}/snakem982/proxypool/main/source/clash-meta-2.yaml`, 'clash'],
  ['peasoft', `${GH}/peasoft/NoMoreWalls/master/list.yml`, 'clash'],
];

(async () => {
  for (const [id, url, kind] of CANDS) {
    const t0 = Date.now();
    try {
      const txt = await fetchText(url, { timeout: 25000 });
      let nodes = [];
      if (kind === 'md') {
        const links = [...new Set((txt.match(/https?:\/\/[^\s)"'<>`]+/g) || []))];
        for (const l of links.slice(0, 8)) {
          try { const t2 = await fetchText(l, { timeout: 15000 }); const p = parsePayload(t2, /\.ya?ml/i.test(l) ? 'clash' : 'uri'); if (p.length) { nodes = p; break; } } catch {}
        }
      } else {
        nodes = parsePayload(txt, kind);
      }
      const clean = nodes.filter(n => !isJunkNode(n));
      const cn = clean.filter(n => regionOf(n.name) === 'cn');
      console.log(`${id.padEnd(13)} ok ${String(Date.now() - t0).padStart(6)}ms  total=${String(clean.length).padStart(4)}  cn=${String(cn.length).padStart(3)}  sample=${cn.slice(0, 3).map(n => n.name).join(' | ').slice(0, 80)}`);
    } catch (e) {
      console.log(`${id.padEnd(13)} ERR ${Date.now() - t0}ms ${String(e.message).split('\n')[0].slice(0, 70)}`);
    }
  }
})();