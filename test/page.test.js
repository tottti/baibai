// 組み上がったdist/trial/index.htmlを、画面なしの環境で実際に指の動きを送って確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM, VirtualConsole } from 'jsdom';
import { fakeAudio } from './fake-audio.js';

const html = readFileSync(new URL('../dist/trial/index.html', import.meta.url), 'utf8')
  .replace(/<script type="module">([\s\S]*?)<\/script>/, (_, js) => `<script>(()=>{${js}})()</script>`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function open({ saved, measured, reduce = false, random, audio, prefs, auto } = {}) {
  const errors = [], virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (e) => errors.push(e));
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.test/', virtualConsole,
    beforeParse(w) {
      w.matchMedia = () => ({ matches: reduce });
      if (saved) w.localStorage.setItem('app2048.v1', typeof saved === 'string' ? saved : JSON.stringify(saved));
      if (measured) w.localStorage.setItem('app2048.meter.v2', typeof measured === 'string' ? measured : JSON.stringify(measured));
      if (audio) w.AudioContext = audio.Ctx;
      if (prefs) w.localStorage.setItem('app2048.prefs.v1', JSON.stringify(prefs));
      if (auto) w.localStorage.setItem('app2048.auto.v1', JSON.stringify(auto));
      if (random) w.Math.random = random;
      w.copied = null;
      Object.defineProperty(w.navigator, 'clipboard', { value: { writeText: async (t) => { w.copied = t; } } });
    } });
  const w = dom.window, d = w.document, $ = (id) => d.getElementById(id);
  let finger = 0;
  const ev = (type, x, y, id, target = $('board')) => { // この環境にPointerEventがないので、同じ項目を持つイベントで代える
    const e = new w.MouseEvent(type, { bubbles: true, clientX: x, clientY: y, cancelable: true });
    Object.defineProperties(e, { pointerId: { value: id }, pointerType: { value: 'touch' } }); target.dispatchEvent(e); };
  const D = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
  const swipe = (dir, target) => { const id = ++finger, [x, y] = D[dir];
    ev('pointerdown', 200, 300, id, target); for (const k of [8, 24, 60]) ev('pointermove', 200 + x * k, 300 + y * k, id, target); ev('pointerup', 200 + x * 60, 300 + y * 60, id, target); };
  const board = () => { const g = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
    for (const el of d.querySelectorAll('.tile')) { const [, c, r] = el.style.transform.match(/translate3d\((\d+)%,\s*(\d+)%/); 
      assert.equal(g[r / 100][c / 100], 0, '同じマスに2枚ある'); g[r / 100][c / 100] = +el.textContent; } return g; };
  const kept = () => JSON.parse(w.localStorage.getItem('app2048.v1'));
  const gauge = () => JSON.parse(w.localStorage.getItem('app2048.meter.v2'));
  return { gauge, w, d, $, ev, swipe, board, kept, errors, close: () => w.close() };
}
const saved = (rows, extra = {}) => { let id = 1; const tiles = [];
  rows.forEach((row, r) => row.forEach((value, c) => { if (value) tiles.push({ id: id++, value, r, c }); }));
  return { game: { tiles, score: 0, best: 0, nextId: id, moves: 0, reached: false, over: false, ...extra }, previous: null }; };
const Z = [0, 0, 0, 0];

test('開くとタイルが2枚、エラーなし', () => {
  const p = open(); assert.equal(p.d.querySelectorAll('.tile').length, 2); assert.equal(p.$('undo').disabled, true); assert.deepEqual(p.errors, []); p.close();
});

