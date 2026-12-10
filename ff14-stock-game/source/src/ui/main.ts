import './style.css';
import {
  newGame, step, canLearn, trade, quote, maxBuy, assets, learn, finalReport, fmt, stockOf, nextCheck,
  marketIndex, marketIndexRef, State, Stock, placeOrder, cancelOrder, modifyOrder, addAlert, removeAlert, bookView, walkBook, maxMarketBuy, tickSize, limitRange, bestAsk, bestBid, sellable, maxBuyAt, openOrders, lockedQty, SECTORS, SECTOR_NAME, SKILLS, TICKS, DAYS, LIMIT, START_CASH, DIFFS, checksOf, tycoonOf, diffOf, Diff, taxRate, sellTaxRate, sellTaxOf, setCity, cityName, CITIES,
} from '../engine/engine';

const SAVE_KEY = 'aex-game-v01';
// 多視窗：主視窗跑遊戲時間並存檔；下單視窗（?pane=1~3）只負責顯示與送出指令，用 BroadcastChannel 同步
const PANE = +(new URLSearchParams(location.search).get('pane') || 0);
const REMOTE = PANE > 0;
const MAX_PANES = 3;
let bc: BroadcastChannel | null = null;
try { bc = new BroadcastChannel('aex-game-sync-v1'); } catch { bc = null; }
let mainAlive = 0;            // 下單視窗：最後一次收到主視窗訊息的時間
let remoteSpeed = 0;
const ZOOMS = [14, 16, 18, 20, 22, 24, 26];
let zoom = (() => { try { return +(localStorage.getItem('aex-game-zoom') || (innerHeight < 820 ? 16 : innerWidth >= 1800 && innerHeight >= 1000 ? 22 : innerWidth >= 1500 ? 20 : 18)); } catch { return 18; } })();
function applyZoom() { document.documentElement.style.setProperty('--ui', zoom + 'px'); try { localStorage.setItem('aex-game-zoom', String(zoom)); } catch { /* */ } }
applyZoom();
const rem = (k: number) => Math.round(zoom * k);
const $ = (id: string) => document.getElementById(id)!;
const esc = (t: string) => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/* ---------- 名詞小卡 ---------- */
const GLOSSARY: Record<string, [string, string]> = {
  ref: ['參考價', '昨天的收盤價。今天的漲跌、漲跌停都是跟它比。'],
  limit: ['漲跌停', '一天最多只能漲或跌 10%（以參考價計算）。碰到上限叫「漲停」，碰到下限叫「跌停」。大事件常常會連續好幾天漲停或跌停。'],
  kline: ['K 線', '一根代表一天。紅色＝收盤比開盤高（漲），綠色＝收盤比開盤低（跌）。上下的細線是當天最高價和最低價。'],
  volume: ['成交量', '這段時間總共賣出幾個。量大代表很多人在買賣，你大量進出也比較不會推動價格。'],
  slip: ['滑價', '一次買太多，會把市場板上便宜的貨買光，只好越買越貴。冷門商品（成交量小）滑價特別嚴重。'],
  tax: ['市場稅', '買方固定多付 5%。賣方也會被扣 0～5%，看雇員登記在哪個城市：三大主城永遠 5%，其他城市每天可能減到 3% 或 0%。一買一賣至少虧 5%，所以買了馬上賣一定虧。'],
  city: ['雇員城市', '你的雇員登記在哪個城市，決定賣出時被扣多少稅。每天開盤會公布哪些城市減稅，記得把雇員搬過去（隨時可以換）。'],
  limitp: ['限價單', '指定價格掛單：買單是「最多願意花多少」，賣單是「最少要賣多少」。價格到了才會成交，沒到就一直掛著；收盤還沒成交會自動取消（當日有效 ROD）。'],
  mkt: ['市價單', '不指定價格，直接吃市場上現有的掛單，馬上成交。量大時會一路往上（或往下）吃，滑價比較嚴重。'],
  hold: ['圈存', '掛買單時，系統會先凍結「價格 × 數量 + 5% 稅」的現金，避免你重複花掉。成交後多的會退回，取消或到期也會全部退回。'],
  match: ['撮合', '買方出價 ≥ 賣方要價時就成交。你掛的買價比市場上最便宜的賣價低，就要等價格跌下來才會成交；掛得比較高，會馬上成交。'],
  rod: ['ROD 當日有效', '委託只在今天有效，收盤還沒成交的部分會自動取消。'],
  ioc: ['IOC 立即成交否則取消', '送出後馬上跟現有掛單成交，能成交多少算多少，剩下的立刻取消，不會掛在市場上。'],
  fok: ['FOK 全部成交否則取消', '送出時必須能一次全部成交，只要有一個成交不了，整張委託就取消。'],
  alert: ['到價提醒', '價格漲到或跌到你設定的價位時，遊戲會自動暫停並通知你。'],
  arch: ['股性', '每檔商品有自己的「個性」：熱門權值股成交量大、穩定定存股波動小、殺價戰股常被削價、高波動投機股忽漲忽跌、難賣好賺股成交量小但單價高。'],
};
const term = (k: string, label?: string) => `<span class="term" data-term="${k}">${label || GLOSSARY[k][0]}</span>`;
const TOUCH = matchMedia('(hover: none)').matches;
document.addEventListener('click', e => {
  const t = (e.target as HTMLElement).closest('[data-term]') as HTMLElement | null;
  if (!TOUCH) return;
  if (t) { showTip(t); if (!t.closest('button, [data-bp]')) { e.preventDefault(); e.stopImmediatePropagation(); } setTimeout(() => ($('tip').style.display = 'none'), 4000); } else $('tip').style.display = 'none';
}, true);
document.addEventListener('mouseover', e => { if (!TOUCH) showTip((e.target as HTMLElement).closest('[data-term]') as HTMLElement | null); });
function showTip(t: HTMLElement | null) {
  const tip = $('tip');
  if (!t) { tip.style.display = 'none'; return; }
  const g = GLOSSARY[t.dataset.term!]; if (!g) return;
  tip.innerHTML = `<b>${g[0]}</b><br>${g[1]}`; tip.style.display = 'block';
  const r = t.getBoundingClientRect();
  tip.style.left = Math.min(innerWidth - 300, r.left) + 'px';
  tip.style.top = (r.bottom + 6 + 120 > innerHeight ? r.top - tip.offsetHeight - 6 : r.bottom + 6) + 'px';
}

const ARCH_NAME: Record<string, string> = { blue: '熱門權值股', stable: '穩定定存股', undercut: '殺價戰股', volatile: '高波動投機股', illiquid: '難賣好賺股', crash: '崩盤股', normal: '一般股' };
const iconUrl = (icon: number) => `https://xivapi.com/i/${String(Math.floor(icon / 1000) * 1000).padStart(6, '0')}/${String(icon).padStart(6, '0')}.png`;
const img = (x: Stock, cls = '') => `<img class="${cls}" src="${iconUrl(x.icon)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">`;
const chg = (p: number, ref: number) => (p / ref - 1) * 100;
const cls = (v: number) => (v > 0.0001 ? 'up' : v < -0.0001 ? 'down' : '');
const sign = (v: number, d = 2) => (v > 0 ? '+' : '') + v.toFixed(d) + '%';
const hhmm = (t: number) => String(t).padStart(2, '0') + ':00';

/* ---------- 狀態 ---------- */
let S: State | null = null;
let sel = 0;
let sector = 'all';
let chartMode: 'intra' | 'day' = 'intra';
let side: 'buy' | 'sell' = 'buy';
let speed = 0, lastSpeed = 1;
let acc = 0, lastT = 0;
const queue: string[] = [];
const lsGet = (k: string, d = '') => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* */ } };
let watch = new Set<number>((lsGet('aex-watch', '[]') && JSON.parse(lsGet('aex-watch', '[]'))) as number[]);
function toggleWatch(id: number) { watch.has(id) ? watch.delete(id) : watch.add(id); lsSet('aex-watch', JSON.stringify([...watch])); listSig = ''; render(); }
let confirmOn = lsGet('aex-confirm', '1') !== '0';
let tif: 'ROD' | 'IOC' | 'FOK' = 'ROD';

function save() { if (REMOTE) return; if (S) try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch { /* 存不了就算了 */ } }
function load(): State | null { try { const t = localStorage.getItem(SAVE_KEY); if (!t) return null; const s = JSON.parse(t); return s.version === 1 ? s : null; } catch { return null; } }
function toast(t: string) { const el = $('toast'); el.textContent = t; el.style.display = 'block'; clearTimeout((toast as any).h); (toast as any).h = setTimeout(() => (el.style.display = 'none'), 1600); }

/* ---------- 時間控制 ---------- */
function setSpeed(v: number) {
  if (REMOTE) { send({ k: 'speed', v }); return; }
  speed = v; if (v > 0) lastSpeed = v;
  broadcast(); if (tutStep >= 0) checkTut();
  document.querySelectorAll('#speed button').forEach(b => b.classList.toggle('on', (b as HTMLElement).dataset.s === String(v)));
}
const MS_PER_TICK = 1250; // 1× 約 30 秒一天
let lastBeat = 0;
function loop(t: number) {
  const dt = Math.min(500, t - (lastT || t)); lastT = t;
  if (S && !S.over && speed > 0 && $('modal').hidden) {
    acc += dt * speed;
    let n = 0;
    let stepped = false;
    while (acc >= MS_PER_TICK && n++ < 8) {
      stepped = true;
      acc -= MS_PER_TICK;
      const dayBefore = S.day;
      const pause = step(S);
      if (S.day !== dayBefore) save();
      if (S.notes?.length) { drainNotes(); save(); }
      if (pause) { acc = 0; handlePending(); break; }
    }
    if (stepped) { render(); broadcast(); }
  }
  if (!REMOTE && t - lastBeat > 1000) { lastBeat = t; broadcast(); }
  if (REMOTE && S) { const dead = Date.now() - mainAlive > 3000; document.body.classList.toggle('mainGone', dead); }
  requestAnimationFrame(loop);
}
function nextDay() {
  if (!S || S.over) return;
  const d = S.day;
  while (S.day === d && !S.over) { if (step(S) && S.pending.length && S.day === d) break; }
  acc = 0; save(); drainNotes(); handlePending(); render(); broadcast();
}
function handlePending() {
  if (!S) return;
  queue.push(...S.pending); S.pending = [];
  if (queue.length) { setSpeed(0); showNext(); }
}

