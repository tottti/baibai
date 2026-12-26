// おすすめの手を探す部分。新しいタイルの出方をすべて（2が90%、4が10%で）見込み、平均していちばん良くなる向きを選ぶ。
// 新しいタイルは運なので「必ず正解」ではない。画面の動きを止めないよう、別の作業場（Worker）に丸ごと渡せる1つの関数にしている。

// 盤面の良さは2通りで見る。
//   学んだ表（learned）があるとき：自分どうしの対局から学んだ、6マスの形8種類の表。これから入る得点の見込みを表す。
//   ないとき：空き、合体できる組、並びを手で決めた式で点にする。表を取り込むまでと、取り込めない環境で使う。

export function solver(learned) {
  // 盤面は1行を16ビット（1マス4ビット、2の何乗か）にして4行で持つ。1行ごとの答えは先に全部計算しておく。
  const W = { empty: 270, merge: 700, order: 47, orderPow: 4, load: 11, loadPow: 3.5, alive: 200000 };
  const left = new Uint16Array(65536), right = new Uint16Array(65536), worth = new Float64Array(65536);
  const back = new Uint16Array(65536), gains = new Float64Array(65536); // 裏返した行、寄せたときに入る得点（学んだ表のときだけ使う）
  const flip = (r) => ((r & 15) << 12) | ((r & 240) << 4) | ((r >> 4) & 240) | (r >> 12);
  const orderPow = Array.from({ length: 16 }, (_, n) => n ** W.orderPow), loadPow = Array.from({ length: 16 }, (_, n) => n ** W.loadPow);
  for (let row = 0; row < 65536; row++) {
    const c = [row >> 12, (row >> 8) & 15, (row >> 4) & 15, row & 15];
    // 左へ寄せる
    const out = []; let last = 0, got = 0;
    for (const n of c) {
      if (!n) continue;
      if (last === n && (n < 15 || learned)) { out[out.length - 1] = Math.min(15, n + 1); got += 2 ** (n + 1); last = 0; } else { out.push(n); last = n; }
    }
    const to = ((out[0] ?? 0) << 12) | ((out[1] ?? 0) << 8) | ((out[2] ?? 0) << 4) | (out[3] ?? 0);
    left[row] = to; right[flip(row)] = flip(to); back[row] = flip(row); if (learned) gains[row] = got;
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
  let rare = 0.0001; // これより起きにくい先は読まない
  const SLOTS = 1 << 17, keyA = new Int32Array(SLOTS), keyB = new Int32Array(SLOTS), keyD = new Int32Array(SLOTS), kept = new Float64Array(SLOTS);
  const few4 = learned ? 1 : 5; let few = 0; // 4が出る場合。学んだ表では省かない（省くと32768の手前で弱くなった）
  let round = 0, nodes = 0, look = 0, limit = 0, stopAt = 0, stopped = false;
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

  // 学んだ表で見る。8種類の形を、上下左右の向きと裏返しの8通りずつ、あわせて64か所から引いて足す。
  // 16384ができてからは別の表に替える（その先は、同じ並びでも値打ちが変わるため）
  // 表は1か所1バイトの番号で、番号の表す値(book)は、段と形と1マス目の数ごとに別に持つ
  const codes = learned?.codes, book = learned?.book, S = 1 << 24;
  const at = (i) => book[((i >> 20) << 8) | codes[i]];
  const eight = (z, p, q, r, s) => at(z + (((r & 255) << 16) | s)) + at(z + S + (((q & 255) << 16) | r))
    + at(z + 2 * S + (((r & 0xfff) << 12) | (s & 0xfff))) + at(z + 3 * S + (((q & 0xfff) << 12) | (r & 0xfff)))
    + at(z + 4 * S + (((q & 0xf0) << 16) | ((r & 0xfff) << 8) | (s >> 8))) + at(z + 5 * S + (((q & 0xff0) << 12) | ((r & 0xf0) << 8) | (s & 0xfff)))
    + at(z + 6 * S + ((r << 8) | ((s >> 12) << 4) | ((s >> 4) & 15))) + at(z + 7 * S + (((q & 0xfff) << 12) | ((r & 15) << 8) | (s & 255)));
  const both = (z, a, b) => {
    const p = a >>> 16, q = a & 65535, r = b >>> 16, s = b & 65535, P = back[p], Q = back[q], R = back[r], T = back[s];
    return eight(z, p, q, r, s) + eight(z, s, r, q, p) + eight(z, P, Q, R, T) + eight(z, T, R, Q, P);
  };
  const has14 = (x) => x & (x << 1) & (x << 2) & 0x88888888; // 16384か32768のマスがある
  const has15 = (x) => x & (x << 1) & (x << 2) & (x << 3) & 0x88888888;
  /** 32768がある盤は、その下で使っていない最大の数を1つ詰め、16384までの盤として見る。32768を作った先も、練習した形で見られる */
  function shrink(a, b) {
    let seen = 0, gap = 14;
    for (let s = 0; s < 32; s += 4) seen |= (1 << ((a >>> s) & 15)) | (1 << ((b >>> s) & 15));
    while (gap && (seen >> gap) & 1) gap--;
    if (!gap) return known(a, b);
    let x = 0, y = 0;
    for (let s = 0; s < 32; s += 4) { const m = (a >>> s) & 15, n = (b >>> s) & 15; x |= (m > gap ? m - 1 : m) << s; y |= (n > gap ? n - 1 : n) << s; }
    return known(x, y);
  }
  const known = (a, b) => { const z = (has14(a) | has14(b)) !== 0 ? 8 * S : 0; return both(z, a, b) + both(z, turnA(a, b), turnB(a, b)); };
  const value = (a, b) => (!codes ? rows(a, b) + rows(turnA(a, b), turnB(a, b)) : (has15(a) | has15(b)) !== 0 ? shrink(a, b) : known(a, b));
  const gain = (a, b) => gains[a >>> 16] + gains[a & 65535] + gains[b >>> 16] + gains[b & 65535];

  /** 自分の番：いちばん良い向きの値。動けなければ0 */
  function mine(a, b, depth, chance) {
    let top = 0, g = gain(a, b);
    let x = by(left, a), y = by(left, b);
    if (x !== a || y !== b) top = Math.max(top, g + luck(x, y, depth, chance));
    x = by(right, a); y = by(right, b);
    if (x !== a || y !== b) top = Math.max(top, g + luck(x, y, depth, chance));
    const p = turnA(a, b), q = turnB(a, b);
    g = gain(p, q); x = by(left, p); y = by(left, q);
    if (x !== p || y !== q) top = Math.max(top, g + luck(x, y, depth, chance)); // 良さは縦横を入れ替えても同じ
    x = by(right, p); y = by(right, q);
    if (x !== p || y !== q) top = Math.max(top, g + luck(x, y, depth, chance));
    return top;
  }
  /** 新しいタイルの番：出方ごとの平均 */
  function luck(a, b, depth, chance) {
    if (stopped) return 0;
    const slot = (Math.imul(a, 0x9e3779b1) ^ Math.imul(b ^ (b >>> 15), 0x85ebca6b)) >>> 15;
    if (depth <= 0 || chance < rare) {
      if (codes && keyA[slot] === a && keyB[slot] === b && keyD[slot] === -1) return kept[slot];
      nodes++;
      if (!codes) return value(a, b);
      const v = value(a, b);
      if (keyD[slot] < round * 64) { keyA[slot] = a; keyB[slot] = b; keyD[slot] = -1; kept[slot] = v; }
      return v;
    }
    if (nodes > limit || (nodes >= look && (look = nodes + 512, Date.now() > stopAt))) { stopped = true; return 0; }
    const tag = round * 64 + depth;
    if (keyA[slot] === a && keyB[slot] === b && keyD[slot] === tag) return kept[slot];
    let empty = 0;
    for (let s = 0; s < 32; s += 4) { if (!((a >>> s) & 15)) empty++; if (!((b >>> s) & 15)) empty++; }
    const two = chance * 0.9 / empty, four = chance * 0.1 / empty;
    let sum = 0;
    for (let s = 0; s < 32; s += 4) {
      if (!((a >>> s) & 15)) { const v = mine(a | (1 << s), b, depth - 1, two); sum += four < few ? v : 0.9 * v + 0.1 * mine(a | (2 << s), b, depth - 1, four); }
      if (!((b >>> s) & 15)) { const v = mine(a, b | (1 << s), depth - 1, two); sum += four < few ? v : 0.9 * v + 0.1 * mine(a, b | (2 << s), depth - 1, four); }
    }
    if (stopped) return 0;
    keyA[slot] = a; keyB[slot] = b; keyD[slot] = tag;
    return (kept[slot] = sum / empty);
  }

  /** cells = 左上から右へ16マスの値（空きは0）。動かせる向きがなければdirはnull */
  return function best(cells, { work = 300000, time = 400, unlikely = 0.0001 } = {}) {
    let n = cells.map((v) => (v ? Math.round(Math.log2(v)) : 0));
    // 大きい数があるときは、使っていない数を詰めて順番だけを保つ。学んだ表は16384まで、手で決めた式は32768までの盤で見る
    const most = codes || Math.max(...n) > 15 || n.filter((x) => x === 15).length > 1 ? 14 : 15;
    for (let top = Math.max(...n); top > most; top--) { let gap = top - 1; while (gap && n.includes(gap)) gap--; if (!gap) break; n = n.map((x) => (x > gap ? x - 1 : x)); }
    const pack = (i) => (n[i] << 12) | (n[i + 1] << 8) | (n[i + 2] << 4) | n[i + 3];
    const a = (pack(0) << 16) | pack(4), b = (pack(8) << 16) | pack(12), p = turnA(a, b), q = turnB(a, b);
    const ways = [['left', a, b, left], ['right', a, b, right], ['up', p, q, left], ['down', p, q, right]]
      .map(([dir, x, y, t]) => ({ dir, moved: by(t, x) !== x || by(t, y) !== y, a: by(t, x), b: by(t, y), gain: gain(x, y), value: 0 })).filter((w) => w.moved);
    if (!ways.length) return { dir: null, depth: 0, nodes: 0 };
    nodes = 0; look = 0; rare = unlikely; few = unlikely * few4; limit = work; stopAt = Date.now() + time; stopped = false;
    let depth = 0, pick = ways[0];
    // 浅い読みから1手ずつ深くし、時間か量の上限に来たらそこで止める
    while (depth < 14 && (ways.length > 1 || !depth)) {
      round = (round + 1) & 0xffffff;
      const values = [];
      for (const w of ways) { const v = w.gain + luck(w.a, w.b, depth, 1); if (stopped) break; values.push(v); }
      // 途中までしか読めなくても、2つ以上比べられたなら、その中のいちばん良い向きにする
      if (stopped) { if (values.length > 1) pick = ways[values.indexOf(Math.max(...values))]; break; }
      ways.forEach((w, i) => { w.value = values[i]; });
      ways.sort((x, y) => y.value - x.value); pick = ways[0]; depth++;
    }
    return { dir: pick.dir, depth, nodes };
  };
}