test('スワイプで合体し、得点と1手戻すが効く', async () => {
  const start = [[2, 2, 4, 0], Z, Z, Z], p = open({ saved: saved(start), random: () => 0 });
  p.swipe('left');
  assert.equal(p.$('score').textContent, '4');
  await wait(140);
  const b = p.board(); assert.deepEqual(b[0].slice(0, 2), [4, 4]); assert.equal(b.flat().filter(Boolean).length, 3);
  p.$('undo').click(); assert.deepEqual(p.board(), start); assert.equal(p.$('score').textContent, '0'); assert.equal(p.$('best').textContent, '4');
  assert.equal(p.$('undo').disabled, true); p.close();
});

test('動いている途中に続けて10回スワイプしても全部反映される', async () => {
  const p = open({ saved: saved([[2, 0, 0, 0], Z, Z, [0, 0, 0, 2]]) });
  const order = ['left', 'up', 'right', 'down', 'left', 'up', 'right', 'down', 'left', 'up'];
  for (const d of order) { p.swipe(d); await wait(12); }
  await wait(500);
  assert.equal(p.$('m-swipe').textContent, '10/10');
  const state = p.kept().game, want = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
  for (const t of state.tiles) want[t.r][t.c] = t.value;
  assert.deepEqual(p.board(), want, '画面と盤面の記録が同じ'); assert.deepEqual(p.errors, []); p.close();
});

test('でたらめに遊び続けても画面と記録がずれない', async () => {
  for (let g = 0; g < 6; g++) {
    const p = open(); const dirs = ['left', 'up', 'right', 'down'];
    for (let i = 0; i < 400; i++) { p.swipe(dirs[Math.floor(Math.random() * 4)]); if (i % 40 === 0) await wait(Math.random() * 130); }
    await wait(450);
    const want = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
    for (const t of p.kept().game.tiles) want[t.r][t.c] = t.value;
    assert.deepEqual(p.board(), want); assert.deepEqual(p.errors, []); p.close();
  }
});

test('ボタンから始まった指の動きでは盤面が動かない', () => {
  const start = [[0, 2, 0, 0], Z, Z, Z], p = open({ saved: saved(start) });
  p.swipe('left', p.$('new')); assert.deepEqual(p.board(), start); p.close();
});

test('新しいゲームは「1手戻す」で取り消せる', () => {
  const start = [[64, 2, 0, 0], Z, Z, Z], p = open({ saved: saved(start, { score: 300, best: 500 }) });
  p.$('new').click(); assert.equal(p.d.querySelectorAll('.tile').length, 2); assert.equal(p.$('score').textContent, '0'); assert.equal(p.$('best').textContent, '500');
  p.$('undo').click(); assert.deepEqual(p.board(), start); assert.equal(p.$('score').textContent, '300'); p.close();
});

test('閉じて開き直すと続きから、壊れた保存なら新しく始まる', async () => {
  const a = open({ saved: saved([[8, 0, 0, 0], Z, Z, Z]) }); a.swipe('right'); await wait(350); const kept = a.kept(), board = a.board(); a.close();
  const b = open({ saved: kept }); assert.deepEqual(b.board(), board); assert.equal(b.$('undo').disabled, false); b.close();
  const c = open({ saved: '{"game":{"tiles":[{"id":1}]}' }); assert.equal(c.d.querySelectorAll('.tile').length, 2); assert.deepEqual(c.errors, []); c.close();
});

test('計測が動き、測り直しとコピーができる', async () => {
  const p = open({ saved: saved([[2, 0, 0, 0], Z, Z, Z]) });
  p.swipe('right'); await wait(800);
  assert.match(p.$('m-react').textContent, /^\d+ミリ秒$/); assert.match(p.$('m-drop').textContent, /%$/); assert.match(p.$('m-note').textContent, /あと99手/);
  p.ev('pointerdown', 10, 10, 99); p.ev('pointercancel', 12, 10, 99); assert.equal(p.$('m-swipe').textContent, '1/2');
  p.$('copy').click(); await wait(5); assert.match(p.w.copied, /iPhone側に取られた1/); assert.match(p.$('m-note').textContent, /コピーしました/);
  p.$('clear').click(); assert.equal(p.$('m-swipe').textContent, '0/0');
  p.close();
});

