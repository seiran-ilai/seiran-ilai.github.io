import { newGame, step } from '../src/engine/engine';
let runsUp = 0, runsDn = 0, stockDays = 0; const endR: number[] = []; let maxDn = 0;
for (let seed = 1; seed <= 300; seed++) {
  const s = newGame(seed); const bad = new Set<number>(); s.events.forEach(e => { if (e.type !== 'troll') e.targets.forEach(i => bad.add(i)); });
  while (s.day < 30 && !s.over) { step(s); s.pending = []; s.over = false; }
  for (const x of s.stocks) { if (bad.has(x.id)) continue; const h = x.hist.slice(-30); stockDays += h.length; endR.push(x.p / x.anchor);
    let u = 0, d = 0; for (const c of h) { const r = c.c / c.o; if (r >= 1.08) { u++; if (u === 3) runsUp++; } else u = 0; if (r <= 0.92) { d++; if (d === 3) runsDn++; maxDn = Math.max(maxDn, d); } else d = 0; } }
}
endR.sort((a, b) => a - b); const q = (p: number) => endR[Math.floor(endR.length * p)].toFixed(2);
console.log('沒事件的股票：連 3 天大漲(≥8%)次數/千股日', (runsUp / stockDays * 1000).toFixed(2), '連 3 天大跌', (runsDn / stockDays * 1000).toFixed(2), '最長連跌', maxDn);
console.log('第 30 天 價格/基準 p5', q(.05), 'p25', q(.25), 'p50', q(.5), 'p75', q(.75), 'p95', q(.95));