/* ---------- 畫面 ---------- */
function render() {
  if (!S) return;
  if (REMOTE) { const sl = document.getElementById('paneStock') as HTMLSelectElement | null; if (sl && document.activeElement !== sl && sl.value !== String(sel)) sl.value = String(sel); }
  const s = S;
  $('dayLbl').textContent = `第 ${Math.min(DAYS, s.day + 1)} 天`;
  $('timeLbl').textContent = s.over ? '收盤' : hhmm(s.tick);
  const mi = marketIndex(s), mr = marketIndexRef(s);
  $('idx').textContent = fmt(mi, 2); $('idx').className = 'num ' + cls(mi - mr);
  $('idxChg').textContent = sign(chg(mi, mr)); $('idxChg').className = cls(mi - mr);
  const a = assets(s);
  $('assets').textContent = fmt(a); $('assets').className = 'num ' + cls(a - START_CASH);
  $('cash').textContent = fmt(s.cash);
  const nc = nextCheck(s);
  if (nc) {
    const left = nc.day - s.day;
    $('goalTxt').innerHTML = `<span class="dtag">${diffOf(s).name}</span> 第 ${nc.day} 天收盤要有 <b>${fmt(nc.target)}</b>（還剩 ${left} 天）`;
    const pct = Math.min(100, a / nc.target * 100);
    $('goalBar').style.width = pct + '%'; $('goalBar').classList.toggle('bad', a < nc.target);
  } else { $('goalTxt').textContent = '已完成所有結算'; $('goalBar').style.width = '100%'; }
  $('sp').textContent = s.skillPoints > 0 ? `（${s.skillPoints} 點可用）` : '';
  renderTabs(); renderList(); renderHead(); drawSpark(); checkTut(); refreshAlertModal(); renderChart(); renderTrade(); renderHoldings(); renderOrders(); renderNews(); renderTape();
}

function sectorChg(s: State, key: string) { let n = 0, d = 0; for (const x of s.stocks) if (x.sector === key) { const w = x.anchor * x.vel; n += w * (x.p / x.ref - 1); d += w; } return d ? n / d * 100 : 0; }
let tabSig = '';
function drawSpark() {
  const cv = document.getElementById('idxSpark') as HTMLCanvasElement | null; if (!cv || !S) return;
  const { g, w, h } = setupCanvas(cv); const v = S.idxIntra && S.idxIntra.length > 1 ? S.idxIntra : [marketIndexRef(S), marketIndex(S)];
  const ref = marketIndexRef(S); const mn = Math.min(ref, ...v), mx = Math.max(ref, ...v); const rg = mx - mn || 1;
  const X = (i: number) => i / TICKS * w, Y = (p: number) => 2 + (1 - (p - mn) / rg) * (h - 4);
  g.strokeStyle = '#3a4656'; g.setLineDash([2, 2]); g.beginPath(); g.moveTo(0, Y(ref)); g.lineTo(w, Y(ref)); g.stroke(); g.setLineDash([]);
  g.strokeStyle = v[v.length - 1] >= ref ? css('--up') : css('--down'); g.lineWidth = 1.5; g.beginPath(); v.forEach((p, i) => (i ? g.lineTo(X(i), Y(p)) : g.moveTo(X(i), Y(p)))); g.stroke();
}
function renderTabs() {
  const s = S; const lab = (k: string, n: string) => s ? `${n} <i class="${cls(sectorChg(s, k))}">${sign(sectorChg(s, k), 1)}</i>` : n;
  const html = [`<button data-sec="all">全部</button>`, `<button data-sec="watch">★ 自選</button>`, `<button data-sec="own">持股</button>`, ...SECTORS.map(x => `<button data-sec="${x.key}">${lab(x.key, x.name)}</button>`)].join('');
  if (html === tabSig) { $('secTabs').querySelectorAll('button').forEach(b => b.classList.toggle('on', (b as HTMLElement).dataset.sec === sector)); return; }
  tabSig = html; $('secTabs').innerHTML = html;
  $('secTabs').querySelectorAll('button').forEach(b => b.classList.toggle('on', (b as HTMLElement).dataset.sec === sector));
}
let listSig = '';
function renderList() {
  const s = S!;
  let arr = s.stocks;
  if (sector === 'own') arr = arr.filter(x => s.holdings[x.id]);
  else if (sector === 'watch') arr = arr.filter(x => watch.has(x.id));
  else if (sector !== 'all') arr = arr.filter(x => x.sector === sector);
  const sig = sector + '|' + arr.map(x => x.id).join(',');
  if (sig !== listSig) {
    listSig = sig;
    $('list').innerHTML = arr.length ? arr.map(x => `<div class="row" data-id="${x.id}">${img(x)}<div style="min-width:0"><div class="nm">${esc(x.name)}</div><div class="sub">${SECTOR_NAME[x.sector]}<span class="own"></span></div></div><div class="px num"><b></b><span></span></div></div>`).join('') : `<div class="empty" style="padding:12px">${sector === 'watch' ? '還沒有自選股：在個股標題旁按 ☆ 加入' : '還沒有持股'}</div>`;
  }
  $('list').querySelectorAll<HTMLElement>('.row').forEach(r => {
    const x = stockOf(s, +r.dataset.id!); const c = chg(x.p, x.ref);
    r.classList.toggle('sel', x.id === sel);
    const b = r.querySelector('.px b')!, sp = r.querySelector('.px span')!;
    b.textContent = fmt(x.p); b.className = cls(c);
    const lim = x.p >= x.ref * (1 + LIMIT) * 0.9999 ? ' 漲停' : x.p <= x.ref * (1 - LIMIT) * 1.0001 ? ' 跌停' : '';
    sp.textContent = sign(c) + lim; sp.className = cls(c);
    r.querySelector('.own')!.textContent = (watch.has(x.id) ? ' ★' : '') + (s.holdings[x.id] ? ` · 持有 ${fmt(s.holdings[x.id].qty)}` : '');
  });
}

function renderHead() {
  const s = S!, x = stockOf(s, sel), c = chg(x.p, x.ref);
  const lim = x.p >= x.ref * (1 + LIMIT) * 0.9999 ? '<span class="tag up">漲停</span>' : x.p <= x.ref * (1 - LIMIT) * 1.0001 ? '<span class="tag down">跌停</span>' : '';
  const nAl = (s.alerts || []).filter(a => a.sid === x.id && !a.done).length;
  $('stockHead').innerHTML = `${img(x)}<div><h2><button class="star ${watch.has(x.id) ? 'on' : ''}" data-star title="加入／移除自選">${watch.has(x.id) ? '★' : '☆'}</button>${esc(x.name)}<span class="tag">${SECTOR_NAME[x.sector]}</span><span class="tag">${term('arch', ARCH_NAME[x.arch])}</span></h2>
    <div class="mut" style="font-size:12px">平均每天成交 ${fmt(x.vel)} 個 · 遊戲內約 ${fmt(x.anchor)} 金幣 <button class="mini" data-alert>🔔 ${term('alert', '到價提醒')}${nAl ? `（${nAl}）` : ''}</button></div></div>
    <div><div class="bigpx num ${cls(c)}">${fmt(x.p)}</div><div class="${cls(c)}">${sign(c)} ${lim}</div></div>
    <div class="ohlc num"><span>開盤</span><b>${fmt(x.today.o)}</b><span>${term('ref')}</span><b>${fmt(x.ref)}</b>
      <span>最高</span><b class="up">${fmt(x.today.h)}</b><span>${term('limit', '漲停價')}</span><b class="up">${fmt(x.ref * (1 + LIMIT))}</b>
      <span>最低</span><b class="down">${fmt(x.today.l)}</b><span>${term('limit', '跌停價')}</span><b class="down">${fmt(x.ref * (1 - LIMIT))}</b>
      <span>${term('volume', '今日量')}</span><b>${fmt(x.today.v)}</b><span>持有</span><b>${fmt(s.holdings[x.id]?.qty || 0)}</b></div>`;
}