test('終了と2048の知らせ', () => {
  const p = open({ saved: saved([[0, 8, 16, 32], [2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4]]), random: () => 0 });
  p.swipe('left'); assert.match(p.$('msg').textContent, /動かせなくなりました/); assert.ok(p.$('board').classList.contains('over')); p.close();
  const q = open({ saved: saved([[1024, 1024, 0, 0], Z, Z, Z]) }); q.swipe('left'); assert.match(q.$('msg').textContent, /2048ができました/); q.close();
});

test('計測は開き直しても続きから、測り直しで0に戻る', async () => {
  const a = open({ saved: saved([[2, 0, 0, 0], Z, Z, Z]) }); a.swipe('right'); await wait(800); a.swipe('right' ); a.w.dispatchEvent(new a.w.Event('pagehide')); const count = a.gauge().fired;
  const kept = a.kept(), measured = a.gauge(), shown = `${count}/${count}`, moves = measured.moves; a.close();
  assert.ok(moves >= 1); assert.equal(measured.reactions.length >= 1, true);
  const b = open({ saved: kept, measured }); assert.equal(b.$('m-swipe').textContent, shown);
  b.$('copy').click(); await wait(5); assert.match(b.w.copied, new RegExp(`手数 ${moves}、`)); assert.match(b.w.copied, /開き直し1回/); assert.match(b.w.copied, /測り始め \d+:\d\d/);
  b.$('clear').click(); assert.equal(b.gauge().moves, 0); assert.equal(b.gauge().loads, 0); b.close();
  const c = open({ measured: '{"since":1,"reactions":["x"]}' }); assert.equal(c.$('m-swipe').textContent, '0/0'); assert.deepEqual(c.errors, []); c.close();
});

test('終了した盤面で開き直しても、終了と分かり新しく始められる', async () => {
  const full = [[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2]];
  const p = open({ saved: saved(full, { score: 40, moves: 12, over: true }) });
  assert.match(p.$('msg').textContent, /動かせなくなりました/); assert.equal(p.$('again').hidden, false);
  p.swipe('left'); assert.deepEqual(p.board(), full);
  p.$('copy').click(); await wait(5); assert.match(p.w.copied, /盤面 12手目、得点40、終了している/); assert.match(p.w.copied, /動かせない向き0、終了後1/);
  p.$('again').click(); assert.equal(p.d.querySelectorAll('.tile').length, 2); assert.equal(p.$('again').hidden, true);
  const before = JSON.stringify(p.board()); for (const d of ['left', 'right', 'up', 'down']) p.swipe(d); await wait(140); assert.notEqual(JSON.stringify(p.board()), before); p.close();
});

test('動かせない向きでも知らせが出て、その後の手は普通に進む', () => {
  const p = open({ saved: saved([[2, 0, 0, 0], Z, Z, Z]) });
  p.swipe('left'); assert.match(p.$('msg').textContent, /その向きには/); assert.equal(p.$('m-swipe').textContent, '1/1');
  p.swipe('right'); assert.equal(p.$('msg').textContent, ''); assert.equal(p.board()[0][3], 2); p.close();
});

