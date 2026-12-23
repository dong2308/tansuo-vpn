'use strict';

// A zero-width space makes the app window title unique for the native window
// locker, without changing how the title looks to the user.
if (new URLSearchParams(location.search).get('app') === '1') {
  document.title = '探索VPN\u200B';
  // Ask the long-lived server to pin the window to 430x880. Doing it server-side
  // keeps the helper alive even when a second instance opened the window and
  // exits right away.
  fetch('/api/window', { method: 'POST' }).catch(() => {});
}

const $ = (s) => document.querySelector(s);
let state = null;
let filter = 'all';
let search = '';
let shown = 200;
let toastTimer = null;
let lastNodeSig = '';

function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

async function api(path, opts = {}) {
  try {
    const r = await fetch(path, { headers: { 'content-type': 'application/json' }, ...opts });
    const text = await r.text();
    let data;
    try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
    if (!r.ok) {
      return { ok: false, error: data.error || (r.status === 401 ? '需要访问密钥' : 'HTTP ' + r.status) };
    }
    return data;
  } catch {
    return { ok: false, error: '本地服务没有响应' };
  }
}

function fmtBytes(n) {
  if (!n || n < 1) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return n.toFixed(n >= 10 || i === 0 ? 0 : 1) + ' ' + u[i];
}

