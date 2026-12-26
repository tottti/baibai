import { newGame, move, restore, grid, SIZE } from './game.js';
import { swipeTracker } from './swipe.js';
import { sound } from './sound.js';
import { thinker } from './thinker.js';
import { meter, restoreMeter, addGap, addIdle, addReaction, tapped, summary, TARGET } from './meter.js';

// 考える量(work)と時間の上限(time、ミリ秒)。tableは学んだ表を取り込んだあとの量。everyは自動で遊ぶときの1手の間隔
const HINT = { work: 3000000, time: 500, unlikely: 0.0003, table: { work: 500000, unlikely: 0.0001 } };
const PACES = [
  { name: 'ゆっくり', every: 500, work: 1000000, time: 300, unlikely: 0.0005, table: { work: 100000, unlikely: 0.0001 } },
  { name: 'ふつう', every: 220, work: 1000000, time: 150, unlikely: 0.0005, table: { work: 50000, unlikely: 0.0001 } },
  { name: '速い', every: 100, work: 400000, time: 80, unlikely: 0.001, sound: { slide: false, from: 64 }, table: { work: 20000, unlikely: 0.0001 } },
  { name: '最速', every: 16, work: 200000, time: 40, unlikely: 0.001, sound: { slide: false, from: 1024 }, table: { work: 10000, unlikely: 0.0001 } },
];
const SLIDE = 100; // ミリ秒。style.cssの.tileと合わせる
const BUSY = SLIDE * 2.5; // 滑りと合体の動きが終わるまで
const KEY = 'app2048.v1', METER = 'app2048.meter.v2', PREFS = 'app2048.prefs.v1', AUTO = 'app2048.auto.v1';
const $ = (id) => document.getElementById(id);
const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)') ?? { matches: false };
// 別サイトの枠の中では、タップされるまでSafariが毎秒30コマに抑える。スワイプでは解けない。
// https://bugs.webkit.org/show_bug.cgi?id=213344
const framed = window.self !== window.top;
let started = !framed;
const tilesBox = $('tiles');
const audio = sound({ AudioContext: window.AudioContext });

let game, previous = null;   // previous = 1手戻すための盤面
let mine = null;             // 自動の盤面を出している間、自分の{ game, previous }をここに預かる
let m = meter();
const els = new Map();       // タイルid → { el, face, value }
let pending = null, timer = 0;
let stored = true, trouble = '';   // 保存できているか、起きたエラー

$('cells').innerHTML = '<i></i>'.repeat(SIZE * SIZE);

// ---- 保存 ----
function save() {
  if (!game) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(mine ?? { game, previous }));
    if (mine) localStorage.setItem(AUTO, JSON.stringify({ game, previous, open: true }));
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
  t.face.className = `face v${Math.min(value, 131072)}${digits > 2 ? ` d${Math.min(digits, 6)}` : ''}`;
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
  clearTimeout(timer); pending = null; clearTip();
  els.clear(); tilesBox.textContent = '';
  game.tiles.forEach(addTile);
  labels(); tell('');
}
function labels() {
  $('score').textContent = game.score;
  $('best').textContent = game.best;
  $('best-of').textContent = mine ? '自動の最高' : '最高';
  $('undo').disabled = !previous;
  $('hint').disabled = $('auto').disabled = game.over || !started;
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

function play(dir, stamp, byAuto = false) {
  if (!game) return;
  if (!started) { say('先に「タップして始める」を押してください'); return; }
  settle(); clearTip();
  const before = game, r = move(game, dir);
  if (!r.moved) {
    if (game.over) m.afterOver++; else m.blocked++;
    nudge(dir); say(game.over ? OVER : 'その向きには動かせるタイルがありません'); show(); saveSoon();
    return;
  }
  previous = before; game = r.state;
  audio.play(r.merges.map((g) => g.value), { ...(byAuto && PACES[prefs.pace].sound), reached: r.justReached, meet: calm.matches ? 0 : SLIDE / 1000 });
  if (!byAuto) watchFrames(stamp); // 軽さの計測は、指で遊んだ分だけ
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
  if (byAuto) { if (r.state.over) say(''); saveSoon(); return; }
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
  onSwipe: (dir, e) => { if (e.pointerId === under) swiped = performance.now(); m.fired++; play(dir, e.timeStamp); },
  onEnd: (how) => { if (how === 'missed') m.missed++; if (how === 'cancelled') m.cancelled++; if (how !== 'fired') { show(); saveSoon(); } },
});
const onButton = (e) => e.target.closest?.('.under') ? false : e.target.closest?.('button,label,#m-note');
let swiped = -1e9, under = null; // 盤の下のボタンの上から始めたスワイプも受け取り、そのときは押したことにしない
addEventListener('click', (e) => { if (e.target.closest?.('.under') && performance.now() - swiped < 500) { e.stopPropagation(); e.preventDefault(); } }, true);
addEventListener('pointerdown', (e) => {
  under = e.target.closest?.('.under') ? e.pointerId : null;
  if (driving) { if (!e.target.closest?.('button')) halt('触れたので止めました'); return; }
  if (!onButton(e) && (e.pointerType !== 'mouse' || e.button === 0)) tracker.down(e);
});
addEventListener('pointermove', (e) => tracker.move(e));
addEventListener('pointerup', (e) => tracker.up(e));
addEventListener('pointercancel', (e) => tracker.cancel(e));
// 画面の引っぱりや拡大に指を取られないようにする
for (const type of ['touchmove', 'gesturestart']) document.addEventListener(type, (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });

