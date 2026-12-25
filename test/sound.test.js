import test from 'node:test';
import assert from 'node:assert/strict';
import { pluck, slip, pitch, stepOf, notes, sound, RATE } from '../src/sound.js';
import { fakeAudio } from './fake-audio.js';
const peak = (a) => a.reduce((m, x) => Math.max(m, Math.abs(x)), 0), rms = (a) => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length);
const strength = (a, f) => { let re = 0, im = 0; for (let i = 0; i < a.length; i++) { re += a[i] * Math.cos(2 * Math.PI * f * i / RATE); im += a[i] * Math.sin(2 * Math.PI * f * i / RATE); } return Math.hypot(re, im); };

test('合体の音は、割れず、ぷつっと鳴らず、狙った高さになる', () => {
  for (let s = 0; s <= 12; s++) { const f = pitch(s), a = pluck(f);
    assert.ok(peak(a) > 0.4 && peak(a) <= 0.95, `${s} ${peak(a)}`); assert.ok(Math.abs(a[0]) < 0.01 && Math.abs(a.at(-1)) < 0.001);
    assert.ok(strength(a, f) > 3 * strength(a, f * 1.12) && strength(a, f) > 3 * strength(a, f / 1.12), `高さ ${s}`); }
});
test('数が大きいほど高い音になり、すべてスマホの小さなスピーカーで出る高さ', () => {
  const f = [4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096].map((v) => pitch(stepOf(v)));
  f.reduce((a, b) => { assert.ok(b > a); return b; }); assert.ok(f[0] >= 350 && f.at(-1) <= 2000);
});
test('滑る音は合体の音よりずっと小さく、滑らかに始まって終わる', () => {
  for (let k = 0; k < 4; k++) { const a = slip(k); assert.ok(peak(a) <= 1); assert.ok(Math.abs(a[0]) < 1e-3 && Math.abs(a.at(-1)) < 1e-3); assert.ok(a.length / RATE < 0.1);
    const quiet = 20 * Math.log10(0.045 * rms(a) / (0.42 * rms(pluck(pitch(2), 0.1)))); assert.ok(quiet < -14, `${quiet.toFixed(1)}dB`); assert.ok(quiet > -34, `${quiet.toFixed(1)}dB`); }
  assert.notDeepEqual(slip(0), slip(1));
});
test('同時に合体すると上の音へ重なり、2048では特別な並びになる', () => {
  assert.deepEqual(notes([8]).map((n) => n.step), [1]); assert.deepEqual(notes([4, 4]).map((n) => n.step), [0, 2]);
  const four = notes([4, 4, 4, 4]); assert.equal(new Set(four.map((n) => n.step)).size, 4); assert.ok(four.every((n, i) => !i || (n.at > four[i - 1].at && n.gain < four[i - 1].gain)));
  assert.equal(notes([2048], true).length, 6);
});

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ready = async (s) => { s.prepare(); await new Promise((r) => setTimeout(r, 250)); };

test('触れてから鳴り、ほかの音楽に重ねる設定になり、切ると鳴らない', async () => {
  const { Ctx, log } = fakeAudio(), session = { type: 'auto' }, s = sound({ AudioContext: Ctx, session }); await ready(s);
  s.play([4]); assert.equal(log.started.length, 0); assert.equal(s.locked, true); let told = 0; s.onchange = () => told++; s.wake(0); await wait(5); assert.equal(s.locked, false); assert.equal(told, 1); assert.equal(session.type, 'ambient');
  s.play([4], { meet: 0.1 }); assert.equal(log.started.length, 2); assert.ok(Math.abs(log.started[1].when - 0.09) < 1e-9);
  s.play([]); assert.equal(log.started.length, 3); s.set(false); s.play([4]); assert.equal(log.started.length, 3); s.wake(1); assert.equal(log.made[0].state, 'suspended');
});
test('速く100手続けても、鳴っている音は6つまで', async () => {
  const { Ctx, log } = fakeAudio(), s = sound({ AudioContext: Ctx, session: null }); await ready(s); s.wake(0); await null;
  for (let i = 0; i < 100; i++) s.play([4, 8]); const joins = log.started.filter((_, i) => i % 3); assert.equal(joins.length, 200); assert.ok(200 - (log.stops - 99) <= 6, `${log.stops}`);
});
test('音の時計が止まっていたら作り直す', async () => {
  const { Ctx, log } = fakeAudio(), s = sound({ AudioContext: Ctx, session: null }); await ready(s); s.wake(0); await null; s.wake(10); s.wake(500); assert.equal(log.made.length, 1);
  s.wake(1600); assert.equal(log.made.length, 2); await null; log.made[1].currentTime = 1; s.wake(1700); log.made[1].currentTime = 9; s.wake(9000); assert.equal(log.made.length, 2);
});
test('音に対応しない環境でもエラーにならない', () => { const s = sound({ AudioContext: null, session: null }); s.wake(); s.play([4]); s.rest(); });
