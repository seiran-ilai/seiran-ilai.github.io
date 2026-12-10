import { newGame, step } from '../src/engine/engine';
const types = ['moogle', 'recipe', 'primal', 'festival', 'undercut', 'troll'];
const D = 16; const paths: Record<string, number[][]> = {}; for (const t of types) paths[t] = [];
const ratios: Record<number, number[]> = { 0: [], 10: [], 20: [], 29: [] };
const ratiosNoEv: Record<number, number[]> = { 0: [], 10: [], 20: [], 29: [] };
for (let seed = 1; seed <= 300; seed++) {
  const s = newGame(seed);
  const evTargets = new Set<number>(); for (const e of s.events) if (e.type !== 'troll') e.targets.forEach(i => evTargets.add(i));
  const track = s.events.map(e => ({ e, id: e.targets[0], base: 0, path: [] as number[] }));
  while (s.day < 30 && !s.over) {
    if (s.tick === 0 && s.announcedDay !== s.day) {
      for (const tr of track) { const x = s.stocks.find(z => z.id === tr.id)!; const rel = s.day - tr.e.day; if (rel === -2) tr.base = x.p; if (tr.base && rel >= -2 && rel < D) tr.path[rel + 2] = x.p / tr.base; }
      if (ratios[s.day]) for (const x of s.stocks) { ratios[s.day].push(x.p / x.anchor); if (!evTargets.has(x.id)) ratiosNoEv[s.day].push(x.p / x.anchor); }
    }
    step(s); s.pending = []; s.over = false;
  }
  for (const tr of track) if (tr.path.length >= D) paths[tr.e.type].push(tr.path);
}
const pct = (a: number[], q: number) => { const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length * q)]; };
console.log('事件後開盤價（相對事件前 2 天）：天數 -2..+13');
for (const t of types) { const P = paths[t]; if (!P.length) continue; const avg = Array.from({ length: D + 2 }, (_, i) => P.reduce((a, p) => a + (p[i] || 1), 0) / P.length);
  console.log(t.padEnd(9), avg.slice(0, D + 2).map(v => ((v - 1) * 100).toFixed(0).padStart(4)).join(''), ' n=' + P.length); }
console.log('\n價格／遊戲內基準價 的分布（全部股票）');
for (const d of [0, 10, 20, 29]) console.log('第' + d + '天', 'p10', pct(ratios[d], .1).toFixed(2), 'p50', pct(ratios[d], .5).toFixed(2), 'p90', pct(ratios[d], .9).toFixed(2), '| 沒事件的股票 p10', pct(ratiosNoEv[d], .1).toFixed(2), 'p90', pct(ratiosNoEv[d], .9).toFixed(2));
