import test from 'node:test';
import assert from 'node:assert/strict';
import { direction, swipeTracker } from '../src/swipe.js';
import { meter, addGap, addIdle, addReaction, summary, percentile, restoreMeter } from '../src/meter.js';

test('向きの判定', () => {
  assert.equal(direction(30, 2), 'right'); assert.equal(direction(-30, 2), 'left');
  assert.equal(direction(1, 30), 'down'); assert.equal(direction(1, -30), 'up');
  assert.equal(direction(10, 0), null);
  assert.equal(direction(22, 20), null, '斜めは少し待つ');
  assert.equal(direction(45, 40), 'right', '大きく動けば決める');
  assert.equal(direction(12, 3, { released: true }), 'right', '短いはじき');
  assert.equal(direction(6, 3, { released: true }), null, 'ただのタップ');
});

test('指1本で1手だけ、離す前に決まる', () => {
  const got = [], ends = [];
  const t = swipeTracker({ onSwipe: (d) => got.push(d), onEnd: (e) => ends.push(e) });
  const p = (clientX, clientY, pointerId = 1) => ({ clientX, clientY, pointerId });
  t.down(p(100, 100)); t.move(p(110, 100)); assert.deepEqual(got, []);
  t.move(p(120, 100)); assert.deepEqual(got, ['right']);
  t.move(p(300, 100)); t.up(p(300, 100)); assert.deepEqual(got, ['right']);
  // 2本の指が重なっても両方数える
  t.down(p(0, 0, 1)); t.down(p(200, 200, 2)); t.move(p(0, 40, 1)); t.move(p(160, 200, 2)); t.up(p(0, 40, 1)); t.up(p(160, 200, 2));
  assert.deepEqual(got, ['right', 'down', 'left']);
  t.down(p(5, 5)); t.up(p(6, 5)); assert.equal(ends.length, 3, 'タップは数えない');
  t.down(p(5, 5)); t.cancel(p(8, 5)); assert.deepEqual(ends, ['fired', 'fired', 'fired', 'cancelled']);
});

const run = (idle, gaps) => { const m = meter(); for (let i = 0; i < 12; i++) addIdle(m, idle); gaps.forEach((g) => addGap(m, g)); return m; };
const many = (n, ms) => Array(n).fill(ms);

test('コマ落ちは上限に対して数える', () => {
  const m = run(16.7, [...many(99, 16.7), 33.4]), s = summary(m);
  assert.equal(s.cap, 60); assert.equal(m.dropped, 1); assert.equal(s.smoothOk, true);
  const fast = summary(run(8.3, many(100, 8.3))); assert.equal(fast.cap, 120); assert.equal(fast.dropRate, 0); assert.equal(fast.smoothOk, true);
  assert.equal(percentile([5, 1, 9], 0.5), 5); assert.equal(percentile([], 0.5), null);
});

test('上限が30のときは落ちたことにせず、合否も決めない', () => {
  const m = run(33.3, many(100, 33.3)); addReaction(m, 71); const s = summary(m);
  assert.equal(s.cap, 30); assert.equal(s.dropRate, 0); assert.equal(s.limited, true); assert.equal(s.smoothOk, null); assert.equal(s.reactionOk, null);
  assert.equal(run(33.3, [...many(10, 33.3), 66.6]).dropped, 1, '30の中で本当に落ちた分は数える');
});

test('上限は60なのに30でしか動かなければ、本当のコマ落ちになる', () => {
  const s = summary(run(16.7, many(100, 33.3))); assert.equal(s.cap, 60); assert.equal(s.dropRate, 0.5); assert.equal(s.smoothOk, false);
});

test('上限が分かる前のコマは取っておいて、あとで数える', () => {
  const m = meter(); many(20, 33.3).forEach((g) => addGap(m, g)); assert.equal(m.frames, 0); assert.equal(summary(m).smoothOk, null);
  many(6, 33.3).forEach((g) => addIdle(m, g)); assert.equal(m.frames, 20); assert.equal(m.dropped, 0); assert.equal(m.held.length, 0);
});

test('計測の読み戻しでは上限を測り直す', () => {
  const m = run(16.7, many(5, 16.7)), back = restoreMeter(JSON.parse(JSON.stringify(m)));
  assert.equal(back.frames, 5); assert.equal(summary(back).cap, null); assert.equal(restoreMeter({ ...m, gaps: ['x'] }), null); assert.equal(restoreMeter(null), null);
});
