import { newGame, step, placeOrder, maxMarketBuy, assets, learn, State, CITIES, sellTaxOf, setCity } from '../src/engine/engine';
const trade = (s: State, id: number, side: 'buy' | 'sell', q: number) => placeOrder(s, id, side, 'market', 0, q);
const maxBuy = (s: State, id: number) => maxMarketBuy(s, id);
// from '../src/engine/engine';
type Strat = (s: State) => void;
const POS = ['recipe', 'primal', 'festival'];
function runDay(s: State, f: Strat) { const d = s.day; setCity(s, CITIES.reduce((a, c) => (sellTaxOf(s, c.key) < sellTaxOf(s, a.key) ? c : a)).key); if (s.tick === 0 && s.announcedDay !== d) { step(s); s.pending = []; } f(s); while (s.day === d && !s.over) { step(s); s.pending = []; } }
function play(seed: number, f: Strat, skills: string[] = []) {
  const s = newGame(seed, (process.argv[3] || 'normal') as any);
  let guard = 0;
  while (!s.over && guard++ < 1000) { for (const k of skills) if (s.skillPoints > 0 && !s.skills.includes(k)) learn(s, k); runDay(s, f); }
  return s;
}
const sellAll = (s: State, id: number) => { const h = s.holdings[id]; if (h) trade(s, id, 'sell', h.qty); };
const S: Record<string, Strat> = {
  cash: () => {},
  hold: s => { if (s.day === 0 && !Object.keys(s.holdings).length) { const per = s.cash / s.stocks.length; for (const x of s.stocks) { const q = Math.floor(per / x.p / 1.06); if (q > 0) trade(s, x.id, 'buy', q); } } },
  random: s => { const r = Math.random; if (r() < 0.5) { const x = s.stocks[Math.floor(r() * 30)]; const q = Math.floor(maxBuy(s, x.id) * 0.3); if (q > 0) trade(s, x.id, 'buy', q); } for (const id in s.holdings) if (r() < 0.3) sellAll(s, +id); },
  momentum: s => { for (const id in s.holdings) { const x = s.stocks.find(z => z.id === +id)!; if (x.p < x.hist[x.hist.length - 1].o) sellAll(s, +id); }
    const top = [...s.stocks].sort((a, b) => (b.p / b.hist[b.hist.length - 1].o) - (a.p / a.hist[a.hist.length - 1].o)).slice(0, 3);
    for (const x of top) { const q = Math.floor(maxBuy(s, x.id) / 3); if (q > 0) trade(s, x.id, 'buy', q); } },
  dip: s => { for (const id in s.holdings) { const x = s.stocks.find(z => z.id === +id)!; const h = s.holdings[id]; if (x.p * h.qty > h.cost * 1.05 || x.p * h.qty < h.cost * 0.85) sellAll(s, +id); }
    const low = [...s.stocks].sort((a, b) => (a.p / a.anchor) - (b.p / b.anchor)).slice(0, 3);
    for (const x of low) { const q = Math.floor(maxBuy(s, x.id) / 3); if (q > 0) trade(s, x.id, 'buy', q); } },
  // 順勢：3 天漲超過 5% 就買，從持有後高點回落 6% 就賣
  trend: s => { for (const id in s.holdings) { const x = s.stocks.find(z => z.id === +id)!; const hi = Math.max(...x.hist.slice(-5).map(c => c.h)); if (x.p < hi * 0.94) sellAll(s, +id); }
    const cand = s.stocks.filter(x => x.hist.length >= 3 && x.p / x.hist[x.hist.length - 3].o > 1.05 && !s.holdings[x.id]).sort((a, b) => b.vel * b.p - a.vel * a.p).slice(0, 2);
    for (const x of cand) { const q = Math.floor(maxBuy(s, x.id) / 3); if (q > 0) trade(s, x.id, 'buy', q); } },
  // 看到事件公告才反應（沒有情報技能）
  react: s => { const today = s.events.filter(e => e.day === s.day);
    for (const e of s.events) if (POS.includes(e.type) && s.day >= e.day + 2) for (const id of e.targets) sellAll(s, id);
    for (const e of today) { if (e.type === 'moogle' || e.type === 'undercut') for (const id of e.targets) sellAll(s, id);
      if (POS.includes(e.type)) for (const id of e.targets.slice(0, 3)) { const q = Math.floor(maxBuy(s, id) / 2); if (q > 0) trade(s, id, 'buy', q); } } },
  // 情報網：照內線消息前一天進場（消息約 3 成是假的；學了查證就只信真的）
  intel: s => {
    for (const tp of s.tips || []) {
      const happened = s.events.some(e => e.day === tp.eday && e.type === tp.type);
      if (POS.includes(tp.type) && (s.day === tp.eday + 2 || (s.day === tp.eday && !happened))) for (const id of tp.targets) sellAll(s, id);
    }
    if (!s.skills.includes('intel')) return;
    for (const tp of (s.tips || []).filter(tp => tp.eday === s.day + 1)) {
      if (s.skills.includes('verify') && !tp.real) continue;
      if (tp.type === 'moogle' || tp.type === 'undercut') for (const id of tp.targets) sellAll(s, id);
      if (POS.includes(tp.type)) for (const id of tp.targets.slice(0, 3)) { const q = Math.floor(maxBuy(s, id) / 2); if (q > 0) trade(s, id, 'buy', q); }
    }
  },
};
const N = +(process.argv[2] || 300);
for (const [k, f] of [...Object.entries(S), ['verify', S.intel] as [string, Strat]]) {
  let pass = 0, tyc = 0; const fin: number[] = []; const fail: Record<number, number> = {};
  for (let i = 0; i < N; i++) { const s = play(1000 + i, k === 'verify' ? S.intel : f, k === 'intel' ? ['intel', 'tax', 'whale'] : k === 'verify' ? ['intel', 'tax', 'verify', 'whale'] : ['tax', 'whale']); const a = assets(s); fin.push(a);
    if (s.ending?.key !== 'bankrupt') pass++; else fail[s.ending.failedDay!] = (fail[s.ending.failedDay!] || 0) + 1; if (s.ending?.key === 'tycoon') tyc++; }
  fin.sort((a, b) => a - b);
  console.log(k.padEnd(9), '過關', (pass / N * 100).toFixed(0) + '%', '大富豪', (tyc / N * 100).toFixed(0) + '%', '資產中位', Math.round(fin[N >> 1]).toLocaleString(), '失敗日', JSON.stringify(fail));
}