const ARROWS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
addEventListener('keydown', (e) => {
  if (!ARROWS[e.key] || e.metaKey || e.ctrlKey || e.altKey) return;
  e.preventDefault(); if (driving) halt('止めました'); else play(ARROWS[e.key], e.timeStamp);
});

$('undo').onclick = () => {
  halt();
  if (!previous) return;
  game = { ...previous, best: Math.max(previous.best, game.best) }; previous = null;
  redraw(); say(''); save();
};
$('new').onclick = $('again').onclick = () => {
  halt();
  previous = game; game = newGame({ best: game.best });
  redraw(); panels(); say('新しいゲーム。「1手戻す」で前の盤面へ'); save();
};
$('again').addEventListener('click', () => { if (mine) drive(); }); // 自動が終わったあとは、続けて次の自動へ
$('pad').onclick = (e) => {
  const dir = e.target.closest('button')?.dataset.dir;
  if (dir) play(dir, e.timeStamp);
};
const prefs = { pad: false, gauge: false, sound: true, pace: 1, ...load(PREFS) };
function applyPrefs() {
  $('pad').hidden = !($('use-pad').checked = prefs.pad === true);
  $('gauge').hidden = !($('use-gauge').checked = prefs.gauge === true);
  $('sound').setAttribute('aria-pressed', String(prefs.sound !== false));
  audio.set(prefs.sound !== false);
  if (!PACES[prefs.pace]) prefs.pace = 1;
  $('pace').textContent = `速さ ${PACES[prefs.pace].name}`;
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
document.addEventListener('visibilitychange', () => { if (document.hidden) { save(); audio.rest(); } else { audio.wake(); step(); } last = 0; });

// ---- おすすめの手 ----
const think = thinker();
// 学んだ表は大きいので、ボタンを押したときに一度だけ取り込み、端末に残す。それまでは手で決めた式で考える
const TABLE = '{{table}}', TABLE_MB = +'{{tableMB}}', STORE = 'baibai-table-';
const tableUrl = TABLE && 'caches' in window && 'DecompressionStream' in window ? new URL(TABLE, location.href).href : '';
let kept = false, learning = false;
function offer(show) { $('get').hidden = !show; $('get').textContent = `ヒントと自動を強くする（約${Math.round(TABLE_MB)}MBを1回だけ取り込む）`; }
if (tableUrl) caches.has(STORE + tableUrl).then((has) => { kept = has; offer(!has); }, () => {});
function learn() {
  if (!kept || learning) return;
  learning = true; const note = $('note');
  think.learn({ url: tableUrl, size: TABLE_MB * 1e6, store: STORE }, (t) => {
    if (t.progress) { note.hidden = false; note.textContent = `取り込んでいます ${Math.round(t.progress * 100)}%`; return; }
    if (t.learned) { if (!note.hidden) { note.textContent = '強い読みになりました。次からは電波なしでも使えます'; setTimeout(() => { note.hidden = true; }, 6000); } return; }
    kept = learning = false; offer(true); note.hidden = false; note.textContent = '取り込めませんでした。電波のある所で、もう一度押してください';
  });
}
$('get').onclick = () => { kept = true; offer(false); $('note').hidden = false; $('note').textContent = '取り込んでいます 0%'; learn(); };
const NAMES = { left: '左', right: '右', up: '上', down: '下' }, TURN = { right: 0, down: 90, left: 180, up: 270 };
const cells = () => { const c = Array(SIZE * SIZE).fill(0); for (const t of game.tiles) c[t.r * SIZE + t.c] = t.value; return c; };
let tipFor = null;
function clearTip() {
  if (!tipFor) return;
  tipFor = null; $('tip').hidden = true; $('hint').removeAttribute('aria-busy'); $('hint').textContent = 'ヒント';
}
$('hint').onclick = async () => {
  if (game.over || !started || tipFor === game) return;
  learn();
  const asked = tipFor = game;
  $('hint').setAttribute('aria-busy', 'true'); $('hint').textContent = '考えています';
  const { dir } = await think(cells(), HINT);
  if (tipFor !== asked || game !== asked) return; // 待っている間に盤面が変わった
  $('hint').removeAttribute('aria-busy'); $('hint').textContent = 'ヒント';
  if (!dir) { tipFor = null; return; }
  $('tip').hidden = false; $('tip').style.transform = `rotate(${TURN[dir]}deg)`;
  const [x, y] = [TURN[dir] === 0 ? 1 : TURN[dir] === 180 ? -1 : 0, TURN[dir] === 90 ? 1 : TURN[dir] === 270 ? -1 : 0];
  const turned = `rotate(${TURN[dir]}deg)`;
  grow($('tip'), [{ transform: `translate(${-14 * x}px,${-14 * y}px) ${turned}`, opacity: 0 }, { transform: `translate(${8 * x}px,${8 * y}px) ${turned}`, opacity: 1, offset: 0.6 }, { transform: turned }], { duration: 380, easing: 'ease-out' });
  say(`おすすめは${NAMES[dir]}です`);
};

// ---- 自動で遊ぶ ----
// 自動の盤面、得点、最高点は別に持つ。自分の盤面は預かっておき、書き換えない。
let driving = false, stepping = 0, awake = null;
function panels(choose = false) {
  $('help').hidden = !!mine || choose; $('choose').hidden = !choose; $('ride').hidden = !mine;
  $('run').textContent = driving ? '止める' : '続ける'; $('run').disabled = !!game?.over;
}
function enter(from) { // fromがなければ、今の盤面を写して始める
  const best = restore(load(AUTO)?.game)?.best ?? 0;
  mine = { game, previous };
  if (from) { game = restore(from.game); previous = restore(from.previous); }
  else { game = { ...game, best: Math.max(best, game.score) }; previous = null; }
}
async function step() {
  if (!driving || document.hidden || stepping) return;
  const turn = stepping = Symbol('step'), asked = game, pace = PACES[prefs.pace], began = performance.now();
  const { dir } = await think(cells(), pace);
  await new Promise((r) => setTimeout(r, Math.max(0, pace.every - (performance.now() - began))));
  if (stepping !== turn) return;
  stepping = 0;
  if (!driving || document.hidden || game !== asked) return;
  if (dir) play(dir, 0, true);
  if (!dir || game.over) { finish(); return; }
  step();
}
function drive() {
  learn(); driving = true; stepping = 0; clearTip(); panels(); say('自動で遊んでいます。画面に触れると止まります'); lock(); step();
}
function halt(text) {
  if (!driving) return;
  driving = false; stepping = 0; settle(); panels(); awake?.release?.().catch?.(() => {}); awake = null;
  if (text) say(text);
  tell(''); save();
}
function finish() {
  halt(); say(`自動はここまで。いちばん大きいのは${Math.max(...game.tiles.map((t) => t.value))}`);
}
/** 見ている間に画面が消えて止まらないようにする */
function lock() { try { navigator.wakeLock?.request('screen').then((w) => { if (driving) awake = w; else w.release(); }, () => {}); } catch { /* 対応していない環境 */ } }
$('auto').onclick = () => {
  if (game.over || !started) return;
  const left = load(AUTO), old = restore(left?.game);
  if (old && !old.over) { panels(true); say('どの盤面で始めますか'); return; }
  enter(); redraw(); drive();
};
$('copyover').onclick = () => { enter(); redraw(); drive(); };
$('resume').onclick = () => { enter(load(AUTO)); redraw(); drive(); };
$('run').onclick = () => { if (driving) halt('止めました'); else if (!game.over) drive(); };
$('pace').onclick = () => { prefs.pace = (prefs.pace + 1) % PACES.length; applyPrefs(); keepPrefs(); };
$('mine').onclick = () => {
  halt(); save();
  try { localStorage.setItem(AUTO, JSON.stringify({ game, previous, open: false })); } catch { /* 保存できない場所 */ }
  ({ game, previous } = mine); mine = null; redraw(); panels(); say('自分の盤面に戻りました'); save();
};

// ---- 始まり ----
function start(kept) {
  const from = kept?.game ? kept : load(KEY);
  const measured = restoreMeter(kept?.m ?? load(METER));
  if (measured) { m = measured; m.loads++; }
  game = restore(from?.game) ?? newGame();
  previous = restore(from?.previous);
  const left = load(AUTO);
  if (left?.open === true && restore(left.game)) enter(left);
  applyPrefs(); redraw(); panels(); show(); save();
  const inBrowser = !framed && navigator.standalone === false; // iPhoneのSafariで、まだホーム画面から開いていない
  $('home').hidden = !inBrowser;
  if (started) say(game.over ? OVER : inBrowser ? '共有メニューから「ホーム画面に追加」できます' : game.moves ? '' : '画面のどこでも、上下左右にスワイプ');
  probe();
  setTimeout(audio.prepare, 700); // 開いた直後の描画と計測が終わってから音を作る
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ ...(mine ?? { game, previous }), m }));
if (hot?.ready) hot.ready(start); else start(hot?.data);

// ---- 電波なしで開けるように控えを作る（置き場所に置いた版だけ） ----
if (!framed && document.querySelector('link[rel=manifest]') && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => { /* 控えが作れなくても遊べる */ });
  navigator.storage?.persist?.().catch(() => {});
}
