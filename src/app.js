import { newGame, move, restore, grid, SIZE } from './game.js';
import { swipeTracker } from './swipe.js';
import { sound } from './sound.js';
import { meter, restoreMeter, addGap, addIdle, addReaction, tapped, summary, TARGET } from './meter.js';

const SLIDE = 100; // ミリ秒。style.cssの.tileと合わせる
const BUSY = SLIDE * 2.5; // 滑りと合体の動きが終わるまで
const KEY = 'app2048.v1', METER = 'app2048.meter.v2', PREFS = 'app2048.prefs.v1';
const $ = (id) => document.getElementById(id);
const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)') ?? { matches: false };
// 別サイトの枠の中では、タップされるまでSafariが毎秒30コマに抑える。スワイプでは解けない。
// https://bugs.webkit.org/show_bug.cgi?id=213344
const framed = window.self !== window.top;
let started = !framed;
const tilesBox = $('tiles');
const audio = sound({ AudioContext: window.AudioContext });

let game, previous = null;   // previous = 1手戻すための盤面
let m = meter();
const els = new Map();       // タイルid → { el, face, value }
let pending = null, timer = 0;
let stored = true, trouble = '';   // 保存できているか、起きたエラー

$('cells').innerHTML = '<i></i>'.repeat(SIZE * SIZE);

// ---- 保存 ----
function save() {
  if (!game) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ game, previous }));
    localStorage.setItem(METER, JSON.stringify(m));
    stored = true; savedAt = performance.now();
  } catch { stored = false; /* 保存できない場所でも遊べる */ }
}
// 滑り終わってから保存して、動きの邪魔をしない。休みなく遊んでいても2秒に一度は保存する
let saving = 0, savedAt = 0;
function saveSoon() {
  clearTimeout(saving);
  if (performance.now() - savedAt > 2000) save(); else saving = setTimeout(save, SLIDE * 3);
}
function load(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}

// ---- 描画 ----
const at = (r, c) => `translate3d(${c * 100}%,${r * 100}%,0)`;
function paint(t, value) {
  t.value = value;
  const digits = String(value).length;
  t.face.textContent = value;
  t.face.className = `face v${value > 2048 ? 'max' : value}${digits > 2 ? ` d${Math.min(digits, 6)}` : ''}`;
}
function addTile({ id, value, r, c }) {
  const el = document.createElement('div'), face = document.createElement('div');
  el.className = 'tile'; el.style.transform = at(r, c);
  el.append(face);
  const t = { el, face };
  paint(t, value);
  els.set(id, t);
  tilesBox.append(el);
  return t;
}
function grow(face, frames, options) {
  if (!calm.matches && face.animate) face.animate(frames, options);
}
function redraw() {            // 動きなしで盤面をそのまま描く
  clearTimeout(timer); pending = null;
  els.clear(); tilesBox.textContent = '';
  game.tiles.forEach(addTile);
  labels(); tell('');
}
function labels() {
  $('score').textContent = game.score;
  $('best').textContent = game.best;
  $('undo').disabled = !previous;
  $('board').classList.toggle('over', game.over);
  $('again').hidden = !game.over || !started;
  $('start').hidden = started;
}
const TAP = '画面を1回軽くタップすると音が出ます';
/** 何も知らせることがないとき、音がまだ止められていれば出し方を伝える */
function say(text) { $('msg').textContent = text || (started && audio.locked ? TAP : ''); }
audio.onchange = () => { if ($('msg').textContent === TAP) say(''); };
const OVER = '動かせなくなりました。1手戻すこともできます';

/** 動けない向きのときも、指が届いたことが分かるように盤を少しだけ揺らす */
function nudge(dir) {
  const [x, y] = { left: [-5, 0], right: [5, 0], up: [0, -5], down: [0, 5] }[dir];
  grow($('tiles'), [{ transform: 'none' }, { transform: `translate(${x}px,${y}px)` }, { transform: 'none' }], { duration: 120, easing: 'ease-out' });
}