/* ---------- 圖表 ---------- */
function setupCanvas(cv: HTMLCanvasElement) {
  const dpr = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== w * dpr || cv.height !== h * dpr) { cv.width = w * dpr; cv.height = h * dpr; }
  const g = cv.getContext('2d')!; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  return { g, w, h };
}
const css = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
function renderChart() {
  const x = stockOf(S!, sel);
  const cv = $('chart') as HTMLCanvasElement; const { g, w, h } = setupCanvas(cv);
  const UP = css('--up'), DN = css('--down'), MUT = '#5d6b7c', GRID = '#222c38';
  const L = 10, R = rem(5.4), T = rem(1), B = rem(1.6);
  g.font = `${rem(0.8)}px system-ui`; g.textBaseline = 'middle';
  if (chartMode === 'intra') {
    $('chartHint').innerHTML = `一格＝1 小時，虛線是${term('ref')}，上下紅綠線是${term('limit')}；<b class="up">B</b>／<b class="down">S</b> 是你的成交，橘色、青色虛線是你的掛單`;
    const lo = x.ref * (1 - LIMIT), hi = x.ref * (1 + LIMIT);
    const pts = x.intraday;
    const mn = Math.min(lo, ...pts), mx = Math.max(hi, ...pts);
    const Y = (p: number) => T + (1 - (p - mn) / (mx - mn)) * (h - T - B);
    const X = (i: number) => L + i / TICKS * (w - L - R);
    g.strokeStyle = GRID; g.lineWidth = 1;
    for (let i = 0; i <= TICKS; i += 6) { g.beginPath(); g.moveTo(X(i), T); g.lineTo(X(i), h - B); g.stroke(); g.fillStyle = MUT; g.textAlign = 'center'; g.fillText(hhmm(i % 24), X(i), h - 10); }
    const hl = (p: number, c: string, dash: number[], lbl: string) => { g.strokeStyle = c; g.setLineDash(dash); g.beginPath(); g.moveTo(L, Y(p)); g.lineTo(w - R, Y(p)); g.stroke(); g.setLineDash([]); g.fillStyle = c; g.textAlign = 'left'; g.fillText(lbl + ' ' + fmt(p), w - R + 4, Y(p)); };
    hl(hi, UP, [2, 3], '漲停'); hl(lo, DN, [2, 3], '跌停'); hl(x.ref, '#8b98a8', [5, 4], '參考');
    const last = pts[pts.length - 1], col = last >= x.ref ? UP : DN;
    const grad = g.createLinearGradient(0, T, 0, h - B); grad.addColorStop(0, col + '55'); grad.addColorStop(1, col + '00');
    g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(X(i), Y(p)) : g.moveTo(X(i), Y(p))));
    g.lineTo(X(pts.length - 1), h - B); g.lineTo(X(0), h - B); g.closePath(); g.fillStyle = grad; g.fill();
    g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(X(i), Y(p)) : g.moveTo(X(i), Y(p)))); g.strokeStyle = col; g.lineWidth = 2; g.stroke();
    g.fillStyle = col; g.beginPath(); g.arc(X(pts.length - 1), Y(last), 3.5, 0, 7); g.fill();
    // 我的掛單（虛線）與今天的成交點
    for (const o of openOrders(S!).filter(o => o.sid === x.id && o.price >= mn && o.price <= mx)) {
      const c = o.side === 'buy' ? '#ff9f43' : '#4fd1a5'; g.strokeStyle = c; g.setLineDash([6, 4]); g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(L, Y(o.price)); g.lineTo(w - R, Y(o.price)); g.stroke(); g.setLineDash([]);
      g.fillStyle = c; g.textAlign = 'left'; g.fillText(`掛${o.side === 'buy' ? '買' : '賣'} ${fmt(o.price)} ×${fmt(o.qty - o.filled)}`, L + 4, Y(o.price) - rem(0.6));
    }
    for (const al of (S!.alerts || []).filter(a => a.sid === x.id && !a.done && a.price >= mn && a.price <= mx)) {
      g.strokeStyle = '#b48cff'; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(L, Y(al.price)); g.lineTo(w - R, Y(al.price)); g.stroke(); g.setLineDash([]);
      g.fillStyle = '#b48cff'; g.textAlign = 'right'; g.fillText(`🔔 ${al.dir === 'up' ? '≥' : '≤'} ${fmt(al.price)}`, w - R - 4, Y(al.price) - rem(0.6));
    }
    for (const tr of S!.trades.filter(tr => tr.day === S!.day && tr.id === x.id && tr.ix != null)) {
      const px = X(Math.min(tr.ix!, TICKS)), py = Y(Math.min(mx, Math.max(mn, tr.price)));
      const c = tr.side === 'buy' ? UP : DN; const r = rem(0.6);
      g.fillStyle = c; g.strokeStyle = '#0d1117'; g.lineWidth = 2;
      g.beginPath(); g.arc(px, py, r, 0, 7); g.fill(); g.stroke();
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = `bold ${rem(0.65)}px system-ui`; g.fillText(tr.side === 'buy' ? 'B' : 'S', px, py + 0.5); g.font = `${rem(0.8)}px system-ui`;
    }
    if (x.today.troll) { g.fillStyle = '#ff9f43'; g.textAlign = 'center'; g.fillText(`▲ 亂掛價成交 ${fmt(x.today.troll)}（10 倍，不是真的漲）`, (L + w - R) / 2, T + 6); }
  } else {
    $('chartHint').innerHTML = `每根是一天的${term('kline')}，下方柱子是${term('volume')}`;
    const cs = [...x.hist.slice(-40), x.today];
    const volH = rem(4.2);
    const mn = Math.min(...cs.map(c => c.l)), mx = Math.max(...cs.map(c => c.h));
    const pad = (mx - mn) * 0.06 || mx * 0.05;
    const Y = (p: number) => T + (1 - (p - (mn - pad)) / (mx - mn + 2 * pad)) * (h - T - B - volH - 8);
    const cw = (w - L - R) / cs.length;
    const X = (i: number) => L + (i + 0.5) * cw;
    const vmax = Math.max(1, ...cs.map(c => c.v));
    g.strokeStyle = GRID;
    for (let k = 0; k <= 4; k++) { const p = mn - pad + (mx - mn + 2 * pad) * k / 4; g.beginPath(); g.moveTo(L, Y(p)); g.lineTo(w - R, Y(p)); g.stroke(); g.fillStyle = MUT; g.textAlign = 'left'; g.fillText(fmt(p), w - R + 4, Y(p)); }
    // 均線（5 日）
    g.strokeStyle = '#e8b85c'; g.lineWidth = 1.2; g.beginPath();
    cs.forEach((c, i) => { if (i < 4) return; const m = cs.slice(i - 4, i + 1).reduce((a, b) => a + b.c, 0) / 5; i === 4 ? g.moveTo(X(i), Y(m)) : g.lineTo(X(i), Y(m)); }); g.stroke();
    cs.forEach((c, i) => {
      const col = c.c >= c.o ? UP : DN; g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 1;
      g.beginPath(); g.moveTo(X(i), Y(c.h)); g.lineTo(X(i), Y(c.l)); g.stroke();
      const bw = Math.max(2, cw * 0.65), y1 = Y(Math.max(c.o, c.c)), y2 = Y(Math.min(c.o, c.c));
      g.fillRect(X(i) - bw / 2, y1, bw, Math.max(1, y2 - y1));
      const vh = c.v / vmax * volH; g.globalAlpha = 0.6; g.fillRect(X(i) - bw / 2, h - B - vh, bw, vh); g.globalAlpha = 1;
      if (c.troll) { g.fillStyle = '#ff9f43'; g.textAlign = 'center'; g.fillText('▲', X(i), T + 4); }
      const day = S!.day - (cs.length - 1 - i);
      const tds = S!.trades.filter(tr => tr.day === day && tr.id === x.id);
      if (tds.some(tr => tr.side === 'buy')) { g.fillStyle = UP; g.textAlign = 'center'; g.fillText('▲', X(i), Y(c.l) + rem(0.9)); }
      if (tds.some(tr => tr.side === 'sell')) { g.fillStyle = DN; g.textAlign = 'center'; g.fillText('▼', X(i), Y(c.h) - rem(0.9)); }
    });
    const d0 = S!.day - cs.length + 1;
    g.fillStyle = MUT; g.textAlign = 'center';
    for (let i = cs.length - 1; i >= 0; i -= 7) g.fillText(d0 + i >= 0 ? `第${d0 + i + 1}天` : `開局前`, X(i), h - 8);
    g.fillStyle = '#e8b85c'; g.textAlign = 'left'; g.fillText('— 5 日均線', L + 4, T + 4);
    g.fillStyle = UP; g.fillText('▲ 我買進', L + rem(6), T + 4); g.fillStyle = DN; g.fillText('▼ 我賣出', L + rem(11), T + 4);
  }
}

