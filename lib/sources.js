'use strict';

const GH = 'https://raw.githubusercontent.com';

// node.v2rayfree.org publishes four numbered batches every day as
// /uploads/YYYY/MM/<n>-YYYYMMDD.txt, plus a Clash file 1-YYYYMMDD.yaml and a
// sing-box JSON. The files are written the evening before, so both today and
// yesterday are requested; missing batches just parse to zero nodes.
const V2F = 'https://node.v2rayfree.org/uploads';

function v2fDays() {
  const t = new Date(Date.now() + 8 * 3600 * 1000);
  const out = [];
  for (const back of [0, 1]) {
    const d = new Date(t.getTime() - back * 86400000);
    out.push(String(d.getUTCFullYear())
      + String(d.getUTCMonth() + 1).padStart(2, '0')
      + String(d.getUTCDate()).padStart(2, '0'));
  }
  return out;
}

function v2fPath(day, file) {
  return `${V2F}/${day.slice(0, 4)}/${day.slice(4, 6)}/${file}`;
}

// SoliSpirit publishes one file per country; the file name is the only reliable
// region signal (node names are often the same spam string), so each country is
// its own source and carries a flag that gets prefixed onto the node names.
const COUNTRIES = [
  ['China', '🇨🇳', '中国', 'cn', 260],
  ['Hong_Kong', '🇭🇰', '香港', 'intl', 120],
  ['Taiwan', '🇹🇼', '台湾', 'intl', 60],
  ['Japan', '🇯🇵', '日本', 'intl', 110],
  ['South_Korea', '🇰🇷', '韩国', 'intl', 60],
  ['Singapore', '🇸🇬', '新加坡', 'intl', 60],
  ['Malaysia', '🇲🇾', '马来西亚', 'intl', 40],
  ['Thailand', '🇹🇭', '泰国', 'intl', 40],
  ['Vietnam', '🇻🇳', '越南', 'intl', 40],
  ['Philippines', '🇵🇭', '菲律宾', 'intl', 40],
];

const COUNTRY_SOURCES = COUNTRIES.map(([file, flag, label, region, cap]) => ({
  id: 'soli-' + file.toLowerCase().replace(/_/g, ''),
  name: `SoliSpirit · ${label}`,
  kind: 'uri',
  cap,
  flag,
  region,
  homepage: 'https://github.com/SoliSpirit/v2ray-configs',
  url: () => `${GH}/SoliSpirit/v2ray-configs/main/Countries/${file}.txt`,
}));

