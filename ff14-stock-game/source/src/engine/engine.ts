// 艾奧傑亞炒股模擬：遊戲引擎（不依賴畫面，可在 Node 跑平衡模擬）
import STOCKS from '../data/stocks.json';

export const TICKS = 24;          // 一天切成 24 小段
export const DAYS = 30;           // 一局 30 天
export const LIMIT = 0.10;        // 漲跌停 ±10%
export const START_CASH = 1_000_000;
export type Diff = 'easy' | 'normal' | 'hard';
export interface DiffCfg { key: Diff; name: string; desc: string; checks: number[]; tycoon: number; fake: number; gap: number; vol: number; points: number; firstWeek: boolean }
// 三種難度：結算門檻、假消息比例、開盤跳空上限、波動倍率、起始技能點、第一週保證利多
export const DIFFS: Record<Diff, DiffCfg> = {
  easy: { key: 'easy', name: '股市小白', desc: '門檻低、波動小、假消息少，起始 2 個技能點。適合第一次接觸股票的人。', checks: [970_000, 995_000, 1_025_000, 1_060_000], tycoon: 1_220_000, fake: 0.15, gap: 0.03, vol: 0.85, points: 2, firstWeek: true },
  normal: { key: 'normal', name: '休閒炒股', desc: '標準規則。看新聞進出大約一半的人能過關。', checks: [980_000, 1_020_000, 1_060_000, 1_110_000], tycoon: 1_260_000, fake: 0.3, gap: 0.05, vol: 1, points: 1, firstWeek: true },
  hard: { key: 'hard', name: '專業操盤手', desc: '門檻高、波動大、假消息多，消息一公布就可能直接漲停，第一週不保證有利多。', checks: [975_000, 1_005_000, 1_050_000, 1_120_000], tycoon: 1_300_000, fake: 0.4, gap: 0.1, vol: 1.2, points: 1, firstWeek: false },
};
export const CHECK_DAYS = [7, 14, 21, 30];
export function diffOf(s: { diff?: Diff }) { return DIFFS[s.diff || 'normal']; }
export function checksOf(s: { diff?: Diff }) { return CHECK_DAYS.map((day, i) => ({ day, target: diffOf(s).checks[i] })); }
export function tycoonOf(s: { diff?: Diff }) { return diffOf(s).tycoon; }
// 舊程式相容：標準難度的門檻
export const TYCOON = DIFFS.normal.tycoon;
export const CHECKS = checksOf({ diff: 'normal' });

export const SECTORS = [
  { key: 'food', name: '料理股' },
  { key: 'potion', name: '藥水股' },
  { key: 'material', name: '素材股' },
  { key: 'furniture', name: '家具股' },
  { key: 'gear', name: '裝備股' },
];
// 雇員可以登記的城市。三大主城永遠 5%，其他城市每天可能減稅到 3% 或 0%（賣方稅）
export const CITIES = [
  { key: 'limsa', name: '利姆薩·羅敏薩', fixed: true },
  { key: 'gridania', name: '格里達尼亞', fixed: true },
  { key: 'uldah', name: '烏爾達哈', fixed: true },
  { key: 'ishgard', name: '伊修加德', fixed: false },
  { key: 'kugane', name: '黃金港', fixed: false },
  { key: 'crystarium', name: '水晶都', fixed: false },
  { key: 'sharlayan', name: '舊薩雷安', fixed: false },
  { key: 'tuliyollal', name: '圖萊尤拉', fixed: false },
];
export const BUY_TAX = 0.05;
export const SECTOR_NAME: Record<string, string> = Object.fromEntries(SECTORS.map(s => [s.key, s.name]));

export const SKILLS = [
  { key: 'intel', name: '情報網', desc: '事件前 2 天收到傳聞，前 1 天拿到指名商品的內線消息。但約 3 成是假消息，要自己判斷。' },
  { key: 'tax', name: '稅務專家', desc: '賣出稅再減 2%（最低 0%）。買方稅固定 5%，不受影響。' },
  { key: 'whale', name: '大戶手法', desc: '大量買賣時的滑價減半。' },
  { key: 'verify', name: '消息查證', desc: '內線消息會標示「查證屬實」或「查證為假」。需要先學會情報網，第 14 天以後才能學。' },
];

type Regime = 'calm' | 'up' | 'down' | 'wild';
export const REGIME_NAME: Record<Regime, string> = { calm: '穩定', up: '緩漲', down: '急跌', wild: '混亂' };
const REGIME: Record<Regime, { drift: number; vol: number }> = {
  calm: { drift: 0, vol: 0.6 },
  up: { drift: 0.02, vol: 1 },
  down: { drift: -0.02, vol: 1.1 },
  wild: { drift: 0, vol: 1.8 },
};

export interface Candle { o: number; h: number; l: number; c: number; v: number; troll?: number }
export interface Stock {
  id: number; name: string; icon: number; sector: string; arch: string;
  anchor: number; vel: number; sigma: number; kappa: number;
  p: number; ref: number; logBase: number; regime: Regime;
  eventMult: number; volMult: number;
  today: Candle; intraday: number[]; intraVol?: number[]; hist: Candle[];
}
export interface Holding { qty: number; cost: number }
export interface Order {
  id: number; sid: number; side: 'buy' | 'sell'; type: 'limit' | 'market';
  price: number; qty: number; filled: number; amount: number;
  status: 'open' | 'filled' | 'cancelled' | 'expired'; day: number; tick: number;
  reserve: number;   // 買單圈存的現金（含稅）
  tif?: 'ROD' | 'IOC' | 'FOK';   // 委託條件
}
export interface GameEvent {
  id: number; type: string; day: number; targets: number[]; title: string; text: string; rumor: string;
}
export interface News { day: number; tick: number; kind: 'event' | 'rumor' | 'system' | 'trade' | 'troll'; text: string; ids?: number[] }
export interface Trade { day: number; tick: number; id: number; side: 'buy' | 'sell'; qty: number; price: number; total: number; pnl?: number; ix?: number; ref?: number }
export interface Tip { id: number; eday: number; type: string; title: string; targets: number[]; rumor: string; real: boolean }
export interface Alert { id: number; sid: number; dir: 'up' | 'down'; price: number; done: boolean }
export interface Book { k: number; a0: number; b0: number; d: number; ta: number[]; tb: number[] }
export interface Tape { day: number; tick: number; id: number; price: number; qty: number; troll?: boolean }

export interface State {
  version: 1; seed: number; rng: number;
  day: number; tick: number; over: boolean;
  ending: null | { key: 'bankrupt' | 'clear' | 'tycoon'; failedDay?: number };
  cash: number; holdings: Record<number, Holding>;
  skills: string[]; skillPoints: number;
  stocks: Stock[]; events: GameEvent[]; news: News[]; trades: Trade[]; tape: Tape[];
  assetsHist: number[]; checksPassed: number[];
  pnlById: Record<number, number>;
  announcedDay?: number;  // 已經公告過事件的日子（公告當下先暫停，價格還沒動）
  diff?: Diff;
  orders?: Order[]; nextOrderId?: number; books?: Record<number, Book>;
  alerts?: Alert[]; nextAlertId?: number;
  tips?: Tip[];   // 情報網的消息（約 3 成是假的）
  idxIntra?: number[]; idxHist?: number[];   // 大盤指數：今天每小段、每天收盤
  city?: string; cityTax?: Record<string, number>;   // 雇員所在城市、今天各城市的賣方稅
  notes?: string[];     // 成交回報等小通知，畫面讀完清掉（不會暫停遊戲）
  pending: string[];   // 給畫面的通知（事件、週結算等），畫面讀完清掉
}

