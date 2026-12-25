import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, move, slide, spawn, canMove, grid, restore, SIZE } from '../src/game.js';

const from = (rows, extra = {}) => {
  let id = 1; const tiles = [];
  rows.forEach((row, r) => row.forEach((value, c) => { if (value) tiles.push({ id: id++, value, r, c }); }));
  return { tiles, score: 0, best: 0, nextId: id, moves: 0, reached: false, over: false, ...extra };
};
const values = (s) => grid(s).map((row) => row.map((t) => t?.value ?? 0));
const Z = [0, 0, 0, 0];
const row = (r, dir) => values({ tiles: slide(from([r, Z, Z, Z]), dir).tiles })[0];
const seeded = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };

test('1行の滑りと合体', () => {
  for (const [input, left, right] of [
    [[2, 2, 2, 2], [4, 4, 0, 0], [0, 0, 4, 4]],
    [[2, 2, 2, 0], [4, 2, 0, 0], [0, 0, 2, 4]],
    [[4, 2, 2, 0], [4, 4, 0, 0], [0, 0, 4, 4]],
    [[2, 2, 4, 8], [4, 4, 8, 0], [0, 4, 4, 8]],
    [[2, 0, 0, 2], [4, 0, 0, 0], [0, 0, 0, 4]],
    [[2, 4, 2, 4], [2, 4, 2, 4], [2, 4, 2, 4]],
    [[0, 0, 0, 2], [2, 0, 0, 0], [0, 0, 0, 2]],
    [[4, 4, 8, 16], [8, 8, 16, 0], [0, 8, 8, 16]],
  ]) {
    assert.deepEqual(row(input, 'left'), left, `${input} 左`);
    assert.deepEqual(row(input, 'right'), right, `${input} 右`);
  }
});

test('上下は左右と同じ規則', () => {
  const s = from([[2, 0, 4, 0], [2, 0, 0, 0], [2, 8, 4, 0], [2, 0, 0, 0]]);
  assert.deepEqual(values({ tiles: slide(s, 'up').tiles }), [[4, 8, 8, 0], [4, 0, 0, 0], Z, Z]);
  assert.deepEqual(values({ tiles: slide(s, 'down').tiles }), [Z, Z, [4, 0, 0, 0], [4, 8, 8, 0]]);
});

test('全ての1行(12値の4乗)を、別の書き方の答えと突き合わせる', () => {
  const plain = (r) => { const a = r.filter(Boolean), out = [];
    while (a.length) { const v = a.shift(); if (a[0] === v) { a.shift(); out.push(v * 2); } else out.push(v); }
    return [...out, ...Z].slice(0, SIZE); };
  const v = [0, ...Array.from({ length: 11 }, (_, i) => 2 ** (i + 1))];
  for (const a of v) for (const b of v) for (const c of v) for (const d of v) {
    const r = [a, b, c, d];
    assert.deepEqual(row(r, 'left'), plain(r));
    assert.deepEqual(row(r, 'right'), plain([...r].reverse()).reverse());
  }
});

test('得点は合体してできた数の合計、最高得点も上がる', () => {
  const r = move(from([[2, 2, 4, 4], Z, Z, Z], { score: 10, best: 11 }), 'left', seeded(1));
  assert.equal(r.state.score, 22); assert.equal(r.state.best, 22);
  assert.equal(move(from([[2, 2, 0, 0], Z, Z, Z], { best: 99 }), 'left', seeded(1)).state.best, 99);
});

test('動けない向きは1手に数えず、タイルも増えない', () => {
  const s = from([[2, 4, 0, 0], Z, Z, Z]), r = move(s, 'left', seeded(1));
  assert.equal(r.moved, false); assert.equal(r.state, s); assert.equal(r.spawned, null);
});

