// おすすめの手を探す部分。新しいタイルの出方をすべて（2が90%、4が10%で）見込み、平均していちばん良くなる向きを選ぶ。
// 新しいタイルは運なので「必ず正解」ではない。画面の動きを止めないよう、別の作業場（Worker）に丸ごと渡せる1つの関数にしている。

export function solver(weights) {
  // 盤面は1行を16ビット（1マス4ビット、2の何乗か）にして4行で持つ。1行ごとの答えは先に全部計算しておく。
  const W = { empty: 270, merge: 700, order: 47, orderPow: 4, load: 11, loadPow: 3.5, alive: 200000, ...weights };
  const left = new Uint16Array(65536), right = new Uint16Array(65536), worth = new Float64Array(65536);
  const flip = (r) => ((r & 15) << 12) | ((r & 240) << 4) | ((r >> 4) & 240) | (r >> 12);
  const orderPow = Array.from({ length: 16 }, (_, n) => n ** W.orderPow), loadPow = Array.from({ length: 16 }, (_, n) => n ** W.loadPow);
  for (let row = 0; row < 65536; row++) {
    const c = [row >> 12, (row >> 8) & 15, (row >> 4) & 15, row & 15];
    // 左へ寄せる
    const out = []; let last = 0;
    for (const n of c) {
      if (!n) continue;
      if (last === n && n < 15) { out[out.length - 1] = n + 1; last = 0; } else { out.push(n); last = n; }
    }
    const to = ((out[0] ?? 0) << 12) | ((out[1] ?? 0) << 8) | ((out[2] ?? 0) << 4) | (out[3] ?? 0);
    left[row] = to; right[flip(row)] = flip(to);
    // 良さ：空きと合体できる組が多く、大きさの順に並び、小さな札が散らばっていないほど高い
    let empty = 0, merge = 0, load = 0, down = 0, up = 0;
    for (let i = 0; i < 4; i++) {
      if (!c[i]) empty++; else load += loadPow[c[i]];
      if (!i) continue;
      if (c[i] && c[i] === c[i - 1]) merge++;
      if (c[i - 1] > c[i]) down += orderPow[c[i - 1]] - orderPow[c[i]]; else up += orderPow[c[i]] - orderPow[c[i - 1]];
    }
    worth[row] = W.alive + W.empty * empty + W.merge * merge - W.order * Math.min(down, up) - W.load * load;
  }

  // 同じ盤面を二度調べないための控え
  let rare = 0.002; // これより起きにくい先は読まない。4が出る場合は、もう少し早く省く
  const SLOTS = 1 << 17, keyA = new Int32Array(SLOTS), keyB = new Int32Array(SLOTS), keyD = new Int32Array(SLOTS), kept = new Float64Array(SLOTS);
  let round = 0, nodes = 0, limit = 0, stopAt = 0, stopped = false;
  const turnA = (a, b) => { // 縦横を入れ替えた盤の上2行
    const p = a >>> 16, q = a & 65535, r = b >>> 16, s = b & 65535;
    return ((p & 0xf000) | ((q >> 4) & 0xf00) | ((r >> 8) & 0xf0) | (s >> 12)) << 16 | ((p << 4) & 0xf000) | (q & 0xf00) | ((r >> 4) & 0xf0) | ((s >> 8) & 15);
  };
  const turnB = (a, b) => { // 下2行
    const p = a >>> 16, q = a & 65535, r = b >>> 16, s = b & 65535;
    return (((p << 8) & 0xf000) | ((q << 4) & 0xf00) | (r & 0xf0) | ((s >> 4) & 15)) << 16 | ((p << 12) & 0xf000) | ((q << 8) & 0xf00) | ((r << 4) & 0xf0) | (s & 15);
  };
  const by = (table, x) => (table[x >>> 16] << 16) | table[x & 65535];
  const rows = (a, b) => worth[a >>> 16] + worth[a & 65535] + worth[b >>> 16] + worth[b & 65535];

  /** 自分の番：いちばん良い向きの値。動けなければ0 */
  function mine(a, b, depth, chance) {
    let top = 0;
    let x = by(left, a), y = by(left, b);
    if (x !== a || y !== b) top = Math.max(top, luck(x, y, depth, chance));
    x = by(right, a); y = by(right, b);
    if (x !== a || y !== b) top = Math.max(top, luck(x, y, depth, chance));
    const p = turnA(a, b), q = turnB(a, b);
    x = by(left, p); y = by(left, q);
    if (x !== p || y !== q) top = Math.max(top, luck(x, y, depth, chance)); // 良さは縦横を入れ替えても同じ
    x = by(right, p); y = by(right, q);
    if (x !== p || y !== q) top = Math.max(top, luck(x, y, depth, chance));
    return top;
  }
  /** 新しいタイルの番：出方ごとの平均 */
  function luck(a, b, depth, chance) {
    if (depth <= 0 || chance < rare) { nodes++; return rows(a, b) + rows(turnA(a, b), turnB(a, b)); }
    if (stopped) return 0;
    if (nodes > limit || ((nodes & 1023) < 8 && Date.now() > stopAt)) { stopped = true; return 0; }
    const slot = (Math.imul(a, 0x9e3779b1) ^ Math.imul(b ^ (b >>> 15), 0x85ebca6b)) >>> 15, tag = round * 64 + depth;
    if (keyA[slot] === a && keyB[slot] === b && keyD[slot] === tag) return kept[slot];
    let empty = 0;
    for (let s = 0; s < 32; s += 4) { if (!((a >>> s) & 15)) empty++; if (!((b >>> s) & 15)) empty++; }
    const two = chance * 0.9 / empty, four = chance * 0.1 / empty;
    let sum = 0;
    for (let s = 0; s < 32; s += 4) {
      if (!((a >>> s) & 15)) { const v = mine(a | (1 << s), b, depth - 1, two); sum += four < rare * 5 ? v : 0.9 * v + 0.1 * mine(a | (2 << s), b, depth - 1, four); }
      if (!((b >>> s) & 15)) { const v = mine(a, b | (1 << s), depth - 1, two); sum += four < rare * 5 ? v : 0.9 * v + 0.1 * mine(a, b | (2 << s), depth - 1, four); }
    }
    if (stopped) return 0;
    keyA[slot] = a; keyB[slot] = b; keyD[slot] = tag;
    return (kept[slot] = sum / empty);
  }

  /** cells = 左上から右へ16マスの値（空きは0）。動かせる向きがなければdirはnull */
  return function best(cells, { work = 300000, time = 400, unlikely = 0.002 } = {}) {
    let n = cells.map((v) => (v ? Math.round(Math.log2(v)) : 0));
    // 1マスに入るのは32768まで。65536以上があるときや、32768が2枚できて次へ進むときは、使っていない数を詰めて順番だけを保つ
    if (Math.max(...n) > 15 || n.filter((x) => x === 15).length > 1) {
      while (Math.max(...n) > 14) { let gap = 1; while (n.includes(gap)) gap++; if (gap >= Math.max(...n)) break; n = n.map((x) => (x > gap ? x - 1 : x)); }
    }
    const pack = (i) => (n[i] << 12) | (n[i + 1] << 8) | (n[i + 2] << 4) | n[i + 3];
    const a = (pack(0) << 16) | pack(4), b = (pack(8) << 16) | pack(12), p = turnA(a, b), q = turnB(a, b);
    const ways = [['left', a, b, left], ['right', a, b, right], ['up', p, q, left], ['down', p, q, right]]
      .map(([dir, x, y, t]) => ({ dir, moved: by(t, x) !== x || by(t, y) !== y, a: by(t, x), b: by(t, y), value: 0 })).filter((w) => w.moved);
    if (!ways.length) return { dir: null, depth: 0, nodes: 0 };
    nodes = 0; rare = unlikely; limit = work; stopAt = Date.now() + time; stopped = false;
    let depth = 0, pick = ways[0];
    // 浅い読みから1手ずつ深くし、時間か量の上限に来たらそこで止める
    while (depth < 14 && (ways.length > 1 || !depth)) {
      round = (round + 1) & 0xffffff;
      const values = [];
      for (const w of ways) { const v = luck(w.a, w.b, depth, 1); if (stopped) break; values.push(v); }
      // 途中までしか読めなくても、2つ以上比べられたなら、その中のいちばん良い向きにする
      if (stopped) { if (values.length > 1) pick = ways[values.indexOf(Math.max(...values))]; break; }
      ways.forEach((w, i) => { w.value = values[i]; });
      ways.sort((x, y) => y.value - x.value); pick = ways[0]; depth++;
    }
    return { dir: pick.dir, depth, nodes };
  };
}
