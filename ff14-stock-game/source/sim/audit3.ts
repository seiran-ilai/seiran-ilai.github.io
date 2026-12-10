import { newGame, step, DAYS } from '../src/engine/engine';
const N = 500; const typeCount: Record<string, number[]> = {}; const dayHist: number[] = Array(31).fill(0);
let overlap = 0, overlapPairs: Record<string, number> = {}, extreme = 0, games = 0, lateEv = 0, sameDayMulti = 0;
let limitRuns: Record<string, number[]> = {}; let maxMult: number[] = [];
for (let seed = 1; seed <= N; seed++) {
  const s = newGame(seed); games++;
  const tc: Record<string, number> = {}; for (const e of s.events) { tc[e.type] = (tc[e.type] || 0) + 1; dayHist[e.day]++; if (e.day >= DAYS - 4) lateEv++; }
  for (const k of ['moogle', 'recipe', 'primal', 'festival', 'undercut', 'troll']) (typeCount[k] ||= []).push(tc[k] || 0);
  // 同一檔在 10 天內被兩個事件打到
  for (let i = 0; i < s.events.length; i++) for (let j = i + 1; j < s.events.length; j++) {
    const a = s.events[i], b = s.events[j]; if (a.type === 'troll' || b.type === 'troll') continue;
    if (Math.abs(a.day - b.day) <= 10 && a.targets.some(t => b.targets.includes(t))) { overlap++; const k = [a.type, b.type].sort().join('+'); overlapPairs[k] = (overlapPairs[k] || 0) + 1; }
  }
  // 跑完一局，統計每檔最大事件倍率與事件造成的連續漲跌停
  let mx = 1; const runs: Record<number, { up: number; dn: number }> = {};
  while (s.day < DAYS && !s.over) { step(s); s.pending = []; s.over = false; if (s.tick === 0) for (const x of s.stocks) { mx = Math.max(mx, x.eventMult, 1 / Math.max(0.01, x.eventMult)); } }
  maxMult.push(mx); if (mx > 2.2) extreme++;
  for (const e of s.events) { if (e.type === 'troll') continue; const x = s.stocks.find(z => z.id === e.targets[0])!;
    const h = x.hist.slice(-DAYS); let run = 0, best = 0; for (let d = e.day; d < Math.min(h.length, e.day + 14); d++) { const c = h[d]; if (!c) break; const r = c.c / c.o; if (r >= 1.09 || r <= 0.91) { run++; best = Math.max(best, run); } else run = 0; } (limitRuns[e.type] ||= []).push(best); }
}
const avg = (a: number[]) => (a.reduce((x, y) => x + y, 0) / a.length);
console.log('每局事件數（平均／最多）', Object.entries(typeCount).map(([k, v]) => `${k} ${avg(v).toFixed(2)}／${Math.max(...v)}`).join('  '));
console.log('事件日期分布', dayHist.map((v, d) => v ? `${d}:${v}` : '').filter(Boolean).join(' '));
console.log('最後 4 天才發生的事件 / 局', (lateEv / games).toFixed(2));
console.log('同一檔 10 天內被兩個事件打到 / 局', (overlap / games).toFixed(2), JSON.stringify(overlapPairs));
console.log('事件倍率超過 2.2 倍的局比例', (extreme / games * 100).toFixed(1) + '%', '最大', Math.max(...maxMult).toFixed(2));
console.log('事件後最長連續漲跌停天數（平均／最多）', Object.entries(limitRuns).map(([k, v]) => `${k} ${avg(v).toFixed(1)}／${Math.max(...v)}`).join('  '));