/* ---------- 下單（仿券商下單匣：五檔＋限價／市價委託＋分時明細） ---------- */
let qtyVal = '';
let ordType: 'limit' | 'market' = 'limit';
let priceVal = 0, priceTouched = false, priceFor = -1;
let modId: number | null = null;   // 改單中的委託
function hrand(a: number, b: number, c: number) { let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function book(x: Stock) {
  const s = S!; const v = bookView(s, x.id, 5);
  const mine = (p: number, sd: string) => openOrders(s).filter(o => o.sid === x.id && o.side === sd && o.price === p).reduce((n, o) => n + o.qty - o.filled, 0);
  return { ask: v.ask.map(([p, q]) => { const m = mine(p, 'sell'); return [p, q + m, m] as [number, number, number]; }), bid: v.bid.map(([p, q]) => { const m = mine(p, 'buy'); return [p, q + m, m] as [number, number, number]; }) };
}
function setSide(v: 'buy' | 'sell') { if (side === v) return; side = v; modId = null; setQty(0); priceTouched = false; renderTrade(); }
function startModify(o: any) {
  sel = o.sid; side = o.side; ordType = 'limit'; priceFor = sel; modId = o.id;
  if (REMOTE) (document.getElementById('paneStock') as HTMLSelectElement).value = String(sel);
  render(); setPrice(o.price); setQty(o.qty - o.filled); render();
  ($('px') as HTMLInputElement).focus();
}
function stepQty(m: number) { return m >= 5000 ? 100 : m >= 500 ? 10 : 1; }
function defaultPrice(x: Stock) { return side === 'buy' ? bestAsk(x, S!) : bestBid(x, S!); }
function maxQty() { const s = S!, x = stockOf(s, sel); return side === 'buy' ? (ordType === 'market' ? maxMarketBuy(s, sel) : maxBuyAt(s, priceVal || defaultPrice(x))) : sellable(s, sel); }
function setQty(v: number) { qtyVal = v > 0 ? String(v) : ''; ($('qty') as HTMLInputElement).value = qtyVal; }
function setPrice(v: number) { const x = stockOf(S!, sel); const { lo, hi, step } = limitRange(x); priceVal = Math.min(hi, Math.max(lo, Math.round(v / step) * step)); priceTouched = true; ($('px') as HTMLInputElement).value = String(priceVal); }
function renderTrade() {
  const s = S!, x = stockOf(s, sel);
  const box = $('tradeBox');
  if (!box.dataset.ready) {
    box.dataset.ready = '1';
    box.innerHTML = `<div class="book"><div class="bt">五檔報價 <small class="mut">點價格可以帶入</small></div><div id="bk"></div></div>
      <div class="form">
        <div class="ftabs"><button class="buy" data-side="buy">買進</button><button class="sell" data-side="sell">賣出</button></div>
        <div class="frow"><label>委託</label><div class="seg"><span class="on">現股</span><span class="off" title="v0.6 開放">融資</span><span class="off" title="v0.6 開放">融券</span></div><span class="mut sm">${term('rod', '當日有效 ROD')}</span></div>
        <div class="frow"><label>雇員</label><select id="city"></select><span class="mut sm" id="cityTax"></span></div>
        <div class="frow"><label>種類</label><div class="seg"><button data-ot="limit">${term('limitp', '限價')}</button><button data-ot="market">${term('mkt', '市價')}</button></div></div>
        <div class="frow" id="tifRow"><label>條件</label><div class="seg"><button data-tif="ROD">${term('rod', 'ROD')}</button><button data-tif="IOC">${term('ioc', 'IOC')}</button><button data-tif="FOK">${term('fok', 'FOK')}</button></div><span class="mut sm" id="tifHint"></span></div>
        <div class="frow" id="pxRow"><label>價格</label><div class="stepper"><button data-pstep="-1">−</button><input id="px" type="number" inputmode="numeric"><button data-pstep="1">＋</button></div>
          <div class="quick sm"><button data-pq="lo">跌停</button><button data-pq="ref">平盤</button><button data-pq="now">現價</button><button data-pq="hi">漲停</button></div></div>
        <div class="frow"><label>數量</label><div class="stepper"><button data-step="-1">−</button><input id="qty" type="number" min="1" step="1" inputmode="numeric" placeholder="0"><button data-step="1">＋</button></div>
          <div class="quick sm"><button data-q="0.25">1/4</button><button data-q="0.5">1/2</button><button data-q="1">全部</button></div><span id="qtyMax" class="mut sm"></span></div>
        <div class="preview" id="pv"></div>
        <div id="modBar" class="modbar" hidden></div>
        <button class="go" id="go"></button><div id="tradeWarn" class="warn"></div>
        <div class="keys mut">快捷鍵：<kbd>B</kbd> 買 <kbd>S</kbd> 賣 <kbd>M</kbd> 限價／市價 <kbd>↑</kbd><kbd>↓</kbd> 價格 <kbd>Shift</kbd>+<kbd>↑</kbd><kbd>↓</kbd> 數量 <kbd>Enter</kbd> 送出 <kbd>Esc</kbd> 清除</div>
      </div>
      <div class="ticks"><div class="bt">分時明細</div><div class="th"><span>時間</span><span>成交價</span><span>漲跌</span><span>量</span></div><div id="tk"></div></div>`;
    box.querySelectorAll<HTMLElement>('[data-side]').forEach(b => (b.onclick = () => setSide(b.dataset.side as any)));
    box.querySelectorAll<HTMLElement>('[data-ot]').forEach(b => (b.onclick = e => { if ((e.target as HTMLElement).closest('[data-term]') && e.detail === 0) return; ordType = b.dataset.ot as any; renderTrade(); }));
    box.querySelectorAll<HTMLElement>('[data-tif]').forEach(b => (b.onclick = () => { tif = b.dataset.tif as any; renderTrade(); }));
    box.querySelectorAll<HTMLElement>('[data-q]').forEach(b => (b.onclick = () => { const v = Math.floor(maxQty() * +b.dataset.q!); setQty(v); if (!(v > 0)) toast(side === 'buy' ? '現金不夠買 1 個' : '沒有可以賣的數量'); renderTrade(); }));
    box.querySelectorAll<HTMLElement>('[data-step]').forEach(b => (b.onclick = () => { const m = maxQty(); setQty(Math.max(0, Math.min(m, Math.floor(+qtyVal || 0) + stepQty(m) * +b.dataset.step!))); renderTrade(); }));
    box.querySelectorAll<HTMLElement>('[data-pstep]').forEach(b => (b.onclick = () => { const x = stockOf(S!, sel); setPrice((priceVal || defaultPrice(x)) + limitRange(x).step * +b.dataset.pstep!); renderTrade(); }));
    box.querySelectorAll<HTMLElement>('[data-pq]').forEach(b => (b.onclick = () => { const x = stockOf(S!, sel); const r = limitRange(x); const k = b.dataset.pq; setPrice(k === 'lo' ? r.lo : k === 'hi' ? r.hi : k === 'ref' ? x.ref : defaultPrice(x)); renderTrade(); }));
    $('qty').addEventListener('input', e => { qtyVal = (e.target as HTMLInputElement).value; renderTrade(); });
    $('px').addEventListener('input', e => { priceVal = Math.floor(+(e.target as HTMLInputElement).value || 0); priceTouched = true; renderTrade(); });
    $('px').addEventListener('change', () => { if (priceVal) setPrice(priceVal); renderTrade(); });
    $('bk').addEventListener('click', e => { const r = (e.target as HTMLElement).closest('[data-bp]') as HTMLElement | null; if (!r) return; ordType = 'limit'; setPrice(+r.dataset.bp!); renderTrade(); });
    $('go').onclick = doTrade;
    $('city').addEventListener('change', e => send({ k: 'city', key: (e.target as HTMLSelectElement).value }));
  }
  { const sl = $('city') as HTMLSelectElement; const opts = CITIES.map(c => `<option value="${c.key}">${c.name}（${Math.round(sellTaxOf(s, c.key) * 100)}%）</option>`).join('');
    if (sl.dataset.sig !== opts) { sl.innerHTML = opts; sl.dataset.sig = opts; } if (document.activeElement !== sl) sl.value = s.city || 'limsa';
    const best = Math.min(...CITIES.map(c => sellTaxOf(s, c.key))); const cur = sellTaxRate(s);
    $('cityTax').innerHTML = `${term('city', '賣方稅')} <b class="${cur > best ? 'up' : ''}">${Math.round(cur * 100)}%</b>${cur > best ? `（今天最低 ${Math.round(best * 100)}%）` : ''}`; }
  if (priceFor !== sel) { priceFor = sel; priceTouched = false; }
  const modO = modId != null ? (s.orders || []).find(o => o.id === modId && o.status === 'open') : null;
  if (modId != null && (!modO || modO.sid !== sel || modO.side !== side)) modId = null;
  const mb = $('modBar'); mb.hidden = !modO;
  if (modO) mb.innerHTML = `改單中：${modO.side === 'buy' ? '買' : '賣'} ${esc(x.name)}，原本 ${fmt(modO.qty - modO.filled)} 個 @ ${fmt(modO.price)}。可以改價或減量。 <button data-modcancel>取消改單</button>`;
  if (!priceTouched) { priceVal = defaultPrice(x); const el = $('px') as HTMLInputElement; if (document.activeElement !== el) el.value = String(priceVal); }
  box.querySelectorAll<HTMLElement>('[data-side]').forEach(b => b.classList.toggle('on', b.dataset.side === side));
  box.querySelectorAll<HTMLElement>('[data-ot]').forEach(b => b.classList.toggle('on', b.dataset.ot === ordType));
  $('pxRow').classList.toggle('disabled', ordType === 'market');
  $('tifRow').classList.toggle('disabled', ordType === 'market' || modId != null);
  box.querySelectorAll<HTMLElement>('[data-tif]').forEach(b => b.classList.toggle('on', b.dataset.tif === tif));
  $('tifHint').textContent = ordType === 'market' ? '市價單：能成交多少算多少，其餘取消' : tif === 'ROD' ? '沒成交就掛到收盤' : tif === 'IOC' ? '馬上成交，剩下的取消' : '一次全部成交，不然整張取消';
  // 五檔
  const bk = book(x); const mx = Math.max(...bk.ask.map(a => a[1]), ...bk.bid.map(a => a[1]));
  const lv = (p: number, q: number, me: number, k: 'ask' | 'bid') => `<div class="lv ${k} ${ordType === 'limit' && p === priceVal ? 'pick' : ''}" data-bp="${p}" title="點一下把 ${fmt(p)} 帶入價格"><i style="width:${q / mx * 100}%"></i><span class="${cls(p - x.ref)}">${fmt(p)}</span>${me ? `<em>我 ${fmt(me)}</em>` : ''}<b>${fmt(q)}</b></div>`;
  $('bk').innerHTML = `<div class="bh"><span>委賣價</span><span>數量</span></div>${[...bk.ask].reverse().map(a => lv(a[0], a[1], a[2], 'ask')).join('')}
    <div class="last"><span class="${cls(x.p - x.ref)}">${fmt(x.p)}</span><small class="${cls(x.p - x.ref)}">${sign(chg(x.p, x.ref))}</small></div>
    ${bk.bid.map(a => lv(a[0], a[1], a[2], 'bid')).join('')}<div class="bh"><span>委買價</span><span>數量</span></div>`;
  // 分時明細
  const iv = x.intraVol || [];
  const rows: string[] = [];
  const myT = s.trades.filter(tr => tr.day === s.day && tr.id === x.id && tr.ix != null);
  for (let i = x.intraday.length - 1; i >= 1 && rows.length < 14; i--) { const p = x.intraday[i], d = p - x.intraday[i - 1];
    const mine = myT.filter(tr => tr.ix === i).map(tr => `<em class="${tr.side === 'buy' ? 'b' : 's'}">我${tr.side === 'buy' ? '買' : '賣'} ${fmt(tr.qty)} @ ${fmt(tr.price)}</em>`).join('');
    if (mine) rows.push(`<div class="trm">${mine}</div>`);
    rows.push(`<div class="tr"><span>${hhmm(i)}</span><span class="${cls(p - x.ref)}">${fmt(p)}</span><span class="${cls(d)}">${d > 0 ? '▲' : d < 0 ? '▼' : ''}${fmt(Math.abs(d))}</span><span>${fmt(iv[i] || 0)}</span></div>`); }
  const open0 = myT.filter(tr => tr.ix === 0).map(tr => `<em class="${tr.side === 'buy' ? 'b' : 's'}">我${tr.side === 'buy' ? '買' : '賣'} ${fmt(tr.qty)} @ ${fmt(tr.price)}（開盤前）</em>`).join('');
  if (open0) rows.push(`<div class="trm">${open0}</div>`);
  $('tk').innerHTML = rows.join('') || '<div class="mut sm" style="padding:.5rem 0">開盤後才會有成交</div>';
  // 委託預估
  const m = modO ? modO.qty - modO.filled : maxQty();
  const lk = lockedQty(s, sel);
  $('qtyMax').textContent = side === 'buy' ? `最多 ${fmt(m)}` : `可賣 ${fmt(m)}${lk ? `（掛單中 ${fmt(lk)}）` : ''}`;
  const q = Math.floor(+qtyVal || 0);
  const go = $('go') as HTMLButtonElement;
  go.className = 'go ' + side;
  go.textContent = modO ? `確認改單：${fmt(+qtyVal || 0)} 個 @ ${fmt(priceVal)}` : `${ordType === 'market' ? '市價' : '限價'}${side === 'buy' ? '買進' : '賣出'}${q > 0 ? ' ' + fmt(q) + ' 個' : ''}${ordType === 'limit' && q > 0 ? ' @ ' + fmt(priceVal) : ''}`;
  const { lo, hi } = limitRange(x);
  const badPrice = ordType === 'limit' && (priceVal < lo || priceVal > hi);
  go.disabled = !(q > 0) || q > m || s.over || badPrice;
  const warns: string[] = [];
  if (q > 0) {
    if (ordType === 'market') {
      const wk = walkBook(s, sel, side, q, undefined, side === 'buy' ? s.cash : undefined);
      const tax = wk.gross * (side === 'buy' ? taxRate(s) : sellTaxRate(s)); const total = side === 'buy' ? wk.gross + tax : wk.gross - tax;
      const h = s.holdings[sel]; const pnl = side === 'sell' && h && wk.filled ? total - h.cost / h.qty * wk.filled : null;
      $('pv').innerHTML = `<div><small>預估成交均價（吃 ${wk.levels} 檔）</small><b class="num">${fmt(wk.avg)}</b></div>
        <div><small>${term('slip')}・最後一檔</small><b class="num ${wk.slip > 0.03 ? 'up' : ''}">${(wk.slip * 100).toFixed(1)}%・${fmt(wk.last)}</b></div>
        <div><small>${term('tax', `${side === 'buy' ? '買方稅' : '賣方稅'} ${Math.round((side === 'buy' ? taxRate(s) : sellTaxRate(s)) * 100)}%`)}</small><b class="num">${fmt(tax)}</b></div>
        <div><small>${side === 'buy' ? '應付金額' : '應收金額'}${pnl != null ? `（${pnl >= 0 ? '賺' : '賠'} ${fmt(Math.abs(pnl))}）` : ''}</small><b class="num ${pnl != null ? cls(pnl) : ''}">${fmt(total)}</b></div>`;
      if (wk.filled < q) warns.push(`只能成交 ${fmt(wk.filled)} 個：${side === 'buy' ? '現金不夠或漲停價以下沒有賣單' : '跌停價以上沒有買單'}，剩下的會自動取消。`);
      if (wk.slip > 0.03) warns.push(`市價一次${side === 'buy' ? '買' : '賣'}這麼多，會吃掉 ${wk.levels} 檔掛單，最後一檔是 ${fmt(wk.last)}。改用限價單可以控制價格。`);
    } else {
      const gross = priceVal * q, tax = gross * (side === 'buy' ? taxRate(s) : sellTaxRate(s));
      const ask = bestAsk(x, s), bid = bestBid(x, s);
      const instant = side === 'buy' ? priceVal >= ask : priceVal <= bid;
      const wk = instant ? walkBook(s, sel, side, q, priceVal) : null;
      $('pv').innerHTML = `<div><small>委託金額</small><b class="num">${fmt(gross)}</b></div>
        <div><small>${term('tax', `${side === 'buy' ? '買方稅' : '賣方稅'} ${Math.round((side === 'buy' ? taxRate(s) : sellTaxRate(s)) * 100)}%`)}</small><b class="num">${fmt(tax)}</b></div>
        <div><small>${side === 'buy' ? term('hold', '圈存金額') : '成交後實收'}</small><b class="num">${fmt(side === 'buy' ? gross + tax : gross - tax)}</b></div>
        <div><small>${term('match', '預計')}</small><b class="${instant ? 'up' : ''}">${instant ? (wk!.filled >= q ? `馬上成交（吃 ${wk!.levels} 檔）` : `先成交 ${fmt(wk!.filled)}，其餘掛單`) : '掛單等待'}</b></div>`;
      if (!instant) warns.push(side === 'buy' ? `你的買價比目前最便宜的賣價 ${fmt(ask)} 低，要等價格跌到 ${fmt(priceVal)} 才會成交。` : `你的賣價比目前最高的買價 ${fmt(bid)} 高，要等價格漲到 ${fmt(priceVal)} 才會成交。`);
      else if (wk && wk.levels > 1) warns.push(`會從 ${fmt(side === 'buy' ? ask : bid)} 開始一檔一檔成交，最多吃到你的限價 ${fmt(priceVal)}，均價約 ${fmt(wk.avg)}。`);
    }
    if (q > m) warns.push(side === 'buy' ? '現金不夠。' : '可賣數量不夠。');
  } else { $('pv').innerHTML = `<div class="full mut">${ordType === 'limit' ? `設定價格和數量。${term('match', '價格到了才會成交')}，買單會先${term('hold', '圈存')}現金。` : `市價單會馬上成交，但可能有${term('slip')}。`}</div>`; }
  if (badPrice) warns.push(`價格要在跌停 ${fmt(lo)} 到漲停 ${fmt(hi)} 之間。`);
  $('tradeWarn').textContent = warns.join(' ');
}
/* ---------- 指令：主視窗直接執行，下單視窗轉給主視窗 ---------- */
type Cmd = { k: 'order'; sid: number; side: 'buy' | 'sell'; type: 'limit' | 'market'; price: number; qty: number; tif?: 'ROD' | 'IOC' | 'FOK' } | { k: 'alert'; sid: number; dir: 'up' | 'down'; price: number } | { k: 'unalert'; id: number } | { k: 'cancel'; id: number } | { k: 'modify'; id: number; price: number; qty: number } | { k: 'city'; key: string } | { k: 'speed'; v: number } | { k: 'next' };
function exec(c: Cmd): string {
  if (!S) return '';
  let msg = '';
  if (c.k === 'order') { const r = placeOrder(S, c.sid, c.side, c.type, c.price, c.qty, c.tif || 'ROD'); msg = (!r.ok || !r.order || (r.order.status === 'open' && r.order.filled === 0)) ? r.msg : ''; }
  else if (c.k === 'alert') { const r = addAlert(S, c.sid, c.dir, c.price); msg = r.msg; }
  else if (c.k === 'unalert') { removeAlert(S, c.id); msg = '已刪除提醒'; }
  else if (c.k === 'modify') { const r = modifyOrder(S, c.id, c.price, c.qty); msg = r.msg; }
  else if (c.k === 'cancel') msg = cancelOrder(S, c.id) ? '已刪單，圈存的現金已退回' : '這筆委託已經成交或結束';
  else if (c.k === 'city') { setCity(S, c.key); msg = `雇員搬到${cityName(S.city)}，賣方稅 ${Math.round(sellTaxRate(S) * 100)}%`; }
  else if (c.k === 'speed') { if (!S.over && $('modal').hidden) setSpeed(c.v); }
  else if (c.k === 'next') { if ($('modal').hidden) nextDay(); }
  save();
  const notes = S.notes || []; S.notes = [];
  if (notes.length) { toast(notes[notes.length - 1]); bc?.postMessage({ type: 'notes', notes }); }
  render(); broadcast();
  return msg;
}
function send(c: Cmd) {
  if (!REMOTE) { const m = exec(c); if (m) toast(m); return; }
  if (!bc || Date.now() - mainAlive > 3000) { toast('找不到主視窗，請先打開主視窗'); return; }
  bc.postMessage({ type: 'cmd', from: PANE, c });
}
let bcastPending = false;
function broadcast() {
  if (REMOTE || !bc || !S || bcastPending) return;
  bcastPending = true;
  setTimeout(() => { bcastPending = false; bc!.postMessage({ type: 'state', S, speed, paused: !$('modal').hidden }); }, 0);
}
if (bc) bc.onmessage = e => {
  const m = e.data || {};
  if (!REMOTE) {
    if (m.type === 'cmd') { const msg = exec(m.c); if (msg) bc!.postMessage({ type: 'reply', to: m.from, msg }); }
    if (m.type === 'hello') broadcast();
  } else {
    if (m.type === 'state') {
      const first = !S; S = m.S; remoteSpeed = m.speed; mainAlive = Date.now();
      document.body.classList.toggle('mainPaused', !!m.paused);
      document.querySelectorAll('#speed button').forEach(b => b.classList.toggle('on', (b as HTMLElement).dataset.s === String(remoteSpeed)));
      if (first) { const saved = +(localStorage.getItem('aex-pane-sel-' + PANE) || 0); sel = S!.stocks.some(x => x.id === saved) ? saved : S!.stocks[Math.min(PANE, S!.stocks.length - 1)].id; fillPanePicker(); }
      render();
    }
    if (m.type === 'reply' && m.to === PANE) toast(m.msg);
    if (m.type === 'notes') toast(m.notes[m.notes.length - 1]);
  }
};
function alertModalHtml() {
  const s = S!, x = stockOf(s, sel); const list = (s.alerts || []).filter(a => a.sid === x.id && !a.done);
  return `<div data-alert-modal="${x.id}"><h2>🔔 到價提醒：${esc(x.name)}</h2><p class="mut sm">現價 ${fmt(x.p)}。價格到了會自動暫停並通知你。</p>
    <div class="frow"><select id="alDir"><option value="up">漲到 ≥</option><option value="down">跌到 ≤</option></select><input id="alPx" type="number" value="${Math.round(x.p * 1.03)}"><button class="primary" data-alert-add>新增</button></div>
    <div class="alist">${list.length ? list.map(a => `<div class="ord"><span>${a.dir === 'up' ? '漲到 ≥' : '跌到 ≤'} <b>${fmt(a.price)}</b></span><button data-alert-del="${a.id}">刪除</button></div>`).join('') : '<div class="empty">這檔還沒有提醒</div>'}</div>
    <div class="btns"><button data-dismiss>關閉</button></div></div>`;
}
let alertSig = '';
function refreshAlertModal() {
  const box = $('modalCard').querySelector('[data-alert-modal]') as HTMLElement | null; if (!box || $('modal').hidden || !S) return;
  const sig = JSON.stringify((S.alerts || []).filter(a => a.sid === +box.dataset.alertModal! && !a.done));
  if (sig === alertSig) return; alertSig = sig;
  const list = box.querySelector('.alist')!; const tmp = document.createElement('div'); tmp.innerHTML = alertModalHtml(); list.innerHTML = tmp.querySelector('.alist')!.innerHTML;
}
function openPane(k: number) {
  let geo = 'width=1100,height=860';
  try { const g = JSON.parse(lsGet('aex-pane-geo-' + k, 'null')); if (g) geo = `left=${g.x},top=${g.y},width=${g.w},height=${g.h}`; } catch { /* */ }
  const w = window.open(location.pathname + '?pane=' + k, 'aexpane' + k, geo);
  if (!w) toast('瀏覽器擋住了彈出視窗，請允許這個網站開新視窗');
}
function fillPanePicker() {
  const sl = document.getElementById('paneStock') as HTMLSelectElement | null; if (!sl || !S) return;
  sl.innerHTML = SECTORS.map(g => `<optgroup label="${g.name}">${S!.stocks.filter(x => x.sector === g.key).map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</optgroup>`).join('');
  sl.value = String(sel);
}

function doTrade() {
  const go = $('go') as HTMLButtonElement; if (go.disabled) return;
  if (modId == null && confirmOn) { const why = needConfirm(); if (why) { askConfirm(why); return; } }
  reallySend();
}
function needConfirm(): string {
  const s = S!, x = stockOf(s, sel), q = Math.floor(+qtyVal || 0); const a = assets(s);
  if (ordType === 'market') { const wk = walkBook(s, sel, side, q, undefined, side === 'buy' ? s.cash : undefined); if (wk.gross >= a * 0.25) return `這筆大約 ${fmt(wk.gross)}，是總資產的 ${Math.round(wk.gross / a * 100)}%。`; if (wk.slip > 0.03) return `市價單會吃掉 ${wk.levels} 檔，滑價約 ${(wk.slip * 100).toFixed(1)}%。`; return ''; }
  const v = priceVal * q; if (v >= a * 0.25) return `這筆委託金額 ${fmt(v)}，是總資產的 ${Math.round(v / a * 100)}%。`;
  const dev = priceVal / x.p - 1; if (Math.abs(dev) > 0.05) return `掛價比現價${dev > 0 ? '高' : '低'} ${Math.abs(dev * 100).toFixed(1)}%。`;
  return '';
}
function askConfirm(why: string) {
  const x = stockOf(S!, sel), q = Math.floor(+qtyVal || 0);
  modal(`<h2>確認下單</h2><p><b class="${side === 'buy' ? 'up' : 'down'}">${ordType === 'market' ? '市價' : '限價'}${side === 'buy' ? '買進' : '賣出'}</b>「${esc(x.name)}」${fmt(q)} 個${ordType === 'limit' ? ` @ ${fmt(priceVal)}（${tif}）` : ''}</p><p class="warn">${why}</p>
    <label class="sm mut"><input type="checkbox" id="noConfirm"> 以後不要再問（可以在選單重新打開）</label>
    <div class="btns"><button data-dismiss>取消</button><button class="primary" data-confirm-go>確認送出（Enter）</button></div>`);
}
function confirmGo() { const nc = document.getElementById('noConfirm') as HTMLInputElement | null; if (nc?.checked) { confirmOn = false; lsSet('aex-confirm', '0'); } $('modal').hidden = true; reallySend(); }
function reallySend() {
  if (modId != null) { send({ k: 'modify', id: modId, price: priceVal, qty: Math.floor(+qtyVal) }); modId = null; }
  else send({ k: 'order', sid: sel, side, type: ordType, price: priceVal, qty: Math.floor(+qtyVal), tif: ordType === 'limit' ? tif : 'ROD' });
  setQty(0); render();
}
function drainNotes() { if (REMOTE) return; const n = S?.notes; if (n && n.length) { toast(n[n.length - 1] + (n.length > 1 ? `（另有 ${n.length - 1} 筆）` : '')); bc?.postMessage({ type: 'notes', notes: n }); S!.notes = []; } }
function renderOrders() {
  const s = S!; const today = (s.orders || []).filter(o => o.day === s.day).slice().reverse();
  const open = today.filter(o => o.status === 'open'), done = today.filter(o => o.status !== 'open').slice(0, 6);
  const ST: Record<string, string> = { filled: '全部成交', cancelled: '已刪單', expired: '已到期' };
  const row = (o: any) => { const x = stockOf(s, o.sid); return `<div class="ord ${o.side}"><div><b class="${o.side === 'buy' ? 'up' : 'down'}">${o.side === 'buy' ? '買' : '賣'}</b> ${esc(x.name)}<br><span class="mut">${o.type === 'market' ? '市價' : '限價 ' + fmt(o.price)} · ${fmt(o.filled)}／${fmt(o.qty)}</span></div>${o.status === 'open' ? `<span class="obtn">${o.type === 'limit' ? `<button data-mod="${o.id}">改單</button>` : ''}<button data-cancel="${o.id}">刪單</button></span>` : `<span class="mut sm">${ST[o.status]}</span>`}</div>`; };
  $('orders').innerHTML = (open.length ? open.map(row).join('') : '<div class="empty">沒有掛單中的委託</div>') + (done.length ? `<div class="sub mut">今日已結束</div>${done.map(row).join('')}` : '');
}
function renderHoldings() {
  const s = S!; const ids = Object.keys(s.holdings).map(Number);
  $('holdings').innerHTML = ids.length ? ids.map(id => {
    const h = s.holdings[id], x = stockOf(s, id), v = h.qty * x.p, pnl = v - h.cost, r = pnl / h.cost * 100;
    return `<div class="hold" data-id="${id}"><div><div class="nm">${esc(x.name)}</div><span class="mut">${fmt(h.qty)} 個 · 成本 ${fmt(h.cost / h.qty)}</span></div><div style="text-align:right"><b class="num">${fmt(v)}</b><div class="${cls(pnl)} num">${pnl >= 0 ? '+' : ''}${fmt(pnl)}（${sign(r, 1)}）</div></div></div>`;
  }).join('') : '<div class="empty">還沒有買任何東西。先從左邊挑一檔，或等新聞出現再行動。</div>';
}
let newsSig = '';
function renderNews() {
  const s = S!; const sig = s.news.length + '';
  if (sig === newsSig) return; newsSig = sig;
  $('news').innerHTML = s.news.slice(-60).reverse().map(n => {
    const txt = esc(n.text).replace(/^【(.+?)】/, '<b>【$1】</b>');
    return `<div class="news ${n.kind}" ${n.ids?.length ? `data-ids="${n.ids.join(',')}"` : ''}><span class="t">第${n.day + 1}天 ${hhmm(n.tick)}</span>${txt}</div>`;
  }).join('');
}
let tapeSig = '';
function renderTape() {
  const s = S!; const last = s.tape.slice(-30); const sig = last.length + ':' + (last[last.length - 1]?.tick ?? '') + ':' + s.day;
  if (sig === tapeSig) return; tapeSig = sig;
  $('tape').innerHTML = last.map(t => { const x = stockOf(s, t.id); const c = chg(t.price, x.ref); return `<span>${t.troll ? '⚠ ' : ''}${esc(x.name)} <b class="${t.troll ? '' : cls(c)}" ${t.troll ? 'style="color:#ff9f43"' : ''}>${fmt(t.price)}</b> ×${fmt(t.qty)}</span>`; }).join('') || '<span class="mut">等待成交…</span>';
}

/* ---------- 視窗 ---------- */
function modal(html: string) { $('modalCard').innerHTML = html; $('modal').hidden = false; }
function closeModal() { $('modal').hidden = true; showNext(); }
function showNext() {
  if (!S) return;
  const k = queue.shift();
  if (!k) { $('modal').hidden = true; if (!S.over) setSpeed(lastSpeed); render(); return; }
  if (k.startsWith('event:')) {
    const ev = S.events.find(e => e.id === +k.slice(6))!;
    const chips = ev.targets.slice(0, 12).map(id => `<span class="chip" data-go="${id}">${esc(stockOf(S!, id).name)}</span>`).join('');
    const hint: Record<string, string> = {
      moogle: '活動期間供給大增，價格會一路跌到大約剩 4 成；活動結束（約第 10 天）後供給停止，會慢慢回升到大約 7 成。持有的話越早賣越好；想抄底，等活動快結束再買。',
      recipe: '新需求出現時，價格常常連續漲停好幾天，大約第 4、5 天見高點；之後採集的人變多，價格會慢慢回落到只比原本高一點。別追在最高點。',
      primal: '備戰需求是短期的，熱潮過後價格會慢慢回來。',
      festival: '節慶買氣只維持幾天。',
      undercut: '削價大約持續 4 天，之後賣家退場，第 5～10 天價格會慢慢回到原本水準。手上有貨可以先賣掉避開；想抄底就等第 4、5 天跌勢停下來再買。',
      troll: '跑馬燈上出現的天價成交，通常只是有人斗內或亂掛價。看成交量和隔天的價格就知道是不是真的漲了。',
    };
    modal(`<h2>${ev.type === 'troll' ? '⚠ ' : '📢 '}${ev.title}</h2><p>${esc(ev.text)}</p><div class="chips">${chips}</div><p class="mut" style="font-size:13px">💡 ${hint[ev.type] || ''}</p><div class="btns"><button class="primary" data-close>知道了</button></div>`);
  } else if (k === 'rumor') {
    const rs = S.news.filter(n => n.kind === 'rumor' && n.day === S!.day);
    while (queue[0] === 'rumor') queue.shift();
    modal(`<h2>🕵 情報網傳來消息</h2>${rs.map(r => `<p>${esc(r.text)}</p>`).join('')}<p class="mut" style="font-size:13px">${S.skills.includes('verify') ? '你學了消息查證，內線消息會直接標示真假。' : '內線消息大約 3 成是假的。真的消息前一天，相關商品常會先小漲（或小跌）、成交量變大，可以先看盤再決定。第 14 天以後可以學「消息查證」。'}</p><div class="btns"><button class="primary" data-close>知道了</button></div>`);
  } else if (k.startsWith('alert:')) {
    const n = [...S.news].reverse().find(z => z.text.startsWith('【到價提醒】'));
    modal(`<h2>🔔 到價提醒</h2><p>${esc(n?.text || '')}</p>${n?.ids ? `<div class="chips"><span class="chip" data-go="${n.ids[0]}">看這檔</span></div>` : ''}<div class="btns"><button class="primary" data-close>知道了</button></div>`);
  } else if (k === 'week') {
    const nc = nextCheck(S)!;
    modal(`<h2>✅ 第 ${S.day} 天結算過關</h2><p>總資產 <b>${fmt(assets(S))}</b>。下一關：第 <b>${nc.day}</b> 天收盤前要有 <b>${fmt(nc.target)}</b>。</p>${skillHtml()}<div class="btns"><button class="primary" data-close>繼續交易</button></div>`);
  } else if (k === 'warn') {
    const nc = nextCheck(S)!;
    modal(`<h2>⏰ 明天就要結算</h2><p>明天（第 ${nc.day} 天）收盤時總資產要有 <b>${fmt(nc.target)}</b>，你現在有 <b class="up">${fmt(assets(S))}</b>，還差 <b>${fmt(nc.target - assets(S))}</b>。</p><p class="mut" style="font-size:13px">總資產＝現金＋持股用目前價格計算的價值。沒有達到目標，遊戲就結束。</p><div class="btns"><button class="primary" data-close>了解</button></div>`);
  } else if (k === 'over') { showEnd(); }
  else showNext();
}
function skillHtml() {
  const s = S!;
  return `<h3 style="margin:14px 0 4px">技能 <small class="mut">剩 ${s.skillPoints} 點</small></h3><div class="skills">${SKILLS.map(k => {
    const has = s.skills.includes(k.key); const cl = canLearn(s, k.key);
    return `<div class="skill"><div><b>${k.name}</b><br><small>${k.desc}</small></div>${has ? '<span class="mut">已學會</span>' : `<div style="text-align:right"><button data-learn="${k.key}" ${cl.ok ? '' : 'disabled'}>學習</button>${!cl.ok && cl.why !== '沒有技能點' ? `<br><small class="mut">${cl.why}</small>` : ''}</div>`}</div>`;
  }).join('')}</div>`;
}

const LESSONS: Record<string, string> = {
  ref: '<b>參考價</b>：每天的漲跌都是跟昨天收盤價比，不是跟你的買入價比。',
  slip: '<b>滑價</b>：你有一筆交易一次買賣太多，價格被你自己推動。冷門商品要分批進出。',
  troll: '<b>亂掛價</b>：跑馬燈上的天價不一定是真的。要看成交量和之後的價格。',
  limit: '<b>漲跌停</b>：大消息出來時，價格會連續碰到 ±10% 的限制，一天漲不完就分好幾天漲。',
  fake: '<b>假消息</b>：內線消息不一定是真的。真的消息前一天，價格和成交量常會先有異動；完全沒動靜的要小心。學了「消息查證」就能直接分辨。',
  drawdown: '<b>回檔</b>：你的資產曾經從高點回落超過 15%。把錢全部押在一檔上，波動就會很大。',
};
function showEnd() {
  const s = S!; const rep = finalReport(s); setSpeed(0);
  const head = s.ending?.key === 'bankrupt' ? `<h1>💸 結算失敗</h1><p>第 ${s.ending.failedDay} 天收盤資產沒有達到目標。<b>回去採集吧……</b> 下次試試看等新聞出來再行動。</p>`
    : s.ending?.key === 'tycoon' ? `<h1>👑 大富豪</h1><p>30 天後你的資產超過 ${fmt(tycoonOf(s))}，成為艾奧傑亞市場板的傳說。</p>`
      : `<h1>🎉 過關</h1><p>撐過 30 天的所有結算，你是合格的市場板商人。資產達到 ${fmt(tycoonOf(s))} 可以解鎖大富豪結局。</p>`;
  const t = (x: any) => x ? `${esc(stockOf(s, x.id).name)}（第 ${x.day + 1} 天，${x.pnl >= 0 ? '賺' : '賠'} ${fmt(Math.abs(x.pnl))}）` : '還沒有賣出紀錄';
  modal(`${head}
    <div class="stats"><div><span>最後資產</span><b class="num ${cls(rep.ret)}">${fmt(rep.assets)}</b></div><div><span>報酬率</span><b class="${cls(rep.ret)}">${sign(rep.ret * 100, 1)}</b></div><div><span>最大回落</span><b>${(rep.mdd * 100).toFixed(1)}%</b></div></div>
    <canvas id="endChart"></canvas>
    ${rep.titles.length ? `<h3>獲得稱號</h3><div class="chips">${rep.titles.map(x => `<span class="chip" title="${x.desc}">🏅 ${x.name}</span>`).join('')}</div>` : ''}
    <p style="font-size:13px">${rep.best && rep.best.pnl! < 0 ? '賠最少的一筆' : '最賺的一筆'}：${t(rep.best)}<br>${rep.worst && rep.worst.pnl! > 0 ? '賺最少的一筆' : '最虧的一筆'}：${t(rep.worst)}</p>
    <h3>這局學到的</h3>${rep.lessons.map(k => `<div class="lesson">${LESSONS[k]}</div>`).join('')}
    <h3>交易檢討</h3>${Object.keys(rep.tagCount).length ? `<div class="chips">${Object.entries(rep.tagCount).sort((a, b) => b[1] - a[1]).map(([g, n]) => `<span class="chip">${g} ×${n}</span>`).join('')}</div>` : '<p class="mut sm">這局沒有成交紀錄。</p>'}
    ${rep.review.filter(r => r.tags.length).length ? `<div class="review"><div class="rh"><span>時間</span><span>商品</span><span>買賣</span><span>數量 @ 價格</span><span>檢討</span></div>${rep.review.filter(r => r.tags.length).slice(-12).reverse().map(r => `<div class="rr"><span>第${r.day + 1}天 ${hhmm(r.tick)}</span><span>${esc(r.name)}</span><span class="${r.side === 'buy' ? 'up' : 'down'}">${r.side === 'buy' ? '買' : '賣'}</span><span>${fmt(r.qty)} @ ${fmt(r.price)}${r.pnl != null ? `<br><small class="${cls(r.pnl)}">${r.pnl >= 0 ? '賺' : '賠'} ${fmt(Math.abs(r.pnl))}</small>` : ''}</span><span>${r.tags.join('、')}</span></div>`).join('')}</div>` : ''}
    <div class="btns"><button id="dlPng">下載戰績圖</button><button data-new>再玩一局</button><button class="primary" data-close>看盤面</button></div>`);
  drawAssetChart($('endChart') as HTMLCanvasElement, s);
  $('dlPng').onclick = () => downloadCard(rep);
}
function drawAssetChart(cv: HTMLCanvasElement, s: State) {
  const { g, w, h } = setupCanvas(cv); const v = s.assetsHist;
  const CK = checksOf(s); const lines = CK.map(c => c.target);
  const mn = Math.min(...v, ...lines) * 0.97, mx = Math.max(...v, ...lines) * 1.03;
  const X = (i: number) => 10 + i / DAYS * (w - 20), Y = (a: number) => 8 + (1 - (a - mn) / (mx - mn)) * (h - 16);
  g.setLineDash([3, 3]); g.strokeStyle = '#e8b85c88';
  CK.forEach((c, k) => { const x0 = k ? X(CK[k - 1].day) : X(0); g.beginPath(); g.moveTo(x0, Y(c.target)); g.lineTo(X(c.day), Y(c.target)); g.stroke(); });
  g.setLineDash([]); g.strokeStyle = v[v.length - 1] >= START_CASH ? css('--up') : css('--down'); g.lineWidth = 2;
  g.beginPath(); v.forEach((a, i) => (i ? g.lineTo(X(i), Y(a)) : g.moveTo(X(i), Y(a)))); g.stroke();
}
function downloadCard(rep: ReturnType<typeof finalReport>) {
  const s = S!; const cv = document.createElement('canvas'); cv.width = 800; cv.height = 450;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#0d1117'; g.fillRect(0, 0, 800, 450);
  g.fillStyle = '#e8b85c'; g.font = 'bold 30px "Microsoft JhengHei",sans-serif'; g.fillText('艾奧傑亞炒股模擬 戰績', 36, 60);
  const end = s.ending?.key === 'bankrupt' ? `結算失敗（第 ${s.ending.failedDay} 天）` : s.ending?.key === 'tycoon' ? '大富豪' : '過關';
  g.fillStyle = '#e6edf3'; g.font = '22px "Microsoft JhengHei",sans-serif';
  g.fillText(`結局：${end}（${diffOf(s).name}）`, 36, 110); g.fillText(`最後資產：${fmt(rep.assets)}（${sign(rep.ret * 100, 1)}）`, 36, 146);
  g.fillText(`稱號：${rep.titles.map(t => t.name).join('、') || '—'}`, 36, 182);
  const sub = document.createElement('canvas'); sub.style.width = '728px'; sub.style.height = '210px'; document.body.appendChild(sub);
  drawAssetChart(sub, s); g.drawImage(sub, 36, 210, 728, 210); sub.remove();
  const a = document.createElement('a'); a.download = `艾奧傑亞炒股-第${s.seed}局.png`; a.href = cv.toDataURL('image/png'); a.click();
}
/* ---------- 新手教學 ---------- */
const TUT: { sel: string; text: string; wait?: (s: State) => boolean }[] = [
  { sel: '#list', text: '左邊是 30 檔 FF14 商品，把它們當成股票。點一下就能切換。紅色是漲、綠色是跌。' },
  { sel: '#chart', text: '這是今天的分時圖：每一格是一小時。上面紅線是漲停、下面綠線是跌停，一天最多漲跌 10%。' },
  { sel: '#tradeBox .book', text: '五檔報價：上面五檔是有人在賣的價格，下面五檔是有人在收的價格。點任何一個價格，就會帶進下單區。' },
  { sel: '#tradeBox .form', text: '試著下一張「限價買單」：數量填 100（或按 1/4），再按下面紅色的按鈕送出。', wait: s => (s.orders || []).length > 0 },
  { sel: '#orders', text: '委託回報：還沒成交的單會掛在這裡，可以改價、減量或刪單。成交了會跳出成交回報。' },
  { sel: '#speed', text: '最後，按「1×」讓時間開始走。遇到新聞事件、結算或到價提醒，遊戲會自動暫停。祝你發財！', wait: () => speed > 0 },
];
let tutStep = -1;
function checkTut() {
  const box = $('coach');
  document.querySelectorAll('.coach-hl').forEach(e => e.classList.remove('coach-hl'));
  if (REMOTE || tutStep < 0 || !S || !$('modal').hidden) { box.hidden = true; return; }
  const st = TUT[tutStep];
  if (st.wait && st.wait(S)) { tutStep++; if (tutStep >= TUT.length) { endTut(); return; } return checkTut(); }
  const el = document.querySelector(st.sel) as HTMLElement | null; if (!el) { box.hidden = true; return; }
  el.classList.add('coach-hl');
  box.hidden = false;
  box.innerHTML = `<div class="ct">新手教學 ${tutStep + 1}／${TUT.length}</div><p>${st.text}</p><div class="btns">${st.wait ? '<span class="mut sm">完成後會自動進下一步</span>' : '<button class="primary" data-tut-next>下一步</button>'}<button data-tut-skip>略過教學</button></div>`;
  const r = el.getBoundingClientRect(); const bw = Math.min(360, innerWidth - 20);
  let top = r.bottom + 10; if (top + 180 > innerHeight) top = Math.max(10, r.top - 190);
  box.style.left = Math.max(10, Math.min(innerWidth - bw - 10, r.left)) + 'px'; box.style.top = top + 'px'; box.style.width = bw + 'px';
}
function endTut() { tutStep = -1; lsSet('aex-tut-done', '1'); $('coach').hidden = true; document.querySelectorAll('.coach-hl').forEach(e => e.classList.remove('coach-hl')); }
function showDiff() {
  const last = lsGet('aex-diff', 'normal');
  modal(`<h2>選擇難度</h2><div class="diffs">${(Object.values(DIFFS)).map(d => `<button class="diff ${d.key === last ? 'last' : ''}" data-diff="${d.key}">
    <b>${d.name}</b><span>${d.desc}</span>
    <small>結算門檻：${d.checks.map(v => (v / 10000).toString() + ' 萬').join('／')}　大富豪：${(d.tycoon / 10000).toString()} 萬<br>假消息約 ${Math.round(d.fake * 100)}%　起始技能點 ${d.points}</small></button>`).join('')}</div>
    <div class="btns"><button data-back>返回</button></div>`);
}
function showTitle() {
  setSpeed(0);
  const has = !!load();
  modal(`<div class="title-screen"><h1>艾奧傑亞炒股模擬</h1><p class="mut">v0.1 試玩版 · 把 FF14 市場板當成股市玩</p>
    <ol class="rules">
      <li>你有 <b>${fmt(START_CASH)}</b> 金幣，可以買賣 30 檔 FF14 物品（料理、藥水、素材、家具、裝備）。</li>
      <li>每週結算一次：第 7、14、21、30 天收盤時，總資產要達到目標，不然遊戲結束。目標依難度不同。</li>
      <li>價格每天最多漲跌 10%。新聞事件（莫古莫古活動、新配方、極神開放……）會讓價格大幅變動。</li>
      <li>買方固定多付 5% 稅；賣出時依雇員所在城市再扣 0～5%（每天開盤公布減稅城市）。一次買太多會有滑價。把滑鼠移到<span class="term" data-term="slip">虛線底的名詞</span>上可以看解釋。</li>
      <li>時間可以暫停、1×、2×、4×，或直接跳到隔天。事件發生時會自動暫停。</li>
    </ol>
    <label class="sm mut"><input type="checkbox" id="optConfirm" ${confirmOn ? 'checked' : ''}> 大額或價格離現價很遠的委託，送出前先確認</label>
    <div class="btns"><button data-tut>新手教學</button>${has ? '<button data-continue>繼續上一局</button>' : ''}<button class="primary" data-new>開新的一局</button></div></div>`);
  $('optConfirm').addEventListener('change', e => { confirmOn = (e.target as HTMLInputElement).checked; lsSet('aex-confirm', confirmOn ? '1' : '0'); });
}
function startNew(withTut = !lsGet('aex-tut-done'), diff: Diff = (lsGet('aex-diff', 'normal') as Diff)) { S = newGame(undefined, diff); sel = S.stocks[0].id; queue.length = 0; listSig = ''; newsSig = ''; save(); $('modal').hidden = true; if (withTut) { tutStep = 0; setSpeed(0); } else setSpeed(1); render(); }
function cont() { S = load(); if (!S) return startNew(); sel = S.stocks[0].id; listSig = ''; newsSig = ''; $('modal').hidden = true; render(); if (S.over) showEnd(); else setSpeed(0); }

/* ---------- 事件綁定 ---------- */
document.addEventListener('click', e => {
  const el = e.target as HTMLElement;
  const row = el.closest('.row, .hold') as HTMLElement | null;
  if (row?.dataset.id) { sel = +row.dataset.id; if (REMOTE) { (document.getElementById('paneStock') as HTMLSelectElement).value = String(sel); try { localStorage.setItem('aex-pane-sel-' + PANE, String(sel)); } catch { /* */ } } qtyVal = ''; const q = document.getElementById('qty') as HTMLInputElement | null; if (q) q.value = ''; render(); return; }
  const nw = el.closest('[data-ids]') as HTMLElement | null;
  if (nw && S) { sel = +nw.dataset.ids!.split(',')[0]; render(); return; }
  const go = el.closest('[data-go]') as HTMLElement | null;
  if (go) { sel = +go.dataset.go!; $('modal').hidden = true; queue.length ? showNext() : (setSpeed(0), render()); return; }
  if (el.closest('[data-close]')) { if (S?.over) { $('modal').hidden = true; render(); } else closeModal(); return; }
  if (el.closest('[data-new]')) { showDiff(); return; }
  const dk = el.closest('[data-diff]') as HTMLElement | null;
  if (dk) { lsSet('aex-diff', dk.dataset.diff!); startNew(undefined, dk.dataset.diff as Diff); return; }
  if (el.closest('[data-tut]')) { startNew(true, 'easy'); return; }
  if (el.closest('[data-tut-next]')) { tutStep++; if (tutStep >= TUT.length) endTut(); render(); return; }
  if (el.closest('[data-tut-skip]')) { endTut(); setSpeed(1); return; }
  if (el.closest('[data-back]')) { showTitle(); return; }
  if (el.closest('[data-dismiss]')) { $('modal').hidden = true; render(); return; }
  if (el.closest('[data-confirm-go]')) { confirmGo(); return; }
  if (el.closest('[data-star]') && S) { toggleWatch(sel); return; }
  if (el.closest('[data-alert]') && S) { alertSig = ''; modal(alertModalHtml()); return; }
  if (el.closest('[data-alert-add]') && S) { send({ k: 'alert', sid: sel, dir: ($('alDir') as HTMLSelectElement).value as any, price: +($('alPx') as HTMLInputElement).value }); return; }
  const ad = el.closest('[data-alert-del]') as HTMLElement | null;
  if (ad && S) { send({ k: 'unalert', id: +ad.dataset.alertDel! }); return; }
  if (el.closest('[data-continue]')) { cont(); return; }
  const mo = el.closest('[data-mod]') as HTMLElement | null;
  if (mo && S) { const o = (S.orders || []).find(z => z.id === +mo.dataset.mod!); if (o) startModify(o); return; }
  if (el.closest('[data-modcancel]')) { modId = null; setQty(0); priceTouched = false; render(); return; }
  const cb = el.closest('[data-cancel]') as HTMLElement | null;
  if (cb && S) { send({ k: 'cancel', id: +cb.dataset.cancel! }); return; }
  const ln = el.closest('[data-learn]') as HTMLElement | null;
  if (ln && S) {
    if (learn(S, ln.dataset.learn!)) { save(); toast('學會「' + SKILLS.find(k => k.key === ln.dataset.learn)!.name + '」'); }
    const sk = $('modalCard').querySelector('.skills'); const h = sk?.previousElementSibling;
    if (sk && h) { h.remove(); sk.outerHTML = skillHtml(); }
    render(); return;
  }
  const sb = el.closest('#speed button') as HTMLElement | null;
  if (sb && S && !S.over) { const v = sb.dataset.s!; if (v === 'next') send({ k: 'next' }); else setSpeed(+v); return; }
  const pb = el.closest('[data-pane]') as HTMLElement | null;
  if (pb) { openPane(+pb.dataset.pane!); return; }
  const tab = el.closest('[data-sec]') as HTMLElement | null;
  if (tab) { sector = tab.dataset.sec!; renderTabs(); render(); return; }
  const zb = el.closest('[data-z]') as HTMLElement | null;
  if (zb) { const i = ZOOMS.indexOf(zoom); zoom = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, (i < 0 ? 2 : i) + +zb.dataset.z!))]; applyZoom(); toast(`介面大小 ${zoom}`); S && render(); return; }
  const ct = el.closest('[data-c]') as HTMLElement | null;
  if (ct) { chartMode = ct.dataset.c as any; document.querySelectorAll('.chartTabs button').forEach(b => b.classList.toggle('on', b === ct)); render(); return; }
  if (el.closest('#skillBtn') && S) { setSpeed(0); modal(`<h2>技能</h2><p class="mut">每過一週結算會得到 1 個技能點。</p>${skillHtml()}<div class="btns"><button class="primary" data-close>關閉</button></div>`); return; }
  if (el.closest('#menuBtn')) { showTitle(); return; }
});
// 下單快捷鍵（在價格、數量欄位裡也能用 Enter／Esc／方向鍵）
document.addEventListener('keydown', e => {
  if (!$('modal').hidden && $('modalCard').querySelector('[data-confirm-go]')) { if (e.key === 'Enter') { e.preventDefault(); confirmGo(); } else if (e.key === 'Escape') { $('modal').hidden = true; } return; }
  if (!S || S.over || !$('modal').hidden) return;
  const tgt = e.target as HTMLElement; const id = tgt.id;
  const inForm = id === 'qty' || id === 'px';
  if (tgt.tagName === 'SELECT' || (tgt.tagName === 'INPUT' && !inForm)) return;
  const x = stockOf(S, sel);
  if (e.key === 'Enter') { e.preventDefault(); doTrade(); return; }
  if (e.key === 'Escape') { modId = null; setQty(0); priceTouched = false; (tgt as HTMLElement).blur?.(); render(); return; }
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    const dir = e.key === 'ArrowUp' ? 1 : -1; e.preventDefault();
    if (e.shiftKey || id === 'qty') { const m = maxQty(); setQty(Math.max(0, Math.min(m, Math.floor(+qtyVal || 0) + stepQty(m) * dir))); }
    else if (ordType === 'limit') setPrice((priceVal || defaultPrice(x)) + limitRange(x).step * dir);
    renderTrade(); return;
  }
  if (inForm || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 'b') { setSide('buy'); ($('qty') as HTMLInputElement).focus(); }
  else if (k === 's') { setSide('sell'); ($('qty') as HTMLInputElement).focus(); }
  else if (k === 'm') { ordType = ordType === 'limit' ? 'market' : 'limit'; renderTrade(); }
});
document.addEventListener('keydown', e => {
  const tg = (e.target as HTMLElement).tagName;
  if (tg === 'INPUT' || tg === 'SELECT' || !S || S.over || !$('modal').hidden) return;
  if (e.code === 'Space') { e.preventDefault(); setSpeed((REMOTE ? remoteSpeed : speed) ? 0 : lastSpeed); }
  if (e.key === '1') setSpeed(1); if (e.key === '2') setSpeed(2); if (e.key === '4') setSpeed(4);
  if (e.key.toLowerCase() === 'n') send({ k: 'next' });
});
addEventListener('resize', () => S && render());

if (REMOTE) {
  document.body.classList.add('pane');
  document.title = `下單視窗 ${PANE}｜艾奧傑亞炒股模擬`;
  $('paneLbl').textContent = `下單視窗 ${PANE}`;
  $('paneStock').addEventListener('change', e => { sel = +(e.target as HTMLSelectElement).value; try { localStorage.setItem('aex-pane-sel-' + PANE, String(sel)); } catch { /* */ } setQty(0); render(); });
  if (!bc) $('paneLbl').textContent = '這個瀏覽器不支援多視窗同步';
  bc?.postMessage({ type: 'hello' });
  const saveGeo = () => lsSet('aex-pane-geo-' + PANE, JSON.stringify({ x: screenX, y: screenY, w: outerWidth, h: outerHeight }));
  setInterval(saveGeo, 2000); addEventListener('beforeunload', saveGeo);
  requestAnimationFrame(loop);
} else {
  renderTabs();
  S = load() || newGame(); sel = S.stocks[0].id; render();
  showTitle();
  requestAnimationFrame(loop);
}
