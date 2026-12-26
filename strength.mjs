// おすすめの手だけで最後まで遊ばせて、強さを測る。 例: node strength.mjs 100 5000 600 （局数、1手の考える量、秒数）。学んだ表 table.gz を使う
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { solver } from './src/solver.js';
import { newGame, move } from './src/game.js';

function random(seed) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const cellsOf = (s) => { const c = Array(16).fill(0); for (const t of s.tiles) c[t.r * 4 + t.c] = t.value; return c; };

if (isMainThread) {
  const table = gunzipSync(readFileSync(new URL('table.gz', import.meta.url))), all = new Uint8Array(new SharedArrayBuffer(table.length)); all.set(table);
  const [games = 40, work = 300000, seconds = 55, first = 1] = process.argv.slice(2);
  const threads = Math.min(availableParallelism(), +games), done = [], started = Date.now(); let next = +first, open = 0, slow = [];
  const end = () => {
    const n = done.length, tops = done.map((d) => d.top), moves = done.reduce((a, d) => a + d.moves, 0), ms = done.reduce((a, d) => a + d.ms, 0);
    const s = done.map((d) => d.score).sort((a, b) => a - b);
    console.log(`${n}局（途中${open}局）、読む量${work}、1手平均${(ms / moves).toFixed(1)}ms、遅いほう1%${Math.max(...done.map((d) => d.slow)).toFixed(0)}ms、読みの深さ平均${(done.reduce((a, d) => a + d.depth, 0) / moves).toFixed(1)}、得点の平均${Math.round(s.reduce((a, b) => a + b, 0) / n)}、中央${s[n >> 1]}`);
    for (const goal of [1024, 2048, 4096, 8192, 16384, 32768, 65536]) console.log(`  ${goal}以上 ${tops.filter((t) => t >= goal).length}/${n}`);
    process.exit(0);
  };
  for (let i = 0; i < threads; i++) {
    const w = new Worker(new URL(import.meta.url), { workerData: { work: +work, all } });
    const go = () => { if (next < +first + +games && (Date.now() - started) / 1000 < +seconds) { open++; w.postMessage(next++); } else if (!open) end(); };
    w.on('message', (d) => { open--; done.push(d); go(); }); go();
  }
  setTimeout(() => done.length && end(), +seconds * 1000);
} else {
  const { all } = workerData, BOOK = 262144, best = solver({ book: new Float32Array(all.slice(0, BOOK).buffer), codes: all.subarray(BOOK) });
  parentPort.on('message', (seed) => {
    const rng = random(seed * 7919); let s = newGame({ rng }), ms = 0, depth = 0; const times = [];
    while (!s.over) { const t = performance.now(), r = best(cellsOf(s), { work: workerData.work, time: 1e9 }); const d = performance.now() - t; ms += d; times.push(d); depth += r.depth;
      const m = move(s, r.dir, rng); if (!m.moved) throw new Error('動かせない向きを選んだ'); s = m.state; }
    times.sort((a, b) => a - b);
    parentPort.postMessage({ top: Math.max(...s.tiles.map((t) => t.value)), score: s.score, moves: s.moves, ms, depth, slow: times[Math.floor(times.length * 0.99)] });
  });
}
