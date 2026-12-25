import test from 'node:test';
import assert from 'node:assert/strict';
import { solver } from '../src/solver.js';
import { thinker } from '../src/thinker.js';
import { newGame, move, slide } from '../src/game.js';
const best = solver(), cellsOf = (s) => { const c = Array(16).fill(0); for (const t of s.tiles) c[t.r * 4 + t.c] = t.value; return c; };
const state = (c) => ({ tiles: c.flatMap((value, i) => (value ? [{ id: i + 1, value, r: i >> 2, c: i & 3 }] : [])) });

test('どんな盤面でも、動かせる向きだけを選ぶ（131072まで）', () => {
  for (let i = 0; i < 3000; i++) { const top = 2 + Math.floor(Math.random() * 16), c = Array.from({ length: 16 }, () => (Math.random() < 0.15 ? 0 : 2 ** (1 + Math.floor(Math.random() * top))));
    const can = ['left', 'right', 'up', 'down'].filter((d) => slide(state(c), d).moved), { dir } = best(c, { work: 300 }); if (can.length) assert.ok(can.includes(dir), c.join()); else assert.equal(dir, null); }
});
test('大きな2枚は合わせられる', () => { for (const v of [2048, 16384, 32768, 65536]) assert.match(best([v, v, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], { work: 20000 }).dir, /left|right/); });
test('終わりまで遊ばせると、少ない量でも2048に届く', () => {
  let ok = 0; for (let g = 0; g < 4; g++) { let s = newGame(); while (!s.over) { const m = move(s, best(cellsOf(s), { work: 2000, time: 1e9 }).dir); assert.ok(m.moved); s = m.state; } if (s.tiles.some((t) => t.value >= 2048)) ok++; } assert.ok(ok >= 2, `${ok}/4`);
});
function rooms({ deaf = 0 } = {}) { const made = []; class Room { constructor(url) { this.url = url; made.push(this); const n = made.length;
    const scope = {}; this.handle = new Function('postMessage', 'let onmessage;' + Room.source + 'return onmessage;')((d) => setTimeout(() => this.onmessage({ data: d }), 1)); this.n = n; }
  postMessage(data) { if (this.n > deaf) this.handle({ data: structuredClone(data) }); } terminate() {} } return { made, Room }; }
test('別の作業場で考え、返事がなければ作り直し、それでもだめなら画面側で考える', async () => {
  const real = URL.createObjectURL; const c = [2, 2, 4, 8, ...Array(12).fill(0)];
  for (const [deaf, count] of [[0, 1], [1, 2], [9, 2]]) { const { made, Room } = rooms({ deaf }); globalThis.URL.createObjectURL = (b) => { Room.blob = b; return 'blob:x'; };
    Room.source = `const best=(${solver})();onmessage=(e)=>{const{id,cells,options}=e.data;postMessage({id,...best(cells,options)})};`;
    const think = thinker({ Room, patience: 150 }), r = await think(c, { work: 5000, time: 100 }); assert.match(r.dir, /left|right|up|down/); assert.equal(made.length, count); assert.match(await Room.blob.text(), /onmessage=/); }
  URL.createObjectURL = real; assert.match((await thinker({ Room: null })(c, { work: 1, time: 1 })).dir, /\w/);
});