test('滑って消えるタイルは指を受けない', () => {
  assert.match(html, /#tiles\{[^}]*pointer-events:none/);
});

test('計測を出していなくても計測は続く', async () => {
  const p = open({ saved: saved([[2, 0, 0, 0], Z, Z, Z]) }); p.swipe('right'); await wait(1300); assert.equal(p.gauge().moves, 1); assert.ok(p.gauge().frames > 0); p.close();
});

test('盤面の外から始めたスワイプも、見出しや計測の上でも効く', () => {
  for (const sel of ['main', 'header', 'h1', '#gauge ul', '.stage', 'body']) {
    const p = open({ saved: saved([[2, 0, 0, 0], Z, Z, Z]) }); p.swipe('right', p.d.querySelector(sel)); assert.equal(p.board()[0][3], 2, sel); p.close();
  }
});

test('保存が使えない場所でも遊べて、報告に出る', async () => {
  const p = open({ saved: saved([[2, 0, 0, 0], Z, Z, Z]) });
  p.w.Storage.prototype.setItem = () => { throw new Error('no'); };
  p.swipe('right'); await wait(800); assert.equal(p.board()[0][3], 2); p.$('copy').click(); await wait(5); assert.match(p.w.copied, /保存できない/); assert.deepEqual(p.errors, []); p.close();
});

test('別サイトの枠の中では、タップしてから始まる', async () => {
  const outer = new JSDOM('<iframe></iframe>', { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://outer.test/' });
  const f = outer.window.document.querySelector('iframe'), w = f.contentWindow;
  w.document.open(); w.document.write(html); w.document.close();
  const d = f.contentDocument, $ = (id) => d.getElementById(id); await wait(50);
  assert.equal($('start').hidden, false); await wait(600);
  const at = () => [...d.querySelectorAll('.tile')].map((t) => t.style.transform + t.textContent).join();
  const before = at(), key = (k) => w.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, cancelable: true }));
  ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'].forEach(key);
  assert.equal(at(), before); assert.match($('msg').textContent, /タップして始める/);
  $('start').click(); assert.equal($('start').hidden, true);
  ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'].forEach(key); assert.notEqual(at(), before);
  await wait(900); assert.match($('m-note').textContent, /上限は毎秒60コマ|抑えている/);
  let text = ''; Object.defineProperty(w.navigator, 'clipboard', { value: { writeText: async (t) => { text = t; } } });
  $('copy').click(); await wait(5); assert.match(text, /タップ前 毎秒\d+、タップ後 毎秒\d+/); assert.match(text, /枠の中、タップ前/); outer.window.close();
});

test('枠の外では、すぐ遊べる', () => { const p = open(); assert.equal(p.$('start').hidden, true); p.close(); });

test('設定で方向ボタンと計測を出し入れでき、開き直しても残る', () => {
  const p = open({ saved: saved([[2, 0, 0, 0], Z, Z, Z]) });
  assert.equal(p.$('panel').hidden, true); assert.equal(p.$('pad').hidden, true); assert.equal(p.$('gauge').hidden, true);
  p.$('toggle').click(); assert.equal(p.$('panel').hidden, false); assert.equal(p.$('toggle').getAttribute('aria-expanded'), 'true');
  p.$('use-pad').click(); assert.equal(p.$('pad').hidden, false);
  p.d.querySelector('[data-dir=right]').click(); assert.equal(p.board()[0][3], 2);
  assert.deepEqual(JSON.parse(p.w.localStorage.getItem('app2048.prefs.v1')), { pad: true, gauge: false, sound: true, pace: 1 }); p.close();
});

test('盤面と、できた数を読み上げ用に書く', async () => {
  const p = open({ saved: saved([[2, 2, 0, 0], Z, Z, Z]), random: () => 0 });
  await wait(600); assert.equal(p.$('read').textContent, '得点0。1行目 2、2、空き、空き。2行目 空き、空き、空き、空き。3行目 空き、空き、空き、空き。4行目 空き、空き、空き、空き');
  p.swipe('left'); await wait(600); assert.match(p.$('read').textContent, /^左へ。4ができました。得点4。1行目 4、2、空き、空き/);
  assert.equal(p.$('board').getAttribute('aria-hidden'), 'true');
  for (const b of p.d.querySelectorAll('button')) assert.ok((b.getAttribute('aria-label') || b.textContent).trim());
  p.close();
});

