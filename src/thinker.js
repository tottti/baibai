// 考える作業を、画面とは別の作業場（Worker）で動かす。作業場が使えないときだけ、少ない量で画面の側で考える。
import { solver } from './solver.js';

/** 作業場の中身。はじめは手で決めた式で考え、学んだ表を取り込めたら、そちらに替える */
function roomWork(solver) {
  const BOOK = 256 * 256 * 4; // はじめの部分は番号の表す値、残りは番号
  let best = solver(), learnt = false;
  async function table({ url, size, store }) {
    const cache = await caches.open(store + url).catch(() => null);
    let file = await cache?.match(url).then((r) => r?.blob());
    if (!file) {
      const res = await fetch(url);
      if (!res.ok) throw new Error(String(res.status));
      const parts = [], from = res.body.getReader(); let got = 0, told = 0;
      for (;;) { const { done, value } = await from.read(); if (done) break; parts.push(value); got += value.length; if (got - told > size / 50) { told = got; postMessage({ progress: got / size }); } }
      file = new Blob(parts);
      await cache?.put(url, new Response(file)).catch(() => {}); // 次からは電波なしでも使える
    }
    const all = new Uint8Array(BOOK + (1 << 28)), from = file.stream().pipeThrough(new DecompressionStream('gzip')).getReader(); let n = 0;
    for (;;) { const { done, value } = await from.read(); if (done) break; all.set(value, n); n += value.length; }
    if (n !== all.length) throw new Error('size');
    best = solver({ book: new Float32Array(all.buffer, 0, BOOK / 4), codes: all.subarray(BOOK) }); learnt = true;
    for (const k of await caches.keys().catch(() => [])) if (k.startsWith(store) && k !== store + url) await caches.delete(k);
  }
  onmessage = (e) => {
    const { id, cells, options, load } = e.data;
    if (load) table(load).then(() => postMessage({ learned: true }), async () => { await caches.delete(load.store + load.url).catch(() => {}); postMessage({ learned: false }); });
    else postMessage({ id, ...best(cells, learnt ? { ...options, ...options.table } : options) });
  };
}

export function thinker({ Room = globalThis.Worker, patience = 6000 } = {}) {
  let room = null, broken = !Room, here = null, last = 0, fails = 0, load = null, tell = () => {};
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
      const mine = room = new Room(URL.createObjectURL(new Blob([`(${roomWork})(${solver})`], { type: 'text/javascript' })));
      room.onerror = () => { if (room === mine) trouble(); };
      room.onmessage = (e) => {
        if (room !== mine) return;
        if (e.data.progress) { tell({ progress: Math.min(1, e.data.progress) }); return; }
        if (e.data.learned !== undefined) { if (!e.data.learned) load = null; tell({ learned: e.data.learned }); return; }
        const w = waiting.get(e.data.id); if (!w) return;
        fails = 0; waiting.delete(e.data.id); clearTimeout(w.timer); w.done(e.data);
      };
      if (load) room.postMessage({ load });
    } catch { room = null; broken = true; }
  }
  /** cells = 16マスの値。答えは { dir }。動かせなければdirはnull */
  function think(cells, options) {
    open();
    if (broken) return Promise.resolve(alone(cells));
    return new Promise((done) => { const id = ++last, w = { cells, options: { ...options, sound: undefined }, done }; waiting.set(id, w); send(id, w); });
  }
  /** 学んだ表を取り込む。取り込む間も、そのまま考えられる */
  think.learn = (from, onTell) => {
    if (load) return;
    const had = !!room; load = from; tell = onTell; open();
    if (broken) { load = null; tell({ learned: false }); } else if (had) room.postMessage({ load });
  };
  return think;
}
