import test from 'node:test';
import assert from 'node:assert/strict';
import { solver } from '../src/solver.js';
import { thinker } from '../src/thinker.js';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { newGame, move, slide } from '../src/game.js';
const best = solver(), cellsOf = (s) => { const c = Array(16).fill(0); for (const t of s.tiles) c[t.r * 4 + t.c] = t.value; return c; };
const state = (c) => ({ tiles: c.flatMap((value, i) => (value ? [{ id: i + 1, value, r: i >> 2, c: i & 3 }] : [])) });

test('どんな盤面でも、動かせる向きだけを選ぶ（131072まで）', () => {
  for (let i = 0; i < 20000; i++) { const top = 2 + Math.floor(Math.random() * 16), c = Array.from({ length: 16 }, () => (Math.random() < 0.15 ? 0 : 2 ** (1 + Math.floor(Math.random() * top))));
    const can = ['left', 'right', 'up', 'down'].filter((d) => slide(state(c), d).moved), { dir } = best(c, { work: 300 }); if (can.length) assert.ok(can.includes(dir), c.join()); else assert.equal(dir, null); }
});
test('大きな2枚は合わせられる', () => { for (const v of [2048, 16384, 32768, 65536]) assert.match(best([v, v, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], { work: 20000 }).dir, /left|right/); });
test('終わりまで遊ばせると、少ない量でも2048に届く', () => {
  let ok = 0; for (let g = 0; g < 4; g++) { let s = newGame(); while (!s.over) { const m = move(s, best(cellsOf(s), { work: 2000, time: 1e9 }).dir); assert.ok(m.moved); s = m.state; } if (s.tiles.some((t) => t.value >= 2048)) ok++; } assert.ok(ok >= 2, `${ok}/4`);
});
// 作業場のまね。渡された中身をそのまま動かす。deaf番目までの作業場は返事をしない
function rooms({ deaf = 0, fetch, caches } = {}) {
  const made = [], RealBlob = Blob; let source = '';
  const undo = () => { globalThis.Blob = RealBlob; URL.createObjectURL = real; }, real = URL.createObjectURL;
  globalThis.Blob = class extends RealBlob { constructor(parts, o) { super(parts, o); if (o?.type === 'text/javascript') source = parts.join(''); } }; URL.createObjectURL = () => 'blob:x';
  class Room { constructor() { made.push(this); this.n = made.length; this.asked = [];
      this.handle = new Function('postMessage', 'caches', 'fetch', `let onmessage;${source};return (e)=>onmessage(e);`)((d) => setTimeout(() => this.onmessage({ data: d }), 1), caches, fetch); }
    postMessage(data) { this.asked.push(data); if (this.n > deaf) this.handle({ data: structuredClone(data) }); } terminate() {} }
  return { made, Room, undo };
}
const row = [2, 2, 4, 8, ...Array(12).fill(0)];
test('別の作業場で考え、返事がなければ作り直し、それでもだめなら画面側で考える', async () => {
  for (const [deaf, count] of [[0, 1], [1, 2], [9, 2]]) { const r = rooms({ deaf }), think = thinker({ Room: r.Room, patience: 150 }), a = await think(row, { work: 5000, time: 100 }); assert.match(a.dir, /left|right|up|down/); assert.equal(r.made.length, count); r.undo(); }
  assert.match((await thinker({ Room: null })(row, { work: 1, time: 1 })).dir, /\w/);
});
const gz = readFileSync(new URL('../table.gz', import.meta.url));
function fakeCaches() { const all = new Map(); return { all, open: async (n) => { if (!all.has(n)) all.set(n, new Map()); const m = all.get(n); return { match: async (u) => m.get(u)?.clone(), put: async (u, r) => { m.set(u, r); } }; }, keys: async () => [...all.keys()], delete: async (n) => all.delete(n) }; }
const learn = (think, url) => new Promise((ok) => { const seen = []; think.learn({ url, size: gz.length, store: 'baibai-table-' }, (t) => { seen.push(t); if (t.learned !== undefined) ok(seen); }); });
test('学んだ表を取り込み、2回目からは電波なしで使え、古い表は消え、失敗しても考え続ける', async () => {
  const caches = fakeCaches(); caches.all.set('baibai-table-old', new Map()); caches.all.set('sliding-numbers-x', new Map()); let calls = 0;
  const a = rooms({ caches, fetch: async () => { calls++; let at = 0; return new Response(new ReadableStream({ pull(c) { if (at >= gz.length) c.close(); else c.enqueue(new Uint8Array(gz.subarray(at, at += 1 << 20))); } })); } }), first = thinker({ Room: a.Room }), early = first(row, { work: 2000, time: 1000 }), seen = await learn(first, 'https://h.test/t1.bin');
  assert.ok((await early).dir); assert.equal(seen.at(-1).learned, true); assert.ok(seen.length > 5); assert.deepEqual([...caches.all.keys()].sort(), ['baibai-table-https://h.test/t1.bin', 'sliding-numbers-x']); assert.match((await first(row, { work: 2000, time: 1000 })).dir, /left|right|up|down/); a.undo();
  const b = rooms({ caches, fetch: async () => { throw new Error('offline'); } }), again = thinker({ Room: b.Room }); assert.equal((await learn(again, 'https://h.test/t1.bin')).at(-1).learned, true);
  assert.equal((await learn(thinker({ Room: b.Room }), 'https://h.test/t2.bin')).at(-1).learned, false); assert.equal(calls, 1); assert.deepEqual([...caches.all.keys()].filter((k) => /t2/.test(k)), [], '失敗したら空の控えを残さない'); b.undo();
});
test('学んだ表なら、ごく少ない読みでも8192に届く', () => {
  const all = gunzipSync(gz), BOOK = 256 * 1024, best = solver({ book: new Float32Array(all.buffer.slice(all.byteOffset, all.byteOffset + BOOK)), codes: all.subarray(BOOK) }); assert.equal(all.length, BOOK + 2 ** 28); let ok = 0;
  for (let i = 0; i < 500; i++) { const c = Array.from({ length: 16 }, () => (Math.random() < 0.15 ? 0 : 2 ** (1 + Math.floor(Math.random() * 17)))), can = ['left', 'right', 'up', 'down'].filter((d) => slide(state(c), d).moved), { dir } = best(c, { work: 50 }); if (can.length) assert.ok(can.includes(dir)); else assert.equal(dir, null); }
  for (let g = 0; g < 6; g++) { let s = newGame(); while (!s.over) s = move(s, best(cellsOf(s), { work: 60, time: 1e9 }).dir).state; if (s.tiles.some((t) => t.value >= 8192)) ok++; } assert.ok(ok >= 3, `${ok}/6`);
});
test('32768ができたあとも、その下を積み上げていく', () => {
  // 32768と16384のある盤から、少ない読みでも合計を伸ばせる（前の版はここで止まっていた）
  const all = gunzipSync(gz), BOOK = 256 * 1024, best = solver({ book: new Float32Array(all.buffer.slice(all.byteOffset, all.byteOffset + BOOK)), codes: all.subarray(BOOK) });
  let ok = 0; for (let g = 0; g < 8; g++) { let s = { ...newGame(), ...state([32768, 16384, 2048, 1024, 64, 128, 256, 512, 32, 16, 8, 4, 0, 0, 2, 0]) }; s.nextId = 100;
    while (!s.over) { s = move(s, best(cellsOf(s), { work: 300, time: 1e9 }).dir).state; if (s.tiles.some((t) => t.value === 8192)) { ok++; break; } } }
  assert.ok(ok >= 3, `${ok}/8`);
});