test('滑ると小さな音、合体すると音が重なり、動かない向きでは鳴らない', async () => {
  const audio = fakeAudio(), p = open({ audio, saved: saved([[2, 2, 0, 0], Z, Z, Z], { moves: 3 }), random: () => 0 }); await wait(1300);
  assert.match(p.$('msg').textContent, /タップすると音が出ます/); p.ev('pointerdown', 9, 9, 77); p.ev('pointerup', 9, 9, 77); await wait(5); assert.equal(p.$('msg').textContent, '');
  p.swipe('left'); assert.equal(audio.log.started.length, 2); p.swipe('left'); assert.equal(audio.log.started.length, 2); await wait(150);
  p.swipe('down'); assert.equal(audio.log.started.length, 3); assert.deepEqual(p.errors, []); p.close();
});
test('音がまだ止められている間は案内が残り、遊びは進む', async () => {
  const audio = fakeAudio(); audio.log.locked = true; const p = open({ audio, saved: saved([[2, 0, 0, 0], Z, Z, Z], { moves: 3 }) }); await wait(1300);
  p.swipe('right'); assert.equal(p.board()[0][3], 2); assert.match(p.$('msg').textContent, /タップすると/); assert.equal(audio.log.started.length, 0);
  p.$('sound').click(); p.swipe('left'); assert.equal(p.$('msg').textContent, ''); p.close();
});
test('音の入り切りは覚えていて、切ると一切鳴らない。盤面と最高点は変わらない', async () => {
  const audio = fakeAudio(), p = open({ audio, saved: saved([[2, 2, 0, 0], Z, Z, Z], { best: 900 }) }); await wait(1300);
  p.$('sound').click(); assert.equal(p.$('sound').getAttribute('aria-pressed'), 'false'); p.swipe('left'); assert.equal(audio.log.started.length, 0);
  const prefs = JSON.parse(p.w.localStorage.getItem('app2048.prefs.v1')); assert.equal(prefs.sound, false); assert.equal(p.$('best').textContent, '900'); p.close();
  const q = open({ audio: fakeAudio(), prefs }); assert.equal(q.$('sound').getAttribute('aria-pressed'), 'false'); q.close();
  const old = open({ prefs: { pad: true, gauge: false } }); assert.equal(old.$('sound').getAttribute('aria-pressed'), 'true', '前の版の設定なら音は入'); assert.equal(old.$('pad').hidden, false); old.close();
});