test('合体では先にいたタイルが残り、行き先が分かる', () => {
  const { tiles, merges } = slide(from([[0, 2, 0, 2], Z, Z, Z]), 'left');
  assert.deepEqual(merges, [{ gone: 2, into: 1, r: 0, c: 0, value: 4 }]);
  assert.deepEqual(tiles, [{ id: 1, value: 4, r: 0, c: 0 }]);
});

test('終了の判定', () => {
  const full = [[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2]];
  assert.equal(canMove(from(full)), false);
  assert.equal(canMove(from([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 4]])), true);
  assert.equal(canMove(from([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 8], [4, 2, 4, 8]])), true);
  assert.equal(move(from([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2]], { over: true }), 'up').moved, false);
  // 最後の1マスが埋まって動けなくなる
  const r = move(from([[0, 8, 16, 32], [2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4]]), 'left', () => 0);
  assert.equal(r.state.tiles.length, 16); assert.equal(r.state.over, true);
});

test('2048に届いたことは一度だけ知らせ、その後も続けられる', () => {
  const r = move(from([[1024, 1024, 0, 0], Z, Z, Z]), 'left', seeded(3));
  assert.equal(r.justReached, true);
  const dir = ['right', 'down'].find((d) => move(r.state, d, seeded(4)).moved);
  const n = move(r.state, dir, seeded(4));
  assert.equal(n.moved, true); assert.equal(n.justReached, false);
});

test('新しいタイルは空きマスに均等に、4は約1割', () => {
  const rng = seeded(7), s = from([[2, 2, 2, 2], [2, 0, 2, 2], [2, 2, 0, 2], [2, 2, 2, 0]]), at = {}; let four = 0;
  const n = 30000;
  for (let i = 0; i < n; i++) { const { tile } = spawn(s, rng); at[`${tile.r}${tile.c}`] = (at[`${tile.r}${tile.c}`] || 0) + 1; four += tile.value === 4; }
  assert.deepEqual(Object.keys(at).sort(), ['11', '22', '33']);
  for (const k in at) assert.ok(Math.abs(at[k] / n - 1 / 3) < 0.02);
  assert.ok(Math.abs(four / n - 0.1) < 0.01);
});

test('でたらめに2000ゲーム遊んでも盤面が壊れない', () => {
  const rng = seeded(2048), dirs = ['up', 'down', 'left', 'right'];
  for (let g = 0; g < 2000; g++) {
    let s = newGame({ rng });
    assert.equal(s.tiles.length, 2);
    while (!s.over) {
      const before = s, copy = JSON.stringify(s), sum = s.tiles.reduce((a, t) => a + t.value, 0);
      const r = move(s, dirs[Math.floor(rng() * 4)], rng);
      assert.equal(JSON.stringify(before), copy, '元の盤面が書き換わった');
      if (!r.moved) continue;
      s = r.state;
      assert.equal(s.tiles.reduce((a, t) => a + t.value, 0), sum + r.spawned.value);
      assert.equal(new Set(s.tiles.map((t) => t.r * 4 + t.c)).size, s.tiles.length);
      assert.equal(new Set(s.tiles.map((t) => t.id)).size, s.tiles.length);
    }
    assert.ok(dirs.every((d) => !slide(s, d).moved), '終了なのに動ける');
  }
});

test('保存して読み戻すと同じ、壊れた保存は捨てる', () => {
  const s = move(newGame({ rng: seeded(5) }), 'left', seeded(6)).state;
  assert.deepEqual(restore(JSON.parse(JSON.stringify(s))), s);
  const bad = (f) => { const c = JSON.parse(JSON.stringify(s)); f(c); return restore(c); };
  assert.equal(restore(null), null); assert.equal(restore({}), null);
  assert.equal(bad((c) => { c.tiles[0].value = 3; }), null);
  assert.equal(bad((c) => { c.tiles[0].r = 4; }), null);
  assert.equal(bad((c) => { c.tiles[1].r = c.tiles[0].r; c.tiles[1].c = c.tiles[0].c; }), null);
  assert.equal(bad((c) => { c.score = '1'; }), null);
});
