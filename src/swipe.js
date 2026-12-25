// 指の動きを上下左右に変える部分。指を離すのを待たず、向きが決まった瞬間に1手とする。

export const START = 18;   // この距離(px)を動いたら向きを見る
export const DECIDE = 40;  // 斜めで迷っても、ここまで動いたら大きいほうに決める
export const FLICK = 10;   // 短くはじいて離したときの最小距離
const CLEAR = 1.35;        // 縦横の差がこれ以上ならすぐ決める

export function direction(dx, dy, { released = false } = {}) {
  const ax = Math.abs(dx), ay = Math.abs(dy), big = Math.max(ax, ay), small = Math.min(ax, ay);
  if (big < (released ? FLICK : START)) return null;
  if (!released && big < DECIDE && big < small * CLEAR) return null;
  return ax >= ay ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
}

/** 指ごとに覚えるので、両手の親指で交互に速く動かしても取りこぼさない。 */
export function swipeTracker({ onSwipe, onEnd = () => {} }) {
  const fingers = new Map();
  const fire = (f, e, released) => {
    const dir = direction(e.clientX - f.x, e.clientY - f.y, { released });
    if (dir) { f.fired = true; onSwipe(dir, e); }
  };
  const far = (f, e) => Math.max(Math.abs(e.clientX - f.x), Math.abs(e.clientY - f.y)) >= FLICK;
  return {
    down(e) { fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, fired: false, travelled: false }); },
    move(e) {
      const f = fingers.get(e.pointerId);
      if (!f) return;
      if (!f.travelled && far(f, e)) f.travelled = true;
      if (!f.fired) fire(f, e, false);
    },
    up(e) {
      const f = fingers.get(e.pointerId);
      if (!f) return;
      if (far(f, e)) f.travelled = true;
      if (!f.fired) fire(f, e, true);
      fingers.delete(e.pointerId);
      if (f.travelled) onEnd(f.fired ? 'fired' : 'missed');
    },
    cancel(e) {
      const f = fingers.get(e.pointerId);
      if (!f) return;
      fingers.delete(e.pointerId);
      onEnd(f.fired ? 'fired' : 'cancelled');
    },
  };
}