/* ---------- 種子亂數（mulberry32） ---------- */
function nextRand(s: State): number {
  let t = (s.rng = (s.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function gauss(s: State): number {
  const u = Math.max(1e-9, nextRand(s)), v = nextRand(s);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
const pickOne = <T>(s: State, a: T[]) => a[Math.floor(nextRand(s) * a.length)];
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

/* ---------- 開局 ---------- */
export function newGame(seed = (Math.random() * 2 ** 31) | 0, diff: Diff = 'normal'): State {
  const s: State = {
    version: 1, seed, rng: seed, day: 0, tick: 0, over: false, ending: null,
    cash: START_CASH, holdings: {}, skills: [], skillPoints: DIFFS[diff].points, diff,
    stocks: [], events: [], news: [], trades: [], tape: [],
    assetsHist: [START_CASH], checksPassed: [], pnlById: {}, pending: [],
  };
  const regimes: Regime[] = ['calm', 'up', 'down', 'wild'];
  s.stocks = (STOCKS as any[]).map(d => {
    // 開局價格在基準價 ±10% 內隨機
    const p0 = d.price * Math.exp((nextRand(s) - 0.5) * 0.2);
    const hist: Candle[] = [];
    // 產生開局前 20 天的歷史 K 線
    let p = p0 * Math.exp((nextRand(s) - 0.5) * 0.3);
    for (let k = 0; k < 20; k++) {
      const o = p;
      let h = o, l = o;
      for (let t = 0; t < 6; t++) {
        p = p * Math.exp(d.sigma / Math.sqrt(6) * gauss(s) + d.kappa / 6 * Math.log(p0 / p));
        h = Math.max(h, p); l = Math.min(l, p);
      }
      hist.push({ o, h, l, c: p, v: Math.round(d.vel * (0.6 + nextRand(s) * 0.8)) });
    }
    const st: Stock = {
      id: d.id, name: d.name, icon: d.icon, sector: d.sector, arch: d.arch,
      anchor: d.price, vel: d.vel, sigma: d.sigma, kappa: d.kappa,
      p, ref: p, logBase: Math.log(p0), regime: pickOne(s, regimes),
      eventMult: 1, volMult: 1,
      today: { o: p, h: p, l: p, c: p, v: 0 }, intraday: [p], intraVol: [0], hist,
    };
    return st;
  });
  scheduleEvents(s);
  s.city = 'limsa'; rollCityTax(s);
  s.news.push({ day: 0, tick: 0, kind: 'system', text: `開盤！難度「${DIFFS[diff].name}」。你有 ${fmt(START_CASH)} 金幣，第 7 天收盤時資產要達到 ${fmt(checksOf(s)[0].target)}。` });
  return s;
}

/* ---------- 事件 ---------- */
const byId = (s: State, id: number) => s.stocks.find(x => x.id === id)!;
function rollCityTax(s: State) {
  const tax: Record<string, number> = {};
  for (const c of CITIES) tax[c.key] = 0.05;
  const open = CITIES.filter(c => !c.fixed);
  // 每天 1～2 個城市減到 3%，約 12% 的日子其中一個是 0%
  const n = 1 + (nextRand(s) < 0.5 ? 1 : 0);
  const pool = [...open];
  for (let i = 0; i < n; i++) { const c = pool.splice(Math.floor(nextRand(s) * pool.length), 1)[0]; tax[c.key] = 0.03; if (i === 0 && nextRand(s) < 0.12) tax[c.key] = 0; }
  s.cityTax = tax;
  const cut = CITIES.filter(c => tax[c.key] < 0.05).map(c => `${c.name} ${Math.round(tax[c.key] * 100)}%`).join('、');
  s.news.push({ day: s.day, tick: 0, kind: 'system', text: `今日賣方稅：${cut} 減稅，其他城市 5%。雇員登記在減稅城市，賣出時被扣的稅比較少。` });
}
export function cityName(key?: string) { return CITIES.find(c => c.key === key)?.name || CITIES[0].name; }
export function sellTaxOf(s: State, key?: string) { const base = s.cityTax?.[key || s.city || 'limsa'] ?? 0.05; return Math.max(0, base - (s.skills.includes('tax') ? 0.02 : 0)); }
export function setCity(s: State, key: string) { if (CITIES.some(c => c.key === key)) s.city = key; }
// 事件排程規則：每種事件每局最多 2 次（莫古莫古 1 次）；同一檔 12 天內不會被兩個事件打到；會影響價格的事件只排在第 2～25 天
const EV_GAP = 12;
function scheduleEvents(s: State) {
  const usedDays = new Set<number>();
  let eid = 1;
  const busy = (id: number, day: number) => s.events.some(e => e.type !== 'troll' && Math.abs(e.day - day) <= EV_GAP && e.targets.includes(id));
  const place = (type: string, lo: number, hi: number) => {
    for (let tries = 0; tries < 30; tries++) {
      const day = lo + Math.floor(nextRand(s) * (hi - lo + 1));
      if (usedDays.has(day)) continue;
      const ev = makeEvent(s, eid, type, day, id => type === 'troll' || !busy(id, day));
      if (!ev) continue;
      usedDays.add(day); eid++; s.events.push(ev); return true;
    }
    return false;
  };
  // 第一週保證一個利多（第 2～4 天）
  const first = pickOne(s, ['recipe', 'primal', 'festival']);
  const count: Record<string, number> = {};
  if (diffOf(s).firstWeek) { place(first, 2, 4); count[first] = 1; }
  const plan = ['moogle', 'recipe', 'primal', 'festival', 'undercut', 'troll'];
  const extra = ['recipe', 'primal', 'festival', 'undercut', 'troll'];
  for (let k = 0; k < 3; k++) plan.push(pickOne(s, extra));
  for (const type of plan) {
    const cap = type === 'moogle' ? 1 : 2;
    if ((count[type] || 0) >= cap) continue;
    if (place(type, type === 'troll' ? 3 : 5, type === 'troll' ? 28 : 25)) count[type] = (count[type] || 0) + 1;
  }
  s.events.sort((a, b) => a.day - b.day);
  // 情報網的消息：每個真事件一則，另外混入約 3 成假消息（假消息不會發生，前一天也不會有價格異動）
  s.tips = s.events.filter(e => e.type !== 'troll').map(e => ({ id: e.id, eday: e.day, type: e.type, title: e.title, targets: e.targets, rumor: e.rumor, real: true }));
  const fr = diffOf(s).fake; const nFake = Math.round(s.tips.length * fr / (1 - fr));
  const evDays = new Set(s.events.map(e => e.day));
  for (let k = 0, tries = 0; k < nFake && tries < 60; tries++) {
    const day = 4 + Math.floor(nextRand(s) * 22);
    if (evDays.has(day) || s.tips.some(tp => tp.eday === day)) continue;
    const ev = makeEvent(s, 900 + k, pickOne(s, ['recipe', 'primal', 'festival', 'moogle', 'undercut']), day);
    if (!ev) continue;
    s.tips.push({ id: 900 + k, eday: day, type: ev.type, title: ev.title, targets: ev.targets, rumor: ev.rumor, real: false }); k++;
  }
  s.tips.sort((a, b) => a.eday - b.eday);
}
export function canLearn(s: State, key: string): { ok: boolean; why?: string } {
  if (s.skills.includes(key)) return { ok: false, why: '已學會' };
  if (key === 'verify') { if (!s.skills.includes('intel')) return { ok: false, why: '需要先學會情報網' }; if (s.day < 14) return { ok: false, why: `第 14 天以後才能學（還有 ${14 - s.day} 天）` }; }
  if (s.skillPoints <= 0) return { ok: false, why: '沒有技能點' };
  return { ok: true };
}
function makeEvent(s: State, id: number, type: string, day: number, free: (id: number) => boolean = () => true): GameEvent | null {
  const inSec = (sec: string[]) => s.stocks.filter(x => sec.includes(x.sector) && free(x.id));
  const pickN = (pool: Stock[], n: number) => { const a = pool.filter(x => free(x.id)); const r: number[] = []; while (r.length < n && a.length) r.push(a.splice(Math.floor(nextRand(s) * a.length), 1)[0].id); return r; };
  const names = (ids: number[]) => ids.map(i => `「${byId(s, i).name}」`).join('、');
  switch (type) {
    case 'moogle': {
      const pool = s.stocks.filter(x => ['furniture', 'gear'].includes(x.sector)).sort((a, b) => b.anchor - a.anchor).slice(0, 6);
      const t = pickN(pool, 2); if (t.length < 2) return null;
      return { id, type, day, targets: t, title: '莫古莫古大作戰', text: `莫古莫古活動公告：${names(t)} 將成為活動獎勵，免費就能拿到。活動期間（約 10 天）價格會大跌；活動結束後會慢慢回升一些，但回不到原本的價格。`, rumor: `聽說下一次莫古莫古活動會送出高價的家具或裝備……` };
    }
    case 'recipe': {
      const t = pickN(inSec(['material']), 2); if (t.length < 2) return null;
      return { id, type, day, targets: t, title: '新版本：新配方', text: `新配方公開！${names(t)} 是新配方的材料，需求暴增。之後採集的人變多，價格會慢慢回落。`, rumor: `有人在測試伺服器看到新配方，好像會用到素材……` };
    }
    case 'primal': {
      const all = s.stocks.filter(x => ['food', 'potion'].includes(x.sector)); if (all.some(x => !free(x.id))) return null;
      const t = all.map(x => x.id);
      return { id, type, day, targets: t, title: '極神開放', text: `新的極神討伐戰開放！大家都在買料理和藥水備戰。`, rumor: `官方預告近期會開放新的高難副本。` };
    }
    case 'festival': {
      const t = pickN(inSec(['food', 'furniture']), 3); if (t.length < 3) return null;
      return { id, type, day, targets: t, title: '節慶活動', text: `節慶活動開始！${names(t)} 買氣上升。`, rumor: `節慶活動快到了，佈置和派對用品可能會熱賣。` };
    }
    case 'undercut': {
      const t = pickN(s.stocks.filter(x => x.arch === 'undercut' || x.sector === 'material'), 1); if (!t.length) return null;
      return { id, type, day, targets: t, title: '殺價戰爆發', text: `${names(t)} 的賣家開始互相削價，每天越賣越便宜。通常殺個 4 天左右，賣家沒利潤就會退場，價格再慢慢回來。`, rumor: `市場上好像有一批新的賣家要進場……` };
    }
    default: {
      const t = pickN(s.stocks, 1);
      return { id, type: 'troll', day, targets: t, title: '有人亂掛價', text: `${names(t)} 出現一筆 10 倍價的成交。這通常是斗內或亂掛價，不是真的漲了，別被騙去追高。`, rumor: `（亂掛價沒有傳聞）` };
    }
  }
}
// 事件對個股的影響：回傳「基準價倍率」與「成交量倍率」，t 為事件開始後經過的天數（可為小數）
function eventEffect(ev: GameEvent, t: number): { mult: number; vol: number } {
  if (t < -1) return { mult: 1, vol: 1 };
  // 消息公布前一天，知道內情的人先進場：價格先往事件方向走約 1/4，成交量放大
  if (t < 0) { if (ev.type === 'troll') return { mult: 1, vol: 1 }; const m = eventEffect(ev, 0.5).mult; return { mult: 1 + (m - 1) * 0.2 * (t + 1), vol: 1 + 0.6 * (t + 1) }; }
  switch (ev.type) {
    case 'moogle': {
      // 活動期間（約 10 天）免費就拿得到，價格大跌；活動結束後供給停止，慢慢回升一部分（很多人已經拿到，回不到原價）
      if (t < 2) return { mult: 1 - 0.6 * (t / 2), vol: 2.5 };
      if (t < 10) return { mult: 0.4, vol: t < 3 ? 2.5 : 0.8 };
      if (t < 18) { const k = (t - 10) / 8; return { mult: 0.4 + 0.3 * (1 - Math.cos(Math.PI * k)) / 2, vol: 1.3 }; }
      return { mult: 0.7, vol: 1 };
    }
    case 'recipe': { const peak = 2.0, settle = 1.1; const m = t < 1 ? 1 + (peak - 1) * t : settle + (peak - settle) * Math.pow(0.5, (t - 1) / 3); return { mult: m, vol: t < 4 ? 3 : 1.3 }; } // 需求暴增後，採集的人變多，價格回落到只比原本高一點
    case 'primal': { const m = t < 1 ? 1 + 0.4 * t : t < 5 ? 1.4 : Math.max(1, 1.4 - 0.15 * (t - 5)); return { mult: m, vol: t < 5 ? 2 : 1 }; }
    case 'festival': return { mult: t < 4 ? 1.3 : Math.max(1, 1.3 - 0.1 * (t - 4)), vol: t < 4 ? 1.6 : 1 };
    case 'undercut': {
      // 前 4 天每天約 −2%；第 5～10 天賣家退場，價格慢慢回到原本水準
      const low = Math.pow(0.98, 4);
      if (t < 4) return { mult: Math.pow(0.98, t), vol: 1.4 };
      if (t < 10) { const k = (t - 4) / 6; return { mult: low + (1 - low) * (1 - Math.cos(Math.PI * k)) / 2, vol: 1.1 }; }
      return { mult: 1, vol: 1 };
    }
    default: return { mult: 1, vol: 1 };
  }
}

/* ---------- 時間推進 ---------- */
export function assets(s: State): number {
  let v = s.cash;
  for (const o of s.orders || []) if (o.status === 'open') v += o.reserve;
  for (const id in s.holdings) v += s.holdings[id].qty * byId(s, +id).p;
  return v;
}
export function nextCheck(s: State) { return checksOf(s).find(c => c.day > s.day) || null; }

/** 推進一小段（1/24 天）。回傳是否需要自動暫停。 */
export function step(s: State): boolean {
  if (s.over) return true;
  let pause = false;
  const d = s.day, tk = s.tick;
  // 一天開始：先公告事件與傳聞（這一步不推進時間，讓玩家在價格反應前看到新聞）
  if (tk === 0 && s.announcedDay !== d) {
    s.announcedDay = d;
    if (s.skills.includes('intel')) for (const tp of s.tips || []) {
      if (tp.eday === d + 2) { s.news.push({ day: d, tick: 0, kind: 'rumor', text: `【傳聞】${tp.rumor}（大約兩天後）` }); s.pending.push('rumor'); pause = true; }
      if (tp.eday === d + 1) {
        const nm = tp.targets.length > 4 ? tp.targets.map(i => SECTOR_NAME[byId(s, i).sector]).filter((v, i, a) => a.indexOf(v) === i).join('、') : tp.targets.map(i => `「${byId(s, i).name}」`).join('、');
        const tag = s.skills.includes('verify') ? (tp.real ? '【查證屬實】' : '【查證為假】') : '';
        s.news.push({ day: d, tick: 0, kind: 'rumor', text: `【內線消息】${tag}明天會有「${tp.title}」，影響：${nm}。${tag ? (tp.real ? '查證過了，消息是真的。' : '查證過了，這是假消息，別上當。') : '消息不一定是真的：真的消息前一天常會先有價格和成交量的異動。'}`, ids: tp.targets });
        s.pending.push('rumor'); pause = true;
      }
      if (tp.eday === d && !tp.real && s.news.some(n => n.kind === 'rumor' && n.day === d - 1 && n.text.includes(tp.title))) {
        s.news.push({ day: d, tick: 0, kind: 'rumor', text: `【傳聞落空】昨天說的「${tp.title}」沒有發生，那是假消息。`, ids: tp.targets });
      }
    }
    for (const ev of s.events) {
      if (ev.day === d) {
        s.news.push({ day: d, tick: 0, kind: ev.type === 'troll' ? 'troll' : 'event', text: `【${ev.title}】${ev.text}`, ids: ev.targets });
        s.pending.push('event:' + ev.id); pause = true;
        // 開盤跳空：消息一公布，價格直接反應一大段（仍受漲跌停限制）
        if (ev.type !== 'troll') for (const id of ev.targets) {
          const x = byId(s, id); const m = eventEffect(ev, 0.5).mult;
          const before = x.p;
          const want = x.p * clamp(Math.pow(m / Math.max(0.01, x.eventMult), 0.4), 1 - diffOf(s).gap, 1 + diffOf(s).gap);   // 開盤先跳 5% 以內，留空間給看到消息的人進場
          x.p = clampLimit(x, want);
          x.eventMult *= x.p / before;
          x.today.o = x.p; x.today.h = Math.max(x.today.h, x.p); x.today.l = Math.min(x.today.l, x.p); x.today.c = x.p; x.intraday[0] = x.p;
        }
      }
    }
    if (pause) return true;
  }
  // 大盤與類股共同波動
  const mkt = gauss(s), sec: Record<string, number> = {};
  for (const x of SECTORS) sec[x.key] = gauss(s);
  const tDay = d + tk / TICKS;
  for (const x of s.stocks) {
    let mult = 1, volm = 1;
    for (const ev of s.events) if (ev.targets.includes(x.id)) { const e = eventEffect(ev, tDay - ev.day); mult *= e.mult; volm *= e.vol; }
    mult = clamp(mult, 0.3, 2.2);   // 安全上限：就算事件疊加也不會無限放大
    const prevP = x.p;
    const prevMult = x.eventMult;
    x.eventMult = mult; x.volMult = volm;
    const R = REGIME[x.regime];
    // 隱藏走勢讓基準價慢慢漂移；同時很弱地拉回原始基準，避免一路漲到天上
    x.logBase += R.drift / TICKS + 0.04 / TICKS * (Math.log(x.anchor) - x.logBase);
    const target = x.logBase + Math.log(mult);
    const sig = x.sigma * R.vol * diffOf(s).vol / Math.sqrt(TICKS);
    let lp = Math.log(x.p) + Math.log(mult / prevMult);  // 事件直接推動價格（仍受漲跌停限制）
    const pull = x.kappa * 1.5 + (Math.abs(mult - 1) > 0.02 ? 2.5 : 0);  // 事件期間價格會積極追向新基準（常見連續漲停／跌停）
    lp += pull / TICKS * (target - lp) + sig * (0.3 * mkt + 0.4 * sec[x.sector] + 0.85 * gauss(s));
    // 偶爾的跳動（冷門股比較常見）
    if (nextRand(s) < 0.004 * (x.arch === 'volatile' ? 3 : 1)) lp += (nextRand(s) < 0.55 ? 1 : -1) * (0.05 + nextRand(s) * 0.08);
    let p = Math.exp(lp);
    p = clampLimit(x, p);
    x.p = Math.max(1, p);
    const v = Math.max(0, Math.round(x.vel / TICKS * volm * (0.4 + nextRand(s) * 1.2)));
    x.today.v += v; x.today.h = Math.max(x.today.h, x.p); x.today.l = Math.min(x.today.l, x.p); x.today.c = x.p;
    x.intraday.push(x.p); (x.intraVol ||= [0]).push(v);
    matchResting(s, x, prevP, v);
    if (v > 0 && nextRand(s) < 0.06) s.tape.push({ day: d, tick: tk, id: x.id, price: Math.round(x.p), qty: Math.max(1, Math.round(v * nextRand(s))) });
  }
  // 亂掛價：當天中午出現一筆 10 倍成交（只出現在影線與跑馬燈）
  for (const ev of s.events) if (ev.type === 'troll' && ev.day === d && tk === 12) {
    const x = byId(s, ev.targets[0]); const tp = Math.round(x.p * 10);
    x.today.troll = tp; s.tape.push({ day: d, tick: tk, id: x.id, price: tp, qty: 1, troll: true });
  }
  if (s.tape.length > 120) s.tape.splice(0, s.tape.length - 120);
  if (s.news.length > 300) s.news.splice(0, s.news.length - 300);

  // 大盤指數走勢
  (s.idxIntra ||= [marketIndexRef(s)]).push(marketIndex(s));
  // 到價提醒
  for (const al of s.alerts || []) if (!al.done) {
    const x = byId(s, al.sid);
    if (al.dir === 'up' ? x.p >= al.price : x.p <= al.price) {
      al.done = true;
      s.news.push({ day: d, tick: tk, kind: 'system', text: `【到價提醒】「${x.name}」${al.dir === 'up' ? '漲到' : '跌到'} ${fmt(x.p)}（你設定的是 ${al.dir === 'up' ? '≥' : '≤'} ${fmt(al.price)}）`, ids: [al.sid] });
      s.pending.push('alert:' + al.id); pause = true;
    }
  }
  s.tick++;
  if (s.tick >= TICKS) pause = endOfDay(s) || pause;
  return pause;
}

function endOfDay(s: State): boolean {
  let pause = false;
  // 當日有效（ROD）：收盤還沒成交的委託自動取消，退回圈存
  for (const o of s.orders || []) if (o.status === 'open') {
    o.status = 'expired'; s.cash += o.reserve; o.reserve = 0;
    const x = byId(s, o.sid);
    s.news.push({ day: s.day, tick: TICKS - 1, kind: 'trade', text: `委託到期：${o.side === 'buy' ? '買進' : '賣出'}「${x.name}」${fmt(o.qty - o.filled)} 個 @ ${fmt(o.price)} 收盤前沒有成交，已自動取消`, ids: [o.sid] });
  }
  if (s.orders && s.orders.length > 200) s.orders = s.orders.filter(o => o.status === 'open' || o.day >= s.day - 2);
  for (const x of s.stocks) {
    x.hist.push({ ...x.today });
    if (x.hist.length > 60) x.hist.shift();
    x.ref = x.p;
    x.today = { o: x.p, h: x.p, l: x.p, c: x.p, v: 0 };
    x.intraday = [x.p]; x.intraVol = [0];
    // 隱藏走勢每天有 12% 機率切換
    if (nextRand(s) < 0.12) x.regime = pickOne(s, (['calm', 'up', 'down', 'wild'] as Regime[]).filter(r => r !== x.regime));
  }
  s.day++; s.tick = 0;
  if (s.day < DAYS) rollCityTax(s);
  const a = assets(s);
  s.assetsHist.push(a);
  (s.idxHist ||= []).push(marketIndex(s)); s.idxIntra = [marketIndex(s)];
  const chk = checksOf(s).find(c => c.day === s.day);
  if (chk) {
    if (a < chk.target) {
      s.over = true; s.ending = { key: 'bankrupt', failedDay: s.day };
      s.news.push({ day: s.day, tick: 0, kind: 'system', text: `第 ${s.day} 天結算：資產 ${fmt(a)}，沒有達到 ${fmt(chk.target)}。` });
      s.pending.push('over'); return true;
    }
    s.checksPassed.push(s.day);
    if (s.day >= DAYS) {
      s.over = true; s.ending = { key: a >= tycoonOf(s) ? 'tycoon' : 'clear' };
      s.pending.push('over'); return true;
    }
    s.skillPoints++;
    const nc = nextCheck(s)!;
    s.news.push({ day: s.day, tick: 0, kind: 'system', text: `第 ${s.day} 天結算過關！獲得 1 個技能點。下一個目標：第 ${nc.day} 天資產 ${fmt(nc.target)}。` });
    s.pending.push('week'); pause = true;
  } else {
    const nc = nextCheck(s);
    if (nc && nc.day === s.day + 1 && a < nc.target) { s.pending.push('warn'); pause = true; }
  }
  return pause;
}

/* ---------- 交易 ---------- */
export function taxRate(_s?: State) { return BUY_TAX; }
export function sellTaxRate(s: State) { return sellTaxOf(s); }
export function impactOf(s: State, x: Stock, qty: number) {
  const k = s.skills.includes('whale') ? 0.4 : 0.8;
  return Math.min(0.3, k * x.sigma * Math.sqrt(qty / Math.max(0.5, x.vel)));
}
export function quote(s: State, id: number, side: 'buy' | 'sell', qty: number) {
  const x = byId(s, id); qty = Math.max(0, Math.floor(qty));
  const imp = impactOf(s, x, qty);
  const price = side === 'buy' ? x.p * (1 + imp) : x.p * (1 - imp);
  const gross = price * qty;
  const tax = gross * (side === 'buy' ? taxRate(s) : sellTaxRate(s));
  return { qty, price, impact: imp, gross, tax, total: side === 'buy' ? gross + tax : gross - tax };
}
export function maxBuy(s: State, id: number) {
  let lo = 0, hi = Math.max(1, Math.floor(s.cash / byId(s, id).p) + 1);
  while (lo < hi) { const m = Math.ceil((lo + hi) / 2); if (quote(s, id, 'buy', m).total <= s.cash) lo = m; else hi = m - 1; }
  return lo;
}
export function trade(s: State, id: number, side: 'buy' | 'sell', qty: number): { ok: boolean; msg: string; trade?: Trade } {
  if (s.over) return { ok: false, msg: '遊戲已結束' };
  qty = Math.floor(qty);
  if (!(qty > 0)) return { ok: false, msg: '請輸入數量' };
  const x = byId(s, id);
  const h = s.holdings[id] || { qty: 0, cost: 0 };
  if (side === 'sell' && qty > h.qty) return { ok: false, msg: `你只有 ${fmt(h.qty)} 個` };
  const q = quote(s, id, side, qty);
  if (side === 'buy' && q.total > s.cash) return { ok: false, msg: '現金不夠' };
  let pnl: number | undefined;
  if (side === 'buy') {
    s.cash -= q.total; h.qty += qty; h.cost += q.total; s.holdings[id] = h;
    x.p = clampLimit(x, x.p * (1 + q.impact * 0.5));
  } else {
    const avg = h.cost / h.qty; pnl = q.total - avg * qty;
    s.cash += q.total; h.qty -= qty; h.cost -= avg * qty;
    if (h.qty <= 0) delete s.holdings[id]; else s.holdings[id] = h;
    s.pnlById[id] = (s.pnlById[id] || 0) + pnl;
    x.p = clampLimit(x, x.p * (1 - q.impact * 0.5));
  }
  x.today.v += qty; x.today.h = Math.max(x.today.h, x.p); x.today.l = Math.min(x.today.l, x.p); x.today.c = x.p;
  const t: Trade = { day: s.day, tick: s.tick, id, side, qty, price: q.price, total: q.total, pnl, ix: x.intraday.length - 1, ref: x.ref };
  s.trades.push(t);
  return { ok: true, msg: `${side === 'buy' ? '買進' : '賣出'} ${x.name} ${fmt(qty)} 個，成交價約 ${fmt(q.price)}`, trade: t };
}
/* ---------- 委託單與撮合 ---------- */
export function tickSize(p: number) { return Math.max(1, Math.round(Math.pow(10, Math.floor(Math.log10(Math.max(1, p))) - 2))); }
/** 價格夾在漲跌停價之內（用實際可掛的價格，避免小數造成漲停時買不到） */
function clampLimit(x: Stock, p: number) { const { lo, hi } = limitRange(x); return Math.max(1, clamp(p, lo, hi)); }
export function limitRange(x: Stock) { const st = tickSize(x.ref); return { lo: Math.max(1, Math.ceil(x.ref * (1 - LIMIT) / st) * st), hi: Math.floor(x.ref * (1 + LIMIT) / st) * st, step: st }; }
/* 掛單簿：每一小段重新產生（只用雜湊，不消耗亂數），同一小段內被吃掉的量會記下來 */
function h01(a: number, b: number, c: number, d: number) { let h = (a * 374761393 + b * 668265263 + c * 2246822519 + d * 3266489917) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h = Math.imul(h ^ (h >>> 16), 2246822519); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; }
export function bookStep(x: Stock) { const t = tickSize(x.p); return Math.max(t, Math.ceil(x.p * x.sigma * 0.15 / t) * t); }
function bookOf(s: State, x: Stock): Book {
  const k = s.day * TICKS + s.tick; s.books ||= {};
  let b = s.books[x.id];
  if (!b || b.k !== k) { const t = tickSize(x.p), d = bookStep(x), { lo, hi } = limitRange(x); const a0 = Math.max(lo + d, Math.min(hi, Math.ceil(x.p / t) * t)); b = { k, a0, b0: Math.max(lo, a0 - d), d, ta: [], tb: [] }; s.books[x.id] = b; }
  return b;
}
function levelPrice(b: Book, side: 'ask' | 'bid', i: number) { return side === 'ask' ? b.a0 + i * b.d : Math.max(1, b.b0 - i * b.d); }
function levelQty(x: Stock, b: Book, side: 'ask' | 'bid', i: number) {
  const { lo, hi } = limitRange(x); const p = levelPrice(b, side, i);
  // 漲停價上的賣單、跌停價上的買單很少（漲停排隊買不到、跌停排隊賣不掉）
  const lock = (side === 'ask' && p >= hi) || (side === 'bid' && p <= lo) ? 0.25 : 1;
  const full = Math.max(1, Math.round(x.vel * 0.03 * lock * (0.6 + 0.8 * h01(x.id, b.k, i, side === 'ask' ? 1 : 2)) * (1 + i)));
  return Math.max(0, full - ((side === 'ask' ? b.ta : b.tb)[i] || 0));
}
/** 五檔（或更多檔）目前剩下的量 */
export function bookView(s: State, sid: number, n = 5) {
  const x = byId(s, sid), b = bookOf(s, x), { lo, hi } = limitRange(x);
  const out = { ask: [] as [number, number][], bid: [] as [number, number][] };
  for (const side of ['ask', 'bid'] as const) for (let i = 0; i < 60 && out[side].length < n; i++) {
    const p = levelPrice(b, side, i); if (side === 'ask' ? p > hi : p < lo) break;
    const q = levelQty(x, b, side, i); if (q > 0) out[side].push([p, q]);
  }
  return out;
}
export function bestAsk(x: Stock, s?: State) { if (s) { const v = bookView(s, x.id, 1).ask[0]; if (v) return v[0]; } const st = tickSize(x.p); return Math.ceil(x.p / st) * st; }
export function bestBid(x: Stock, s?: State) { if (s) { const v = bookView(s, x.id, 1).bid[0]; if (v) return v[0]; } return Math.max(1, bestAsk(x) - bookStep(x)); }
/** 試算：依檔位往下吃，回傳每檔成交（不會改動狀態） */
export function walkBook(s: State, sid: number, side: 'buy' | 'sell', qty: number, limitPrice?: number, cash?: number) {
  const x = byId(s, sid), b = bookOf(s, x), { lo, hi } = limitRange(x);
  const bs = side === 'buy' ? 'ask' : 'bid';
  const cap = side === 'buy' ? Math.min(hi, limitPrice ?? hi) : Math.max(lo, limitPrice ?? lo);
  const fills: { i: number; price: number; q: number }[] = [];
  let rem = Math.floor(qty), gross = 0, spent = 0;
  for (let i = 0; i < 400 && rem > 0; i++) {
    const p = levelPrice(b, bs, i);
    if (side === 'buy' ? p > cap : p < cap) break;
    let q = Math.min(rem, levelQty(x, b, bs, i)); if (q <= 0) continue;
    if (side === 'buy' && cash != null) { const can = Math.floor((cash - spent) / (p * (1 + taxRate(s)))); q = Math.min(q, can); if (q <= 0) break; }
    fills.push({ i, price: p, q }); rem -= q; gross += p * q; spent += p * q * (1 + taxRate(s));
    if (i > 0 && side === 'buy' && p === hi) break;
  }
  const filled = qty - rem;
  const first = bs === 'ask' ? bestAsk(x, s) : bestBid(x, s);
  return { fills, filled, gross, avg: filled ? gross / filled : 0, last: fills.length ? fills[fills.length - 1].price : 0, levels: fills.length, slip: filled ? Math.abs(gross / filled / first - 1) : 0 };
}
export function maxMarketBuy(s: State, sid: number) { return walkBook(s, sid, 'buy', 1e9, undefined, s.cash).filled; }
function takeBook(s: State, o: Order, limitPrice: number, cash?: number) {
  const x = byId(s, o.sid), b = bookOf(s, x);
  const w = walkBook(s, o.sid, o.side, o.qty - o.filled, limitPrice, cash);
  if (!w.filled) return w;
  const arr = o.side === 'buy' ? b.ta : b.tb;
  for (const f of w.fills) arr[f.i] = (arr[f.i] || 0) + f.q;
  fillOrder(s, o, w.filled, w.avg);
  // 最後成交價決定市價；只保留一半衝擊，其餘之後慢慢回復
  const np = (x.p + w.last) / 2;
  x.p = clampLimit(x, np);
  x.today.h = Math.max(x.today.h, w.last); x.today.l = Math.min(x.today.l, w.last); x.today.c = x.p;
  return w;
}
export function lockedQty(s: State, sid: number) { let n = 0; for (const o of s.orders || []) if (o.status === 'open' && o.side === 'sell' && o.sid === sid) n += o.qty - o.filled; return n; }
export function sellable(s: State, sid: number) { return Math.max(0, (s.holdings[sid]?.qty || 0) - lockedQty(s, sid)); }
export function maxBuyAt(s: State, price: number) { return Math.max(0, Math.floor(s.cash / (price * (1 + taxRate(s))))); }
export function openOrders(s: State) { return (s.orders || []).filter(o => o.status === 'open'); }

function fillOrder(s: State, o: Order, q: number, price: number) {
  const x = byId(s, o.sid);
  const remBefore = o.qty - o.filled;
  if (o.side === 'buy') {
    const gross = price * q, total = gross * (1 + taxRate(s));
    const rel = o.reserve * (q / remBefore);
    o.reserve -= rel; s.cash += rel - total;
    const h = s.holdings[o.sid] || { qty: 0, cost: 0 }; h.qty += q; h.cost += total; s.holdings[o.sid] = h;
    s.trades.push({ day: s.day, tick: s.tick, id: o.sid, side: 'buy', qty: q, price, total, ix: x.intraday.length - 1, ref: x.ref });
  } else {
    const h = s.holdings[o.sid]; const avg = h.cost / h.qty; const gross = price * q; const net = gross * (1 - sellTaxRate(s)); const pnl = net - avg * q;
    s.cash += net; h.qty -= q; h.cost -= avg * q; if (h.qty <= 0) delete s.holdings[o.sid];
    s.pnlById[o.sid] = (s.pnlById[o.sid] || 0) + pnl;
    s.trades.push({ day: s.day, tick: s.tick, id: o.sid, side: 'sell', qty: q, price, total: net, pnl, ix: x.intraday.length - 1, ref: x.ref });
  }
  o.filled += q; o.amount += price * q;
  if (o.filled >= o.qty) { o.status = 'filled'; if (o.side === 'buy') { s.cash += o.reserve; o.reserve = 0; } }
  x.today.v += q;
  const last = s.trades[s.trades.length - 1];
  const msg = `成交回報：${o.type === 'market' ? '市價' : ''}${o.side === 'buy' ? '買進' : '賣出'}「${x.name}」${fmt(q)} 個 @ ${q > 1 && o.type === 'market' ? '均價 ' : ''}${fmt(price)}${o.filled < o.qty ? `（已成交 ${fmt(o.filled)}／${fmt(o.qty)}）` : ''}${last.pnl != null ? `，${last.pnl >= 0 ? '賺' : '賠'} ${fmt(Math.abs(last.pnl))}` : ''}`;
  s.news.push({ day: s.day, tick: s.tick, kind: 'trade', text: msg, ids: [o.sid] });
  (s.notes ||= []).push(msg);
}
/** 新委託進來時，能馬上跟掛單簿成交的部分先成交（從最好的價格一檔一檔吃到你的限價為止） */
function matchNow(s: State, o: Order) { if (o.qty - o.filled > 0) takeBook(s, o, o.price); }
/** 每小段：價格走到你的掛價時，依當時成交量分批成交，成交價就是你的掛價 */
function matchResting(s: State, x: Stock, prevP: number, tickVol: number) {
  if (!s.orders) return;
  for (const o of s.orders) {
    if (o.status !== 'open' || o.sid !== x.id) continue;
    const touched = o.side === 'buy' ? Math.min(prevP, x.p) <= o.price : Math.max(prevP, x.p) >= o.price;
    if (!touched) continue;
    // 價格穿過你的掛價越多，成交越多；剛好碰到時只成交一部分（排隊）
    const through = o.side === 'buy' ? (o.price - Math.min(prevP, x.p)) / o.price : (Math.max(prevP, x.p) - o.price) / o.price;
    const share = Math.min(1, 0.35 + through * 20);
    const q = Math.min(o.qty - o.filled, Math.max(1, Math.round(tickVol * share)));
    fillOrder(s, o, q, o.price);
  }
}
export function placeOrder(s: State, sid: number, side: 'buy' | 'sell', type: 'limit' | 'market', price: number, qty: number, tif: 'ROD' | 'IOC' | 'FOK' = 'ROD'): { ok: boolean; msg: string; order?: Order } {
  if (s.over) return { ok: false, msg: '遊戲已結束' };
  s.orders ||= []; s.nextOrderId ||= 1;
  qty = Math.floor(qty);
  if (!(qty > 0)) return { ok: false, msg: '請輸入數量' };
  const x = byId(s, sid);
  if (side === 'sell' && qty > sellable(s, sid)) return { ok: false, msg: `可賣數量只有 ${fmt(sellable(s, sid))} 個（掛單中的不能重複賣）` };
  if (type === 'market') {
    const o: Order = { id: s.nextOrderId++, sid, side, type, price: 0, qty, filled: 0, amount: 0, status: 'open', day: s.day, tick: s.tick, reserve: 0 };
    const { lo, hi } = limitRange(x);
    const w = takeBook(s, o, side === 'buy' ? hi : lo, side === 'buy' ? s.cash : undefined);
    if (!w.filled) return { ok: false, msg: side === 'buy' ? '買不到：現金不夠，或漲停價以下已經沒有賣單' : '賣不掉：跌停價以上已經沒有買單' };
    o.price = Math.round(w.avg);
    s.orders.push(o);
    if (o.status === 'open') { o.status = 'cancelled'; const left = o.qty - o.filled; const m = `市價單只成交 ${fmt(o.filled)}／${fmt(o.qty)}，剩下 ${fmt(left)} 個${side === 'buy' ? '因為現金不夠或漲停價以下沒有賣單' : '因為跌停價以上沒有買單'}，已自動取消`; s.news.push({ day: s.day, tick: s.tick, kind: 'trade', text: m, ids: [sid] }); return { ok: true, msg: m, order: o }; }
    return { ok: true, msg: '', order: o };
  }
  const { lo, hi, step } = limitRange(x);
  price = Math.round(price / step) * step;
  if (price < lo || price > hi) return { ok: false, msg: `價格要在跌停 ${fmt(lo)} 到漲停 ${fmt(hi)} 之間` };
  let reserve = 0;
  if (side === 'buy') { reserve = price * qty * (1 + taxRate(s)); if (reserve > s.cash + 1e-6) return { ok: false, msg: '現金不夠（掛買單要先圈存「價格 × 數量 + 5% 稅」）' }; s.cash -= reserve; }
  if (tif === 'FOK' && walkBook(s, sid, side, qty, price).filled < qty) { if (side === 'buy') s.cash += reserve; return { ok: false, msg: `FOK：目前的掛單不夠你在 ${fmt(price)} 以${side === 'buy' ? '內買' : '上賣'}滿 ${fmt(qty)} 個，委託已取消（FOK 要嘛全部成交，要嘛全部取消）` }; }
  const o: Order = { id: s.nextOrderId++, sid, side, type, price, qty, filled: 0, amount: 0, status: 'open', day: s.day, tick: s.tick, reserve, tif };
  s.orders.push(o);
  matchNow(s, o);
  if (tif === 'IOC' && (o.status as string) === 'open') {
    const left = o.qty - o.filled; o.status = 'cancelled'; s.cash += o.reserve; o.reserve = 0;
    const m = o.filled ? `IOC：成交 ${fmt(o.filled)} 個，剩下 ${fmt(left)} 個已取消` : `IOC：沒有可以馬上成交的掛單，委託已取消`;
    s.news.push({ day: s.day, tick: s.tick, kind: 'trade', text: m, ids: [sid] });
    return { ok: true, msg: m, order: o };
  }
  const msg = o.status === 'filled' ? '委託已全部成交' : o.filled > 0 ? `委託部分成交 ${fmt(o.filled)}／${fmt(o.qty)}，其餘繼續掛單` : `委託已送出：${side === 'buy' ? '買進' : '賣出'} ${fmt(qty)} 個 @ ${fmt(price)}，等價格到了才會成交`;
  return { ok: true, msg, order: o };
}
/** 改單：可以改價、減量（跟台股一樣，不能加量） */
export function modifyOrder(s: State, id: number, price: number, qty: number): { ok: boolean; msg: string } {
  const o = (s.orders || []).find(z => z.id === id);
  if (!o || o.status !== 'open') return { ok: false, msg: '這筆委託已經成交或結束，不能改單' };
  const x = byId(s, o.sid); const { lo, hi, step } = limitRange(x);
  price = Math.round(price / step) * step;
  if (price < lo || price > hi) return { ok: false, msg: `價格要在跌停 ${fmt(lo)} 到漲停 ${fmt(hi)} 之間` };
  const rem = o.qty - o.filled; qty = Math.floor(qty);
  if (!(qty > 0)) return { ok: false, msg: '數量至少 1 個；不要了請直接刪單' };
  if (qty > rem) return { ok: false, msg: `只能減量不能加量（剩下 ${fmt(rem)} 個）。要加量請另外下一張單` };
  if (o.side === 'buy') {
    const need = price * qty * (1 + taxRate(s));
    if (need - o.reserve > s.cash + 1e-6) return { ok: false, msg: '現金不夠圈存新的價格' };
    s.cash -= need - o.reserve; o.reserve = need;
  }
  const changed = price !== o.price || qty !== rem;
  o.price = price; o.qty = o.filled + qty; o.day = s.day; o.tick = s.tick;
  if (!changed) return { ok: false, msg: '價格和數量都沒有變' };
  const f0 = o.filled;
  matchNow(s, o);
  return { ok: true, msg: (o.status as string) === 'filled' ? '改單後全部成交' : o.filled > f0 ? `改單後部分成交 ${fmt(o.filled - f0)} 個，其餘繼續掛單` : `改單完成：${fmt(qty)} 個 @ ${fmt(price)}` };
}
export function addAlert(s: State, sid: number, dir: 'up' | 'down', price: number) {
  s.alerts ||= []; s.nextAlertId ||= 1;
  const x = byId(s, sid);
  if (!(price > 0)) return { ok: false, msg: '請輸入價格' };
  if (dir === 'up' ? x.p >= price : x.p <= price) return { ok: false, msg: `現價 ${fmt(x.p)} 已經${dir === 'up' ? '高於' : '低於'}這個價格了` };
  s.alerts.push({ id: s.nextAlertId++, sid, dir, price, done: false });
  return { ok: true, msg: `已設定：「${x.name}」${dir === 'up' ? '漲到 ≥' : '跌到 ≤'} ${fmt(price)} 時提醒並暫停` };
}
export function removeAlert(s: State, id: number) { s.alerts = (s.alerts || []).filter(a => a.id !== id); }
export function cancelOrder(s: State, id: number) {
  const o = (s.orders || []).find(z => z.id === id);
  if (!o || o.status !== 'open') return false;
  o.status = 'cancelled'; s.cash += o.reserve; o.reserve = 0;
  return true;
}

export function learn(s: State, key: string) {
  if (!canLearn(s, key).ok) return false;
  s.skills.push(key); s.skillPoints--; return true;
}

/* ---------- 結局與稱號 ---------- */
export function finalReport(s: State) {
  const a = assets(s);
  const pnl: Record<number, number> = { ...s.pnlById };
  for (const id in s.holdings) { const h = s.holdings[id]; pnl[+id] = (pnl[+id] || 0) + (h.qty * byId(s, +id).p - h.cost); }
  const total = Object.values(pnl).reduce((x, y) => x + y, 0);
  const byArch: Record<string, number> = {};
  for (const id in pnl) { const x = byId(s, +id); byArch[x.arch] = (byArch[x.arch] || 0) + pnl[id]; }
  let peak = s.assetsHist[0], mdd = 0;
  for (const v of s.assetsHist) { peak = Math.max(peak, v); mdd = Math.max(mdd, 1 - v / peak); }
  const titles: { key: string; name: string; desc: string }[] = [];
  if (total > 0 && (byArch.blue || 0) > total * 0.5) titles.push({ key: 'king', name: '市場板之王', desc: '大部分獲利來自熱門權值股' });
  if (total > 0 && (byArch.volatile || 0) > total * 0.5) titles.push({ key: 'gambler', name: '金碟賭徒', desc: '大部分獲利來自高波動投機股' });
  if (mdd < 0.1 && a > START_CASH) titles.push({ key: 'steady', name: '穩健商人', desc: '整局資產最大回落不到 10%' });
  // 抄底大師：在莫古莫古或殺價戰開始後 2 天內買進同一檔，最後賺錢
  const crash = s.events.filter(e => e.type === 'moogle' || e.type === 'undercut');
  const dip = crash.some(e => e.targets.some(id => s.trades.some(t => t.id === id && t.side === 'buy' && t.day >= e.day && t.day <= e.day + 2) && (pnl[id] || 0) > 0));
  if (dip) titles.push({ key: 'dip', name: '抄底大師', desc: '在崩盤事件後買進並獲利' });
  const moogle = s.events.find(e => e.type === 'moogle' && e.day < s.day);
  if (moogle && s.ending?.key !== 'bankrupt' && moogle.targets.some(id => (pnl[id] || 0) < 0)) titles.push({ key: 'moogle', name: '莫古莫古受害者', desc: '在莫古莫古事件中虧錢，但還是撐過來了' });
  const sells = s.trades.filter(t => t.side === 'sell' && t.pnl !== undefined);
  const best = sells.reduce((m, t) => (!m || t.pnl! > m.pnl! ? t : m), null as Trade | null);
  const worst = sells.reduce((m, t) => (!m || t.pnl! < m.pnl! ? t : m), null as Trade | null);
  // 本局學到的概念
  const lessons: string[] = [];
  if (s.trades.some(t => quote(s, t.id, t.side, t.qty).impact > 0.03)) lessons.push('slip');
  if (s.events.some(e => e.type === 'troll' && e.day < s.day)) lessons.push('troll');
  if (s.stocks.some(x => x.hist.slice(-s.day).some(c => c.c >= c.o * 1.0999 || c.c <= c.o * 0.9001))) lessons.push('limit');
  if (mdd > 0.15) lessons.push('drawdown');
  if ((s.tips || []).some(tp => !tp.real && tp.eday < s.day) && s.skills.includes('intel')) lessons.unshift('fake');
  lessons.push('ref');
  // 交易檢討：每筆成交貼上標籤
  const evs = s.events;
  const review = s.trades.map(t => {
    const tags: string[] = []; const ref = t.ref || t.price;
    const ev = evs.find(e => e.targets.includes(t.id) && e.type !== 'troll' && t.day >= e.day - 1 && t.day <= e.day + 1);
    if (t.side === 'buy') {
      if (t.price >= ref * 1.08) tags.push('追高（買在漲停附近）');
      if (ev && ['recipe', 'primal', 'festival'].includes(ev.type)) tags.push(t.day < ev.day ? '提前佈局 👍' : '消息公布後才追');
      if (ev && ['moogle', 'undercut'].includes(ev.type) && t.day >= ev.day) tags.push('接刀（利空後買進）');
    } else {
      if (t.price <= ref * 0.92) tags.push('殺低（賣在跌停附近）');
      if ((t.pnl || 0) < 0) tags.push('停損');
      if ((t.pnl || 0) > 0) tags.push('獲利了結');
      if (ev && ev.type === 'moogle' && t.day <= ev.day) tags.push('利空前出場 👍');
    }
    return { ...t, name: byId(s, t.id).name, tags };
  });
  const tagCount: Record<string, number> = {};
  for (const r of review) for (const g of r.tags) tagCount[g] = (tagCount[g] || 0) + 1;
  return { assets: a, total, ret: a / START_CASH - 1, mdd, titles, best, worst, lessons: [...new Set(lessons)].slice(0, 3), review, tagCount };
}

export function fmt(n: number, d = 0) {
  if (n == null || !isFinite(n)) return '—';
  return Number(n).toLocaleString('zh-TW', { minimumFractionDigits: d, maximumFractionDigits: d });
}
export function stockOf(s: State, id: number) { return byId(s, id); }
export function marketIndex(s: State) {
  let num = 0, den = 0;
  for (const x of s.stocks) { const w = x.anchor * x.vel; num += w * x.p / x.anchor; den += w; }
  return (num / den) * 1000;
}
export function marketIndexRef(s: State) {
  let num = 0, den = 0;
  for (const x of s.stocks) { const w = x.anchor * x.vel; num += w * x.ref / x.anchor; den += w; }
  return (num / den) * 1000;
}