test('ヒントは動かせる向きを1つ示し、盤面は動かさず、次の手で消える', async () => {
  const start = [[2, 2, 4, 8], Z, Z, Z], p = open({ saved: saved(start) });
  assert.equal(p.$('tip').hidden, true); p.$('hint').click(); await wait(400);
  assert.equal(p.$('tip').hidden, false); assert.match(p.$('msg').textContent, /^おすすめは[左右上下]です$/); assert.deepEqual(p.board(), start);
  p.swipe('left'); assert.equal(p.$('tip').hidden, true); assert.equal(p.$('msg').textContent, '');
  p.$('hint').click(); p.swipe('down'); await wait(300); assert.equal(p.$('tip').hidden, true, '盤面が変わったら古い答えは出さない'); assert.equal(p.$('hint').textContent, 'ヒント');
  p.$('hint').click(); await wait(100); p.$('undo').click(); assert.equal(p.$('tip').hidden, true); assert.deepEqual(p.errors, []); p.close();
});
test('動けない盤面では、ヒントも自動も押せない', () => {
  const p = open({ saved: saved([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2]], { over: true }) }); assert.equal(p.$('hint').disabled, true); assert.equal(p.$('auto').disabled, true); p.close();
});
test('盤の下のボタンの上から始めたスワイプも1手になり、ボタンは押されない', async () => {
  const p = open({ saved: saved([[2, 0, 0, 0], Z, Z, Z]) }); p.swipe('right', p.$('hint')); p.$('hint').click(); await wait(200); assert.equal(p.board()[0][3], 2); assert.equal(p.$('tip').hidden, true); p.close();
});
test('自動は続けて遊び、触れると止まる。自分の盤面、得点、最高点は変わらない', async () => {
  const start = [[64, 2, 0, 0], [2, 2, 0, 0], Z, Z], p = open({ saved: saved(start, { score: 500, best: 900 }), prefs: { pace: 3 } });
  p.$('auto').click(); await wait(1500); assert.ok(+p.$('score').textContent > 500); assert.equal(p.$('best-of').textContent, '自動の最高'); assert.equal(p.$('run').textContent, '止める');
  const fired = p.gauge().moves; p.ev('pointerdown', 9, 9, 5); p.ev('pointermove', 90, 9, 5); p.ev('pointerup', 90, 9, 5); assert.equal(p.$('run').textContent, '続ける');
  const b = p.board(); await wait(400); assert.deepEqual(p.board(), b, '止まっている'); assert.equal(p.gauge().moves, fired); assert.equal(fired, 0);
  const kept = p.kept(); assert.equal(kept.game.score, 500); assert.equal(kept.game.best, 900); assert.equal(kept.game.tiles.length, 4);
  const autoKept = JSON.parse(p.w.localStorage.getItem('app2048.auto.v1')); assert.equal(autoKept.open, true);
  p.$('mine').click(); assert.deepEqual(p.board(), start); assert.equal(p.$('score').textContent, '500'); assert.equal(p.$('best').textContent, '900'); assert.equal(p.$('best-of').textContent, '最高');
  p.$('auto').click(); assert.equal(p.$('choose').hidden, false); p.$('resume').click(); assert.deepEqual(p.board(), b); p.$('run').click(); p.$('mine').click();
  assert.deepEqual(p.errors, []); p.close();
});
test('自動の盤面で閉じても、開き直すと止まった状態で続きから', async () => {
  const own = saved([[8, 0, 0, 0], Z, Z, Z], { score: 40, best: 70 }), auto = { ...saved([[512, 256, 0, 0], Z, Z, Z], { score: 6000, best: 8000 }), open: true };
  const p = open({ saved: own, auto }); await wait(300); assert.equal(p.$('score').textContent, '6000'); assert.equal(p.$('run').textContent, '続ける'); assert.deepEqual(p.kept(), own);
  p.swipe('right'); p.$('mine').click(); assert.equal(p.$('score').textContent, '40'); assert.equal(p.$('best').textContent, '70'); p.close();
});
test('自動は終わりまで行くと止まり、結果を知らせる', async () => {
  const p = open({ saved: saved([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 8, 0]]), prefs: { pace: 3 }, random: () => 0 });
  p.$('auto').click(); for (let i = 0; i < 60 && !p.$('run').disabled; i++) await wait(100);
  if (p.$('run').disabled) assert.match(p.$('msg').textContent, /いちばん大きいのは\d+/); else p.$('run').click(); if (!p.$('again').hidden) { p.$('again').click(); assert.equal(p.$('run').textContent, '止める'); assert.equal(p.$('run').disabled, false); } assert.deepEqual(p.errors, []); p.close();
});
test('131072までの表示、得点、保存が保たれる', () => {
  const big = [[131072, 65536, 32768, 16384], [1024, 2048, 4096, 8192], [512, 256, 128, 64], [2, 2, 8, 16]], p = open({ saved: saved(big, { score: 3900000, best: 3900000 }) });
  assert.deepEqual(p.board(), big); for (const f of p.d.querySelectorAll('.face')) assert.ok(f.classList.contains(`v${f.textContent}`), f.className);
  p.swipe('left'); assert.equal(p.kept().game.tiles.some((t) => t.value === 131072), true); assert.equal(p.$('score').textContent, '3900004');
  const q = open({ saved: saved([[65536, 65536, 0, 0], Z, Z, Z], { score: 2000000 }) }); q.swipe('left'); assert.equal(q.$('score').textContent, '2131072'); q.close(); p.close();
});