function fmtTime(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  const p = (x) => String(x).padStart(2, '0');
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function delayClass(d) {
  if (d === null || d === undefined) return '';
  if (d < 0) return 'bad';
  if (d <= 100) return 'ultra';
  if (d < 300) return 'good';
  if (d < 600) return 'mid';
  return 'bad';
}
function delayText(d) {
  if (d === null || d === undefined) return '—';
  if (d < 0) return '超时';
  return d + 'ms';
}

const REGION = {
  hk: /香港|🇭🇰|(?:^|[^A-Za-z])HK(?:[^A-Za-z]|$)|Hong ?Kong|HKG/i,
  jp: /日本|🇯🇵|(?:^|[^A-Za-z])JP(?:[^A-Za-z]|$)|Japan|东京|東京|大阪|Tokyo|Osaka/i,
  sg: /新加坡|🇸🇬|(?:^|[^A-Za-z])SG(?:[^A-Za-z]|$)|Singapore|狮城|獅城/i,
  us: /美国|美國|🇺🇸|(?:^|[^A-Za-z])US(?:[^A-Za-z]|$)|United States|洛杉矶|洛杉磯|圣何塞|聖何塞|纽约|紐約|西雅图|西雅圖|芝加哥|达拉斯|硅谷|Los Angeles|San Jose|New York|Seattle/i,
};

function nodeFlag(name) {
  const m = name.match(/[\u{1F1E6}-\u{1F1FF}]{2}/u);
  return m ? m[0] : '🌐';
}

function nodeMatches(n) {
  if (search && !(n.name + ' ' + n.type + ' ' + n.server).toLowerCase().includes(search.toLowerCase())) return false;
  if (filter === 'all') return true;
  if (filter === 'stable') return n.stable === true;
  if (filter === 'ultra') return n.delay > 0 && n.delay <= 100;
  if (filter === 'fast') return n.delay > 0 && n.delay < 300;
  if (filter === 'cn') return n.region === 'cn';
  if (filter === 'intl') return n.region === 'intl';
  return REGION[filter] ? REGION[filter].test(n.name) : true;
}

function nodeSig() {
  if (!state) return '';
  return [filter, search, shown, state.selected, state.nodes.length,
    state.nodes.map(n => n.name + ':' + (n.delay === undefined || n.delay === null ? '' : n.delay) + ':' + (n.stability === undefined ? '' : n.stability)).join('|')].join('~');
}

function renderNodes() {
  if (!state) return;
  lastNodeSig = nodeSig();
  const list = state.nodes.filter(nodeMatches);
  const box = $('#nodeList');
  box.innerHTML = '';
  const frag = document.createDocumentFragment();
  for (const n of list.slice(0, shown)) {
    const el = document.createElement('div');
    el.className = 'node' + (state.selected === n.name ? ' selected' : '');
    el.dataset.name = n.name;
    el.innerHTML = `
      <div style="font-size:17px">${nodeFlag(n.name)}</div>
      <div class="node-info">
        <div class="node-name">${escapeHtml(n.name)}${n.fast ? ' <em class="fast-tag">极速</em>' : ''}${n.stable ? ' <em class="stable-tag">稳定</em>' : ''}</div>
        <div class="node-meta">${n.region === 'cn' ? '国内 · ' : ''}${n.type.toUpperCase()} · ${escapeHtml(n.server)}</div>
      </div>
      <div class="node-delay ${delayClass(n.delay)}">${delayText(n.delay)}</div>`;
    el.onclick = async () => {
      const r = await api('/api/select', { method: 'POST', body: JSON.stringify({ name: n.name }) });
      toast(r.ok ? '已选择：' + n.name : (r.error || '选择失败'));
      refresh();
    };
    frag.appendChild(el);
  }
  box.appendChild(frag);
  $('#listFoot').textContent = list.length
    ? `显示 ${Math.min(shown, list.length)} / ${list.length} 个节点`
    : '没有匹配的节点，试试更新订阅';
  if (list.length > shown) {
    const btn = document.createElement('button');
    btn.className = 'ghost-btn';
    btn.style.margin = '0 auto';
    btn.textContent = '加载更多';
    btn.onclick = () => { shown += 200; renderNodes(); };
    $('#listFoot').textContent = '';
    $('#listFoot').appendChild(btn);
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function render() {
  if (!state) return;
  const on = state.connected;
  $('#ring').classList.toggle('on', on);
  $('#heroState').textContent = on ? '已连接' : '未连接';
  $('#btnConnect').textContent = on ? '断开连接' : '连接';
  $('#btnConnect').classList.toggle('on', on);
  $('#brandSub').textContent = !state.coreReady
    ? (state.lastError ? '内核异常：' + String(state.lastError).slice(0, 36) : '内核启动中…')
    : (on ? '已连接 · 系统代理已开启' : '已就绪 · 未连接');
  $('#swProxy').checked = on;
  const pool = state.settings.pool || 'intl';
  document.querySelectorAll('.pool-btn').forEach(b => b.classList.toggle('active', b.dataset.pool === pool));

  const sel = state.nodes.find(n => n.name === state.selected);
  $('#heroNode').textContent = state.selected || (state.connected ? (pool === 'cn' ? '国内精选（自动）' : '海外精选（自动）') : '稳定优先（自动）');
  $('#curNode').textContent = state.selected || (pool === 'cn' ? '国内精选（自动）' : '海外精选（自动）');
  $('#heroDelay').textContent = sel && sel.delay > 0 ? `延迟 ${sel.delay}ms` : '';

  const best = state.best || { cn: 0, intl: 0 };
  const bestTotal = (best.cn || 0) + (best.intl || 0);
  $('#bestCount').textContent = bestTotal ? `${bestTotal} 个` : '—';
  $('#bestInfo').textContent = state.nextUpdate
    ? `每 ${state.settings.autoUpdateHours} 小时刷新 · 下次 ${fmtTime(state.nextUpdate)}`
    : `每 ${state.settings.autoUpdateHours} 小时自动刷新`;

  $('#statNodes').textContent = state.nodes.length;
  $('#statAlive').textContent = state.alive;
  $('#statFast').textContent = state.fastest ? state.fastest + 'ms' : '—';
  $('#statDomestic').textContent = state.domestic || 0;
  $('#statDomesticFast').textContent = state.bestDomestic ? state.bestDomestic + 'ms' : '—';
  $('#meNodes').textContent = state.nodes.length;
  $('#meUpdate').textContent = fmtTime(state.lastUpdate);
  $('#verText').textContent = state.version;

  if (document.activeElement !== $('#selInterval')) $('#selInterval').value = String(state.settings.autoUpdateHours);
  if (document.activeElement !== $('#inpTestUrl')) $('#inpTestUrl').value = state.settings.testUrl;
  $('#swAuto').checked = !!state.settings.autoConnect;
  $('#swLaunch').checked = !!state.settings.launchAtLogin;
  $('#portInfo').textContent = `${state.settings.mixedPort}（HTTP / SOCKS5）`;

  const stats = new Map((state.sourceStats || []).map(s => [s.id, s]));
  const box = $('#srcList');
  if (box.childElementCount !== state.sources.length) {
    box.innerHTML = '';
    for (const s of state.sources) {
      const row = document.createElement('div');
      row.className = 'src';
      row.innerHTML = `<div><div class="src-name">${escapeHtml(s.name)}${s.region === 'cn' ? ' <em class="region-tag">国内</em>' : ''}</div><div class="src-stat" data-stat="${s.id}">—</div></div>
        <label class="switch"><input type="checkbox" data-src="${s.id}" ${state.settings.sources[s.id] !== false ? 'checked' : ''}/><span></span></label>`;
      box.appendChild(row);
    }
    box.querySelectorAll('input[data-src]').forEach(inp => {
      inp.onchange = () => api('/api/settings', { method: 'POST', body: JSON.stringify({ sources: { [inp.dataset.src]: inp.checked } }) }).then(refresh);
    });
  }
  for (const s of state.sources) {
    const el = box.querySelector(`[data-stat="${s.id}"]`);
    if (!el) continue;
    const st = stats.get(s.id);
    el.textContent = st ? (st.error ? '失败：' + st.error.slice(0, 40) : `${st.count} 节点 · ${st.ms}ms`) : '等待更新';
  }

  $('#testInfo').textContent = state.testing ? '测速中…' : (state.lastTest ? `最近测速 ${fmtTime(state.lastTest)} · 可用 ${state.alive}` : '尚未测速');
  // Re-rendering the list every 2 s made scrolling and clicking jumpy; only
  // rebuild when the visible data actually changed.
  if (nodeSig() !== lastNodeSig) renderNodes();
  if (state.totals) {
    downTotal = state.totals.down || 0;
    upTotal = state.totals.up || 0;
    updateTotals();
  }
}

// ---------- traffic ----------
let downSpeed = 0, upSpeed = 0, downTotal = 0, upTotal = 0;
function updateTotals() {
  $('#downSpeed').textContent = fmtBytes(downSpeed) + '/s';
  $('#upSpeed').textContent = fmtBytes(upSpeed) + '/s';
  $('#downTotal').textContent = '累计 ' + fmtBytes(downTotal);
  $('#upTotal').textContent = '累计 ' + fmtBytes(upTotal);
}

async function trafficLoop() {
  while (true) {
    if (!state || !state.connected) {
      downSpeed = upSpeed = 0;
      updateTotals();
      await new Promise(r => setTimeout(r, 2000));
      continue;
    }
    try {
      const r = await fetch('/api/traffic');
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop();
        for (const line of lines) {
          const t = line.trim();
          if (!t) continue;
          try {
            const j = JSON.parse(t);
            downSpeed = j.down || 0;
            upSpeed = j.up || 0;
            updateTotals();
          } catch { /* ignore */ }
        }
      }
    } catch { /* core not ready */ }
    downSpeed = upSpeed = 0;
    updateTotals();
    await new Promise(r => setTimeout(r, 2500));
  }
}

// ---------- actions ----------
async function refresh() {
  const r = await api('/api/state');
  if (r && Array.isArray(r.nodes)) {
    state = r;
    render();
  } else {
    $('#brandSub').textContent = (r && r.error) || '无法连接到本地服务';
  }
}

$('#btnConnect').onclick = async () => {
  if (!state) return;
  const r = await api('/api/connect', { method: 'POST', body: JSON.stringify({ on: !state.connected }) });
  if (!r.ok) toast(r.error || '操作失败');
  refresh();
};
$('#swProxy').onchange = async (e) => {
  const r = await api('/api/connect', { method: 'POST', body: JSON.stringify({ on: e.target.checked }) });
  if (!r.ok) toast(r.error || '操作失败');
  refresh();
};
$('#btnAuto').onclick = async () => {
  const r = await api('/api/select', { method: 'POST', body: JSON.stringify({ name: '' }) });
  toast(r.ok ? '已切换到稳定优先' : (r.error || '操作失败'));
  refresh();
};
$('#btnUpdate').onclick = async () => {
  const btn = $('#btnUpdate');
  if (btn.disabled) return;
  btn.disabled = true;
  toast('正在从 GitHub 抓取最新订阅…');
  try {
    const r = await api('/api/update', { method: 'POST' });
    toast(r.ok ? `更新完成，共 ${r.count} 个节点` : (r.error || '更新失败'));
  } finally {
    btn.disabled = false;
    refresh();
  }
};
$('#btnTest').onclick = async () => {
  if (!state || !state.coreReady) { toast('内核还没准备好'); return; }
  const r = await api('/api/test', { method: 'POST' });
  toast(r.ok ? '开始测速，请稍候…' : (r.error || '测速启动失败'));
  refresh();
};
$('#btnRefresh').onclick = () => { refresh(); toast('已刷新'); };
document.querySelectorAll('.pool-btn').forEach(b => {
  b.onclick = async () => {
    const s = await api('/api/settings', { method: 'POST', body: JSON.stringify({ pool: b.dataset.pool }) });
    if (!s.ok) { toast(s.error || '切换失败'); refresh(); return; }
    if (state && state.connected) {
      const c = await api('/api/connect', { method: 'POST', body: JSON.stringify({ on: true }) });
      if (!c.ok) { toast(c.error || '切换失败'); refresh(); return; }
    }
    toast(b.dataset.pool === 'cn' ? '已切换到国内节点' : '已切换到海外节点');
    refresh();
  };
});

async function saveSetting(patch) {
  const r = await api('/api/settings', { method: 'POST', body: JSON.stringify(patch) });
  if (!r.ok) toast(r.error || '保存失败');
  refresh();
}

$('#selInterval').onchange = () => saveSetting({ autoUpdateHours: Number($('#selInterval').value) });
$('#inpTestUrl').onchange = () => saveSetting({ testUrl: $('#inpTestUrl').value.trim() });
$('#swAuto').onchange = () => saveSetting({ autoConnect: $('#swAuto').checked });
$('#swLaunch').onchange = () => saveSetting({ launchAtLogin: $('#swLaunch').checked });

$('#btnLog').onclick = async () => {
  const box = $('#logBox');
  box.hidden = !box.hidden;
  if (!box.hidden) {
    const r = await api('/api/logs?lines=120');
    box.textContent = r.text || '（空）';
    box.scrollTop = box.scrollHeight;
  }
};
$('#btnQuit').onclick = async () => {
  await api('/api/quit', { method: 'POST' }).catch(() => {});
  window.close();
};

// tabs
document.querySelectorAll('.tab').forEach(t => {
  t.onclick = () => {
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === t));
    document.querySelectorAll('.page').forEach(p => p.classList.toggle('active', p.id === 'page-' + t.dataset.page));
    shown = 200;
  };
});
document.querySelectorAll('.chip').forEach(c => {
  c.onclick = () => {
    filter = c.dataset.filter;
    document.querySelectorAll('.chip').forEach(x => x.classList.toggle('active', x === c));
    renderNodes();
  };
});
$('#search').oninput = (e) => { search = e.target.value.trim(); shown = 200; renderNodes(); };

refresh();
setInterval(() => { if (!document.hidden) refresh(); }, 2000);
trafficLoop();