/** 前の手の後始末。次のスワイプが先に来たら、待たずにここで終わらせる。 */
function settle() {
  if (!pending) return;
  clearTimeout(timer);
  for (const g of pending) {
    els.get(g.gone)?.el.remove(); els.delete(g.gone);
    const t = els.get(g.into);
    if (!t) continue;
    paint(t, g.value);
    grow(t.face, [{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }], { duration: 130, easing: 'ease-out' });
  }
  pending = null;
}

// ---- 読み上げ ----
const WAYS = { left: '左へ', right: '右へ', up: '上へ', down: '下へ' };
let telling = 0;
/** 盤面を上の行から読む文 */
function boardText() {
  const g = grid(game);
  return g.map((row, i) => `${i + 1}行目 ${row.map((t) => t?.value ?? '空き').join('、')}`).join('。');
}
/** 動きが終わってから書き換える。続けて動かしたときは最後の1手だけを読む */
function tell(text) {
  clearTimeout(telling);
  telling = setTimeout(() => { $('read').textContent = `${text}得点${game.score}。${boardText()}`; }, SLIDE * 2.5);
}

function play(dir, stamp) {
  if (!game) return;
  if (!started) { say('先に「タップして始める」を押してください'); return; }
  settle();
  const before = game, r = move(game, dir);
  if (!r.moved) {
    if (game.over) m.afterOver++; else m.blocked++;
    nudge(dir); say(game.over ? OVER : 'その向きには動かせるタイルがありません'); show(); saveSoon();
    return;
  }
  previous = before; game = r.state;
  audio.play(r.merges.map((g) => g.value), { reached: r.justReached, meet: calm.matches ? 0 : SLIDE / 1000 });
  watchFrames(stamp);
  for (const t of game.tiles) {
    if (t === r.spawned) continue;
    els.get(t.id).el.style.transform = at(t.r, t.c);
  }
  for (const g of r.merges) {
    const t = els.get(g.gone);
    t.el.classList.add('gone'); t.el.style.transform = at(g.r, g.c);
  }
  const fresh = addTile(r.spawned);
  grow(fresh.face, [{ transform: 'scale(0)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }],
    { duration: 110, delay: SLIDE * 0.6, easing: 'ease-out', fill: 'backwards' });
  pending = r.merges;
  timer = setTimeout(settle, calm.matches ? 0 : SLIDE);
  labels();
  tell(`${WAYS[dir]}。${r.merges.map((g) => `${g.value}ができました。`).join('')}`);
  say(game.over ? OVER : r.justReached ? '2048ができました。このまま続けられます' : '');
  saveSoon();
}

// ---- 計測 ----
let busy = 0, until = 0, last = 0, running = false, waiting = null;
function run() { if (!running) { running = true; last = 0; requestAnimationFrame(frame); } }
/** 何も動かさずにコマの速さだけを見て、上限を知る */
function probe() { until = Math.max(until, performance.now() + 500); run(); }
function watchFrames(stamp) {
  const now = performance.now();
  m.moves++;
  busy = now + BUSY; until = busy + 220;
  // 指のイベントが起きた時刻から測る。時計の基準が違う環境では、受け取った時刻で代える
  waiting = { stamp: stamp <= now && now - stamp < 1000 ? stamp : now };
  run();
}
function frame(time) {
  // 滑りは1コマ分進んだところから始まるので、次に来たこのコマで動いた絵が描かれる
  if (waiting) { addReaction(m, performance.now() - waiting.stamp); waiting = null; }
  if (last) (last >= busy ? addIdle : addGap)(m, time - last);
  last = time;
  if (performance.now() < until) requestAnimationFrame(frame);
  else { running = false; show(); save(); }
}
function grade(id, ok, text, limited) {
  $(id).className = ok === null ? '' : ok ? 'ok' : 'ng';
  $(id).textContent = ok === null ? (limited ? '参考値' : text) : `${ok ? '合格' : '未達'}（${text}）`;
}
function show() {
  const s = summary(m);
  const all = m.fired + s.lost;
  $('m-react').textContent = s.reaction === null ? '–' : `${Math.round(s.reaction)}ミリ秒`;
  $('m-drop').textContent = s.dropRate === null ? '–' : `${(s.dropRate * 100).toFixed(1)}%`;
  $('m-swipe').textContent = `${m.fired}/${all}`;
  grade('g-react', s.reactionOk, '50以内', s.limited);
  grade('g-drop', s.smoothOk, '1%以下', s.limited);
  grade('g-swipe', all ? s.lost === 0 : null, '全部');
  const rate = s.cap ? `。上限は毎秒${s.cap}コマ` : '';
  $('m-note').textContent = !started ? '始めると計測します'
    : s.limited ? `iPhoneが毎秒${s.cap}コマに抑えているので、軽さは判定できません。低電力モードを切ると変わることがあります`
    : s.enough ? `${m.moves}手の結果です${rate}` : `あと${TARGET.moves - m.moves}手で判定できます${rate}`;
}
function report() {
  const s = summary(m), when = new Date(m.since);
  return [
    `${document.title}の計測`,
    `測り始め ${when.getHours()}:${String(when.getMinutes()).padStart(2, '0')}、そのあと開き直し${m.loads}回`,
    `盤面 ${game.moves}手目、得点${game.score}、${game.over ? '終了している' : '続きがある'}`,
    `手数 ${m.moves}、コマの上限 毎秒${s.cap ?? '–'}、動いている間 毎秒約${s.fps ?? '–'}${s.limited ? '（上限が低く判定できない）' : ''}`,
    `反応 中央${s.reactionMid === null ? '–' : Math.round(s.reactionMid)}ミリ秒、遅いほう5%で${s.reaction === null ? '–' : Math.round(s.reaction)}ミリ秒`,
    `コマ落ち ${s.dropRate === null ? '–' : (s.dropRate * 100).toFixed(2)}%（${m.dropped}/${m.frames + m.dropped}、上限に対して）`,
    `スワイプ ${m.fired}/${m.fired + s.lost}（取りこぼし${m.missed}、iPhone側に取られた${m.cancelled}、動かせない向き${m.blocked}、終了後${m.afterOver}、触れた回数${m.touches}）`,
    `画面 ${innerWidth}×${innerHeight}、枠の中${framed ? `、タップ前 毎秒${m.beforeTap ?? '–'}、タップ後 毎秒${s.cap ?? '–'}` : 'ではない'}、保存${stored ? 'できる' : 'できない'}${trouble ? `、エラー ${trouble}` : ''}`,
  ].join('\n');
}

// ---- 操作 ----
const tracker = swipeTracker({
  onSwipe: (dir, e) => { m.fired++; play(dir, e.timeStamp); },
  onEnd: (how) => { if (how === 'missed') m.missed++; if (how === 'cancelled') m.cancelled++; if (how !== 'fired') { show(); saveSoon(); } },
});
const onButton = (e) => e.target.closest?.('button,label,#m-note');
addEventListener('pointerdown', (e) => { if (!onButton(e) && (e.pointerType !== 'mouse' || e.button === 0)) tracker.down(e); });
addEventListener('pointermove', (e) => tracker.move(e));
addEventListener('pointerup', (e) => tracker.up(e));
addEventListener('pointercancel', (e) => tracker.cancel(e));
// 画面の引っぱりや拡大に指を取られないようにする
for (const type of ['touchmove', 'gesturestart']) document.addEventListener(type, (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });

const ARROWS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
addEventListener('keydown', (e) => {
  if (!ARROWS[e.key] || e.metaKey || e.ctrlKey || e.altKey) return;
  e.preventDefault(); play(ARROWS[e.key], e.timeStamp);
});

$('undo').onclick = () => {
  if (!previous) return;
  game = { ...previous, best: Math.max(previous.best, game.best) }; previous = null;
  redraw(); say(''); save();
};
$('new').onclick = $('again').onclick = () => {
  previous = game; game = newGame({ best: game.best });
  redraw(); say('新しいゲーム。「1手戻す」で前の盤面へ'); save();
};
$('pad').onclick = (e) => {
  const dir = e.target.closest('button')?.dataset.dir;
  if (dir) play(dir, e.timeStamp);
};
const prefs = { pad: false, gauge: false, sound: true, ...load(PREFS) };
function applyPrefs() {
  $('pad').hidden = !($('use-pad').checked = prefs.pad === true);
  $('gauge').hidden = !($('use-gauge').checked = prefs.gauge === true);
  $('sound').setAttribute('aria-pressed', String(prefs.sound !== false));
  audio.set(prefs.sound !== false);
}
for (const k of ['pad', 'gauge']) $(`use-${k}`).onchange = (e) => {
  prefs[k] = e.target.checked; applyPrefs(); keepPrefs();
};
function keepPrefs() {
  try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch { /* 次に開いたときは初めの設定に戻る */ }
}
$('sound').onclick = () => {
  prefs.sound = prefs.sound === false; applyPrefs(); keepPrefs(); audio.wake();
  say(prefs.sound ? '音を入れました' : '音を切りました');
  if (prefs.sound) setTimeout(() => audio.play([8], { meet: 0.05 }), 60); // どんな音か、その場で聞けるように
};
// iPhoneはタップでしか音を許さない。スワイプの終わりでは解けないので、届く合図すべてで試す
// https://bugs.webkit.org/show_bug.cgi?id=248265
for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(type, () => audio.wake(), { passive: true });
$('toggle').onclick = () => {
  const p = $('panel'); p.hidden = !p.hidden;
  $('toggle').setAttribute('aria-expanded', String(!p.hidden));
};
$('clear').onclick = () => { m = meter(); probe(); show(); save(); };
$('start').onclick = () => { started = true; tapped(m); last = 0; labels(); say(game.over ? OVER : '画面のどこでも、上下左右にスワイプ'); show(); probe(); };
$('copy').onclick = () => {
  const text = report(), done = () => { $('m-note').textContent = 'コピーしました'; };
  const fail = () => { $('m-note').textContent = text; };
  try { navigator.clipboard.writeText(text).then(done, fail); } catch { fail(); }
};
addEventListener('pagehide', save);
// 指が触れたことを別の経路でも数え、スワイプの数と見比べられるようにする
addEventListener('touchstart', (e) => { if (!onButton(e)) m.touches += e.changedTouches?.length ?? 1; }, { passive: true });
addEventListener('error', (e) => { trouble = String(e.message).slice(0, 80); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { save(); audio.rest(); } else audio.wake(); last = 0; });

// ---- 始まり ----
function start(kept) {
  const from = kept?.game ? kept : load(KEY);
  const measured = restoreMeter(kept?.m ?? load(METER));
  if (measured) { m = measured; m.loads++; }
  game = restore(from?.game) ?? newGame();
  previous = restore(from?.previous);
  applyPrefs(); redraw(); show(); save();
  const inBrowser = !framed && navigator.standalone === false; // iPhoneのSafariで、まだホーム画面から開いていない
  $('home').hidden = !inBrowser;
  if (started) say(game.over ? OVER : inBrowser ? '共有メニューから「ホーム画面に追加」できます' : game.moves ? '' : '画面のどこでも、上下左右にスワイプ');
  probe();
  setTimeout(audio.prepare, 700); // 開いた直後の描画と計測が終わってから音を作る
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ game, previous, m }));
if (hot?.ready) hot.ready(start); else start(hot?.data);

// ---- 電波なしで開けるように控えを作る（置き場所に置いた版だけ） ----
if (!framed && document.querySelector('link[rel=manifest]') && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => { /* 控えが作れなくても遊べる */ });
  navigator.storage?.persist?.().catch(() => {});
}