const SOURCES = [
  ...COUNTRY_SOURCES,
  {
    id: 'nomorewalls',
    name: 'NoMoreWalls（每小时更新）',
    kind: 'clash',
    cap: 200,
    region: 'intl',
    homepage: 'https://github.com/peasoft/NoMoreWalls',
    url: () => `${GH}/peasoft/NoMoreWalls/master/list.yml`,
  },
  {
    id: 'nomorewalls-uri',
    name: 'NoMoreWalls 订阅',
    kind: 'uri',
    cap: 160,
    region: 'intl',
    homepage: 'https://github.com/peasoft/NoMoreWalls',
    url: () => `${GH}/peasoft/NoMoreWalls/master/list.txt`,
  },
  {
    id: 'snakem982',
    name: 'proxypool（高频更新）',
    kind: 'clash',
    cap: 160,
    region: 'intl',
    homepage: 'https://github.com/snakem982/proxypool',
    url: () => `${GH}/snakem982/proxypool/main/source/clash-meta-2.yaml`,
  },
  {
    id: 'ripao-clash',
    name: 'ripaojiedian Clash（国内机场）',
    kind: 'clash',
    cap: 120,
    region: 'intl',
    homepage: 'https://github.com/ripaojiedian/freenode',
    url: () => `${GH}/ripaojiedian/freenode/main/clash`,
  },
  {
    id: 'ripao-uri',
    name: 'ripaojiedian 订阅（国内机场）',
    kind: 'uri',
    cap: 80,
    region: 'intl',
    homepage: 'https://github.com/ripaojiedian/freenode',
    url: () => `${GH}/ripaojiedian/freenode/main/sub`,
  },
  {
    id: 'aiboboxx',
    name: 'v2rayfree（每日更新）',
    kind: 'uri',
    cap: 80,
    region: 'intl',
    homepage: 'https://github.com/aiboboxx/v2rayfree',
    url: () => `${GH}/aiboboxx/v2rayfree/main/sub`,
  },
  {
    id: 'mfuu',
    name: 'mfuu/v2ray（每日更新）',
    kind: 'clash',
    cap: 140,
    region: 'intl',
    homepage: 'https://github.com/mfuu/v2ray',
    url: () => `${GH}/mfuu/v2ray/main/sub.yaml`,
  },
  {
    id: 'barabama',
    name: 'FreeNodes 合并池',
    kind: 'clash',
    cap: 160,
    region: 'intl',
    homepage: 'https://github.com/Barabama/FreeNodes',
    url: () => `${GH}/Barabama/FreeNodes/main/nodes/merged.yaml`,
  },
  {
    id: 'eternity',
    name: 'ShadowsocksAggregator',
    kind: 'clash',
    cap: 160,
    region: 'intl',
    homepage: 'https://github.com/mahdibland/ShadowsocksAggregator',
    url: () => `${GH}/mahdibland/ShadowsocksAggregator/master/Eternity.yml`,
  },
  {
    id: 'aliilapro',
    name: 'v2rayNG-Config 全网池',
    kind: 'uri',
    cap: 180,
    region: 'intl',
    homepage: 'https://github.com/ALIILAPRO/v2rayNG-Config',
    url: () => `${GH}/ALIILAPRO/v2rayNG-Config/main/server.txt`,
  },
  {
    id: 'mahdibland',
    name: 'V2RayAggregator（聚合）',
    kind: 'uri',
    cap: 220,
    region: 'intl',
    homepage: 'https://github.com/mahdibland/V2RayAggregator',
    url: () => `${GH}/mahdibland/V2RayAggregator/master/sub/sub_merge.txt`,
  },
  {
    id: 'dailyfreevpn',
    name: 'Daily Free VPN（Cloudflare 优化）',
    kind: 'clash',
    cap: 140,
    region: 'intl',
    homepage: 'https://github.com/cbusifabcap/daily_free_vpn',
    url: () => `${GH}/cbusifabcap/daily_free_vpn/main/sub/ClashMeta.yml`,
  },
  {
    id: 'bocchi',
    name: 'Bocchi 订阅',
    kind: 'clash',
    cap: 50,
    region: 'intl',
    homepage: 'https://github.com/hwanz/SSR-V2ray-Trojan-vpn',
    url: () => 'https://links.bocchi2b.top/clash',
  },
  {
    id: 'ruk1ng',
    name: 'freeSub',
    kind: 'clash',
    cap: 80,
    region: 'intl',
    homepage: 'https://github.com/Ruk1ng001/freeSub',
    url: () => `${GH}/Ruk1ng001/freeSub/main/clash.yaml`,
  },
  {
    id: 'ermaozi',
    name: 'free_clash_vpn（每日更新）',
    kind: 'uri',
    cap: 60,
    region: 'intl',
    homepage: 'https://github.com/ermaozi01/free_clash_vpn',
    url: () => `${GH}/ermaozi01/free_clash_vpn/main/subscribe/v2ray.txt`,
  },
  {
    id: 'hans',
    name: 'v2ray-subscription',
    kind: 'uri',
    cap: 60,
    region: 'intl',
    homepage: 'https://github.com/hans-thomas/v2ray-subscription',
    url: () => `${GH}/hans-thomas/v2ray-subscription/master/servers.txt`,
  },
  {
    id: 'pawdroid',
    name: 'Free-servers',
    kind: 'uri',
    cap: 50,
    region: 'intl',
    homepage: 'https://github.com/Pawdroid/Free-servers',
    url: () => `${GH}/Pawdroid/Free-servers/main/sub`,
  },
  {
    id: 'freefq',
    name: 'freefq/free（国内机场）',
    kind: 'uri',
    cap: 60,
    region: 'intl',
    homepage: 'https://github.com/freefq/free',
    url: () => `${GH}/freefq/free/master/v2`,
  },
  {
    id: 'zhangkai',
    name: 'passcro（国内机场）',
    kind: 'clash',
    cap: 60,
    region: 'intl',
    homepage: 'https://github.com/zhangkaiitugithub/passcro',
    url: () => `${GH}/zhangkaiitugithub/passcro/main/speednodes.yaml`,
  },
  {
    id: 'w1770',
    name: 'Auto_proxy（含中国节点）',
    kind: 'uri',
    cap: 160,
    region: 'intl',
    homepage: 'https://github.com/w1770946466/Auto_proxy',
    url: () => `${GH}/w1770946466/Auto_proxy/main/Long_term_subscription_num`,
  },
  {
    id: 'shuaidaoya',
    name: 'FreeNodes 历史池（约 3.6k）',
    kind: 'clash',
    cap: 220,
    region: 'intl',
    homepage: 'https://github.com/shuaidaoya/FreeNodes',
    url: () => `${GH}/shuaidaoya/FreeNodes/main/nodes/history.yaml`,
  },
  {
    id: 'topfreeproxy',
    name: 'TopFreeProxy 合并池（约 2.4k）',
    kind: 'clash',
    cap: 200,
    region: 'intl',
    homepage: 'https://github.com/VPN-Subcription-Links/ClashX-V2Ray-TopFreeProxy',
    url: () => `${GH}/VPN-Subcription-Links/ClashX-V2Ray-TopFreeProxy/main/combine/clash.config.yaml`,
  },
  {
    id: 'au1rxx-1',
    name: '已验证订阅池（1）',
    kind: 'clash',
    cap: 180,
    region: 'intl',
    homepage: 'https://github.com/Au1rxx/free-vpn-subscriptions',
    url: () => `${GH}/Au1rxx/free-vpn-subscriptions/main/output/all-verified/clash-0001.yaml`,
  },
  {
    id: 'au1rxx-2',
    name: '已验证订阅池（2）',
    kind: 'clash',
    cap: 120,
    region: 'intl',
    homepage: 'https://github.com/Au1rxx/free-vpn-subscriptions',
    url: () => `${GH}/Au1rxx/free-vpn-subscriptions/main/output/all-verified/clash-0002.yaml`,
  },
  {
    id: 'ermaozi-public',
    name: 'ermaozi 免费机场（每日更新）',
    kind: 'clash',
    cap: 140,
    region: 'intl',
    homepage: 'https://github.com/ermaozi/get_subscribe',
    url: () => `${GH}/ermaozi/get_subscribe/main/subscribe/clash.yml`,
  },
  {
    id: 'chengaopan',
    name: 'AutoMergePublicNodes（合并）',
    kind: 'clash',
    cap: 140,
    region: 'intl',
    homepage: 'https://github.com/chengaopan/AutoMergePublicNodes',
    url: () => `${GH}/chengaopan/AutoMergePublicNodes/main/list.meta.yml`,
  },
  {
    id: 'free18',
    name: 'free18 每日节点',
    kind: 'clash',
    cap: 120,
    region: 'intl',
    homepage: 'https://github.com/free18/v2ray',
    url: () => `${GH}/free18/v2ray/main/c.yaml`,
  },
  {
    id: 'mhditaheri',
    name: 'TG 采集池（MhdiTaheri）',
    kind: 'uri',
    cap: 160,
    region: 'intl',
    homepage: 'https://github.com/MhdiTaheri/V2rayCollector',
    url: () => `${GH}/MhdiTaheri/V2rayCollector/main/sub/mix`,
  },
  {
    id: 'kwinshadow',
    name: 'TG 采集池（Kwinshadow）',
    kind: 'uri',
    cap: 80,
    region: 'intl',
    homepage: 'https://github.com/Kwinshadow/TelegramV2rayCollector',
    url: () => `${GH}/Kwinshadow/TelegramV2rayCollector/main/sublinks/mix.txt`,
  },
  {
    id: 'v2rayfree-sub',
    name: 'v2rayfree 订阅',
    kind: 'uri',
    cap: 80,
    region: 'intl',
    homepage: 'https://github.com/free-nodes/v2rayfree',
    url: () => `${GH}/free-nodes/v2rayfree/main/sub`,
  },
  {
    id: 'jichangx',
    name: '机场查 · 每日免费节点',
    kind: 'uri',
    cap: 140,
    region: 'intl',
    homepage: 'https://github.com/jichangx/free-nodes',
    // jichangx/free-nodes 自己只做展示，每日订阅实际指向 free18/v2ray；
    // 这里用它 README 公布的通用订阅地址。
    url: () => 'https://ghfast.top/https://raw.githubusercontent.com/free18/v2ray/refs/heads/main/v.txt',
  },
  {
    id: 'haiwanai',
    name: 'haiwanai 每日节点',
    kind: 'uri',
    cap: 120,
    region: 'intl',
    homepage: 'https://github.com/haiwanai/free-nodes',
    url: () => 'https://ghfast.top/https://raw.githubusercontent.com/haiwanai/free-nodes/main/sub.txt',
  },
  {
    // Telegram channel @go4sharing publishes a permanent 公益 subscription that
    // its bot rebuilds daily (~900 candidates, keeps the working dozen).
    id: 'go4sharing',
    name: 'TG 公益订阅（go4sharing）',
    kind: 'clash',
    cap: 40,
    region: 'intl',
    homepage: 'https://t.me/go4sharing',
    url: () => `${GH}/go4sharing/sub/main/clash.yaml`,
  },
  {
    id: 'morpheus-best',
    name: '精编实测池（2000）',
    kind: 'uri',
    cap: 220,
    region: 'intl',
    homepage: 'https://github.com/morpheusadam/v2ray-config',
    // 该项目把每条订阅真正拨测过才收进 best；文件为纯 URI 列表。
    url: () => `${GH}/morpheusadam/v2ray-config/main/subs/bundles/best.txt`,
  },
  {
    id: 'lemonnova',
    name: 'Lemon 实测池（亚洲优先）',
    kind: 'clash',
    cap: 160,
    region: 'intl',
    homepage: 'https://github.com/lemonnova/free-clash-nodes',
    url: () => `${GH}/lemonnova/free-clash-nodes/main/clash.yaml`,
  },
  {
    id: 'leilao-verified',
    name: 'LeilaoMi 实测池',
    kind: 'clash',
    cap: 60,
    region: 'intl',
    homepage: 'https://github.com/LeilaoMi/AutoMergePublicNodes-Optimized',
    url: () => `${GH}/LeilaoMi/AutoMergePublicNodes-Optimized/main/output/verified.yaml`,
  },
  {
    id: 'v2f-daily',
    name: 'v2rayfree 每日导出（0-4 批）',
    kind: 'uri',
    cap: 240,
    region: 'intl',
    homepage: 'https://node.v2rayfree.org/',
    // The 0-batch holds the bulk of the list (~260 nodes); batches 1-4 add the
    // smaller protocol-specific sets. Missing batches parse to zero nodes.
    url: () => v2fDays().flatMap(d => [0, 1, 2, 3, 4].map(n => v2fPath(d, `${n}-${d}.txt`))),
  },
  {
    id: 'v2f-clash',
    name: 'v2rayfree 每日 Clash（0-3 批）',
    kind: 'clash',
    cap: 240,
    region: 'intl',
    homepage: 'https://node.v2rayfree.org/',
    // 4-yaml is an empty placeholder on most days, so only 0-3 are requested.
    url: () => v2fDays().flatMap(d => [0, 1, 2, 3].map(n => v2fPath(d, `${n}-${d}.yaml`))),
  },
  {
    id: 'v2f-singbox',
    name: 'v2rayfree 每日 Sing-Box',
    kind: 'singbox',
    cap: 120,
    region: 'intl',
    homepage: 'https://node.v2rayfree.org/',
    url: () => v2fDays().map(d => v2fPath(d, `${d}.json`)),
  },
];

module.exports = { SOURCES };