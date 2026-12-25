// 計測の計算だけを持つ部分。目標値は計画書と同じ。

export const TARGET = { reactionMs: 50, dropRate: 0.01, moves: 100, fps: 60 };
const COUNTS = ['frames', 'dropped', 'fired', 'blocked', 'afterOver', 'missed', 'cancelled', 'moves', 'touches', 'loads'];
const LISTS = ['reactions', 'gaps', 'idle', 'held'];

/** since = 測り始めた時刻、loads = そのあと画面が開き直された回数 */
export function meter(since = Date.now()) {
  return { since, beforeTap: null, ...Object.fromEntries(LISTS.map((k) => [k, []])), ...Object.fromEntries(COUNTS.map((k) => [k, 0])) };
}

/** 保存した計測を読み戻す。壊れていたらnull。 */
export function restoreMeter(raw) {
  const ok = (n) => Number.isFinite(n) && n >= 0;
  if (!raw || !ok(raw.since) || !COUNTS.every((k) => ok(raw[k]))) return null;
  if (!LISTS.every((k) => Array.isArray(raw[k]) && raw[k].length <= 1000 && raw[k].every(ok))) return null;
  const m = meter(raw.since);
  for (const k of COUNTS) m[k] = raw[k];
  for (const k of LISTS) m[k] = [...raw[k]];
  m.beforeTap = ok(raw.beforeTap) ? raw.beforeTap : null;
  m.idle = []; // 上限は開き直すたびに変わりうるので、測り直す
  return m;
}

const tenth = (n) => Math.round(n * 10) / 10;
function keep(list, n, max) { list.push(tenth(Math.max(0, n))); if (list.length > max) list.shift(); }

export function percentile(list, p) {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))];
}

/** 何も動いていないときのコマの速さ = iPhoneがこのページに許している上限。まだ分からなければnull。 */
export function limit(m) {
  if (m.idle.length < 6) return null;
  const fps = 1000 / percentile(m.idle, 0.5);
  return [30, 60, 120].find((n) => Math.abs(fps - n) / n < 0.15) ?? Math.round(fps);
}

/** 始めるタップの直前に呼ぶ。タップ前の上限を控え、タップ後を測り直す。 */
export function tapped(m) { m.beforeTap = limit(m); m.idle = []; }

export function addReaction(m, ms) { keep(m.reactions, ms, 1000); }

/** 動きがないときの間隔。上限を知るために使う。 */
export function addIdle(m, ms) {
  if (!(ms > 0)) return;
  keep(m.idle, ms, 30);
  if (m.held.length && limit(m)) for (const g of m.held.splice(0)) count(m, g);
}

/** 動いている間の間隔。上限が分かるまでは取っておき、分かってから数える。 */
export function addGap(m, ms) {
  if (!(ms > 0)) return;
  if (limit(m)) count(m, ms); else keep(m.held, ms, 300);
}

// 上限が30コマなら30コマを基準にする。上限のせいで遅いのと、処理が間に合わず落ちるのを混ぜない。
function count(m, ms) {
  const base = 1000 / Math.min(limit(m), TARGET.fps);
  m.frames++;
  m.dropped += Math.max(0, Math.round(ms / base) - 1);
  keep(m.gaps, ms, 600);
}

export function summary(m) {
  const total = m.frames + m.dropped, mid = percentile(m.gaps, 0.5), cap = limit(m);
  const dropRate = total ? m.dropped / total : null, reaction = percentile(m.reactions, 0.95);
  const limited = cap !== null && cap < TARGET.fps * 0.9; // 60コマ出せない状態では合否を決めない
  const judge = (v, good) => (v === null || cap === null || limited ? null : v <= good);
  return {
    cap, limited, fps: mid ? Math.round(1000 / mid) : null, dropRate, reaction, reactionMid: percentile(m.reactions, 0.5),
    enough: m.moves >= TARGET.moves, lost: m.missed + m.cancelled,
    reactionOk: judge(reaction, TARGET.reactionMs), smoothOk: judge(dropRate, TARGET.dropRate),
  };
}
