// ルールだけを持つ部分。画面には触れない。Swift版を作るときの見本にもなる。
// 盤面は値の配列ではなくタイルの一覧で持つ。動きを描くには「どれがどこへ動いたか」が要るため。

export const SIZE = 4;
export const GOAL = 2048;
export const DIRS = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] };

/** state = { tiles:[{id,value,r,c}], score, best, nextId, moves, reached, over } */
export function newGame({ rng = Math.random, best = 0 } = {}) {
  let s = { tiles: [], score: 0, best, nextId: 1, moves: 0, reached: false, over: false };
  s = spawn(s, rng).state;
  return spawn(s, rng).state;
}

export function grid(state) {
  const g = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
  for (const t of state.tiles) g[t.r][t.c] = t;
  return g;
}

/** 新しいタイルを空きマスに1枚。2が90%、4が10%。 */
export function spawn(state, rng = Math.random) {
  const g = grid(state), empty = [];
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) if (!g[r][c]) empty.push([r, c]);
  if (!empty.length) return { state, tile: null };
  const [r, c] = empty[Math.floor(rng() * empty.length)];
  const tile = { id: state.nextId, value: rng() < 0.9 ? 2 : 4, r, c };
  return { state: { ...state, tiles: [...state.tiles, tile], nextId: state.nextId + 1 }, tile };
}

/** 1手分の滑りと合体。新しいタイルは足さない。元のstateは書き換えない。 */
export function slide(state, dir) {
  const d = DIRS[dir];
  if (!d) throw new Error(`unknown direction: ${dir}`);
  const g = grid(state), vertical = d[0] !== 0, toEnd = d[0] + d[1] > 0;
  const tiles = [], merges = [];
  let moved = false, gained = 0;
  for (let line = 0; line < SIZE; line++) {
    let slot = 0, last = null; // last = まだ合体していない直前のタイル
    for (let k = 0; k < SIZE; k++) {
      const along = toEnd ? SIZE - 1 - k : k;
      const t = vertical ? g[along][line] : g[line][along];
      if (!t) continue;
      if (last && last.value === t.value) {
        // tはlastの場所まで滑り、lastに吸収される。同じ1手ではもう合体しない。
        merges.push({ gone: t.id, into: last.id, r: last.r, c: last.c, value: t.value * 2 });
        last.value = t.value * 2;
        gained += last.value;
        last = null;
        moved = true;
        continue;
      }
      const pos = toEnd ? SIZE - 1 - slot : slot;
      const n = vertical ? { ...t, r: pos, c: line } : { ...t, r: line, c: pos };
      if (n.r !== t.r || n.c !== t.c) moved = true;
      tiles.push(n);
      last = n;
      slot++;
    }
  }
  return { tiles, merges, gained, moved };
}

export function canMove(state) {
  if (state.tiles.length < SIZE * SIZE) return true;
  const g = grid(state);
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    if (r + 1 < SIZE && g[r][c].value === g[r + 1][c].value) return true;
    if (c + 1 < SIZE && g[r][c].value === g[r][c + 1].value) return true;
  }
  return false;
}

/** 1手進める。動けない向きならmoved:falseで、stateはそのまま返す。 */
export function move(state, dir, rng = Math.random) {
  if (state.over) return { moved: false, state, merges: [], spawned: null, justReached: false };
  const { tiles, merges, gained, moved } = slide(state, dir);
  if (!moved) return { moved: false, state, merges: [], spawned: null, justReached: false };
  const score = state.score + gained;
  let next = { ...state, tiles, score, best: Math.max(state.best, score), moves: state.moves + 1 };
  const justReached = !state.reached && tiles.some((t) => t.value >= GOAL);
  if (justReached) next.reached = true;
  const { state: after, tile } = spawn(next, rng);
  next = { ...after, over: !canMove(after) };
  return { moved: true, state: next, merges, spawned: tile, justReached };
}

/** 保存した内容を読み戻す。壊れていたらnull。 */
export function restore(raw) {
  const int = (n, lo = 0) => Number.isSafeInteger(n) && n >= lo;
  if (!raw || !Array.isArray(raw.tiles) || raw.tiles.length < 1 || raw.tiles.length > SIZE * SIZE) return null;
  if (!int(raw.score) || !int(raw.best) || !int(raw.moves) || !int(raw.nextId, 1)) return null;
  const cells = new Set(), ids = new Set(), tiles = [];
  for (const t of raw.tiles) {
    if (!t || !int(t.id, 1) || t.id >= raw.nextId || !int(t.r) || !int(t.c) || t.r >= SIZE || t.c >= SIZE) return null;
    if (!int(t.value, 2) || !Number.isInteger(Math.log2(t.value))) return null;
    if (cells.has(t.r * SIZE + t.c) || ids.has(t.id)) return null;
    cells.add(t.r * SIZE + t.c); ids.add(t.id);
    tiles.push({ id: t.id, value: t.value, r: t.r, c: t.c });
  }
  const s = { tiles, score: raw.score, best: Math.max(raw.best, raw.score), nextId: raw.nextId, moves: raw.moves,
    reached: tiles.some((t) => t.value >= GOAL) || raw.reached === true, over: false };
  s.over = !canMove(s);
  return s;
}
