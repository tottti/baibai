// 音。録音は使わず、計算で作る。波形は画面を開いたあとの空き時間に作っておき、鳴らすときは再生するだけ。

export const RATE = 32000;
// 5音の音階。どの組み合わせで重なっても濁らない。4,8,16…と進むほど高くなる。
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28];
export const pitch = (step) => 392 * 2 ** (SCALE[Math.min(SCALE.length - 1, Math.max(0, step))] / 12);
export const stepOf = (value) => Math.log2(value) - 2; // 4が最初の音

/** 木琴のような、やわらかい一音 */
export function pluck(freq, seconds = 0.42) {
  const n = Math.round(RATE * seconds), out = new Float32Array(n), w = 2 * Math.PI * freq / RATE;
  for (let i = 0; i < n; i++) {
    const t = i / RATE, attack = Math.min(1, t / 0.004), close = Math.min(1, (n - 1 - i) / (RATE * 0.03));
    const body = Math.sin(w * i) * Math.exp(-t * 11);
    const warm = 0.22 * Math.sin(w * 2 * i) * Math.exp(-t * 18);
    const knock = freq < 1200 ? 0.16 * Math.sin(w * 4 * i) * Math.exp(-t * 55) : 0;
    out[i] = 0.72 * attack * close * (body + warm + knock);
  }
  return out;
}

/** 布がすべるような、ごく短い音。明るさを少しずつ変えたものを数種類使い、同じ音の繰り返しを避ける。 */
export function slip(kind = 0, seconds = 0.085) {
  const n = Math.round(RATE * seconds), out = new Float32Array(n);
  let seed = 7919 * (kind + 1), low = 0, lower = 0, peak = 0;
  for (let i = 0; i < n; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const x = i / (n - 1), cut = (0.1 + 0.03 * kind) * (1 - 0.55 * x);
    low += cut * (seed / 0x3fffffff - 1 - low); lower += 0.02 * (low - lower);
    out[i] = (low - lower) * Math.sin(Math.PI * x) ** 2;
    peak = Math.max(peak, Math.abs(out[i]));
  }
  for (let i = 0; i < n; i++) out[i] /= peak;
  return out;
}

/** 1手で鳴らす音の並び。{ step, at(秒), gain } */
export function notes(values, reached = false) {
  if (reached) return [0, 2, 4, 5, 7, 9].map((s, i) => ({ step: s + 1, at: i * 0.075, gain: i === 5 ? 0.42 : 0.3 }));
  const used = new Set();
  return [...values].sort((a, b) => a - b).slice(0, 4).map((v, i) => {
    let step = stepOf(v);
    while (used.has(step)) step += 2;       // 同じ数が何組もできたら、上の音へ駆け上がる
    used.add(step);
    return { step, at: i * 0.05, gain: 0.42 * 0.86 ** i };
  });
}

const KINDS = 4, VOICES = 6, SLIP_GAIN = 0.045;

export function sound({ AudioContext: Ctx = globalThis.AudioContext, session = globalThis.navigator?.audioSession } = {}) {
  const raw = new Map(), ready = new Map();
  let ctx = null, master = null, on = true, voices = [], lastSlip = null, turn = 0, seen = { t: -1, at: 0 };
  const jobs = [...Array(KINDS).keys()].map((k) => [`s${k}`, () => slip(k)]).concat(SCALE.map((_, i) => [`n${i}`, () => pluck(pitch(i))]));
  function prepare() {                       // 1つずつ作り、画面の動きを止めない
    const job = jobs.shift();
    if (!job) { if (on && !ctx) open(); return; } // 音の出口も先に用意して、最初の一手を遅らせない
    raw.set(job[0], job[1]());
    setTimeout(prepare, 0);
  }
  function buffer(key) {
    if (!ready.has(key)) {
      const data = raw.get(key);
      if (!data) return null;
      const b = ctx.createBuffer(1, data.length, RATE);
      b.getChannelData(0).set(data);
      ready.set(key, b);
    }
    return ready.get(key);
  }
  function open() {
    if (!Ctx) return;
    // ほかのアプリの音楽を止めずに重ねる。消音モードでは鳴らない。
    try { if (session) session.type = 'ambient'; } catch { /* 対応していない環境 */ }
    ctx = new Ctx({ latencyHint: 'interactive' });
    master = ctx.createDynamicsCompressor();  // 重なっても割れないようにする
    master.threshold.value = -6; master.knee.value = 0; master.ratio.value = 12; master.attack.value = 0.002; master.release.value = 0.12;
    master.connect(ctx.destination);
    ready.clear(); voices = []; lastSlip = null; seen = { t: -1, at: 0 };
  }
  function start(key, gain, when) {
    const b = buffer(key);
    if (!b) return null;
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = b; g.gain.value = gain;
    src.connect(g); g.connect(master); src.start(when);
    const v = { src, g };
    src.onended = () => { voices = voices.filter((x) => x !== v); g.disconnect(); };
    return v;
  }
  function hush(v) {                         // ぷつっと切れないよう、短く絞って止める
    if (!v) return;
    try { v.g.gain.setTargetAtTime(0, ctx.currentTime, 0.012); v.src.stop(ctx.currentTime + 0.06); } catch { /* もう終わっている */ }
  }
  return {
    prepare,
    /** 音は入っているのに、まだ鳴らせない（iPhoneは一度タップするまで音を止めている） */
    get locked() { return on && !!Ctx && ctx?.state !== 'running'; },
    onchange: null,
    set(value) { on = value; if (!on && ctx) ctx.suspend?.().catch?.(() => {}); },
    /** 指が触れたり離れたりするたびに呼ぶ。止まっていれば動かす。 */
    wake(now = performance.now()) {
      if (!on || !Ctx) return;
      if (ctx && ctx.state === 'running') {
        // 動いているはずなのに時計が進まないことがある（bugs.webkit.org/show_bug.cgi?id=276016）。作り直す。
        if (ctx.currentTime === seen.t && now - seen.at > 1000) { ctx.close?.().catch?.(() => {}); ctx = null; }
        else if (ctx.currentTime !== seen.t) seen = { t: ctx.currentTime, at: now };
      } else seen = { t: -1, at: 0 };
      if (!ctx) open();
      if (ctx.state !== 'running') ctx.resume().then(() => this.onchange?.(), () => {});
    },
    rest() { if (ctx) ctx.suspend?.().catch?.(() => {}); },
    /** 1手分を鳴らす。joinsはできた数の一覧、meetは滑り終わるまでの秒数。 */
    play(joins, { reached = false, meet = 0.1, slide = true, from = 0 } = {}) {
      if (!on || !ctx || ctx.state !== 'running') return;
      if (from) joins = joins.filter((v) => v >= from); // 速い自動のときは、大きな数だけ
      const now = ctx.currentTime;
      hush(lastSlip); lastSlip = null;
      if (slide) lastSlip = start(`s${turn++ % KINDS}`, joins.length ? SLIP_GAIN * 0.7 : SLIP_GAIN, now);
      if (!joins.length) return;
      const at = now + Math.max(0, meet - (ctx.outputLatency || ctx.baseLatency || 0));
      const list = notes(joins, reached);
      while (voices.length && voices.length + list.length > VOICES) hush(voices.shift());
      for (const n of list) { const v = start(`n${Math.min(SCALE.length - 1, n.step)}`, n.gain, at + n.at); if (v) voices.push(v); }
    },
  };
}
