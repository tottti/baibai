// 考える作業を、画面とは別の作業場（Worker）で動かす。作業場が使えないときだけ、少ない量で画面の側で考える。
import { solver } from './solver.js';

const ROOM = `const best=(${solver})();onmessage=(e)=>{const{id,cells,options}=e.data;postMessage({id,...best(cells,options)})};`;

export function thinker({ Room = globalThis.Worker, patience = 4000 } = {}) {
  let room = null, broken = !Room, here = null, last = 0, fails = 0;
  const waiting = new Map();
  const alone = (cells) => (here ??= solver())(cells, { work: 20000, time: 30 });
  const send = (id, w) => { w.timer = setTimeout(trouble, patience); room.postMessage({ id, cells: w.cells, options: w.options }); };
  /** 返事が来ない。画面を離れている間に止められることもあるので、一度は作り直して聞き直す */
  function trouble() {
    try { room?.terminate(); } catch { /* もう止まっている */ }
    room = null; if (++fails > 1) broken = true;
    for (const w of waiting.values()) clearTimeout(w.timer);
    open();
    for (const [id, w] of [...waiting]) if (room) send(id, w); else { waiting.delete(id); w.done(alone(w.cells)); }
  }
  function open() {
    if (room || broken) return;
    try {
      const mine = room = new Room(URL.createObjectURL(new Blob([ROOM], { type: 'text/javascript' })));
      room.onerror = () => { if (room === mine) trouble(); };
      room.onmessage = (e) => { const w = waiting.get(e.data.id); if (!w || room !== mine) return; fails = 0; waiting.delete(e.data.id); clearTimeout(w.timer); w.done(e.data); };
    } catch { room = null; broken = true; }
  }
  /** cells = 16マスの値。答えは { dir }。動かせなければdirはnull */
  return function think(cells, options) {
    open();
    if (broken) return Promise.resolve(alone(cells));
    return new Promise((done) => { const id = ++last, w = { cells, options: { ...options, sound: undefined }, done }; waiting.set(id, w); send(id, w); });
  };
}
