import test from 'node:test';
import assert from 'node:assert/strict';
import { COLORS } from '../src/colors.js';
const lin = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
const lum = (h) => { const [r, g, b] = lin(h); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const lab = ([r, g, b]) => { const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0514 * b), m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b), s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s]; };
// 赤と緑が見分けにくい見え方（Viénot 1999の近似）
const deutan = ([r, g, b]) => [0.2928 * r + 0.7072 * g, 0.2928 * r + 0.7072 * g, -0.0223 * r + 0.0223 * g + b].map((x) => Math.max(0, x));
const diff = (a, b, see = (x) => x) => { const p = lab(see(lin(a))), q = lab(see(lin(b))); return Math.hypot(...p.map((v, i) => v - q[i])); };
for (const [id, c] of Object.entries(COLORS)) test(`${c.label}: 数字が読め、隣の段と空きマスから見分けられる`, () => {
  const bad = [], need = (ok, what) => { if (!ok) bad.push(what); };
  c.tiles.forEach(([b, i], n) => { const k = contrast(b, i); need(k >= 4.5, `${n} 文字 ${k.toFixed(1)}`);
    for (const m of ['light', 'dark']) for (const [who, see] of [['', undefined], ['赤緑', deutan]]) { const d = diff(b, c[m].cell, see); need(d >= 0.1, `${n} ${m} 空きマスとの差${who} ${d.toFixed(3)}`); }
    if (n) for (const [who, see] of [['', undefined], ['赤緑', deutan]]) { const d = diff(b, c.tiles[n - 1][0], see); need(d >= 0.045, `${n - 1}→${n} 差${who} ${d.toFixed(3)}`); } });
  for (const m of ['light', 'dark']) { const u = c[m]; for (const k of ['ink', 'soft', 'good', 'bad']) need(contrast(u.bg, u[k]) >= 4.5, `${m} ${k}`); need(contrast(u.btn, u.ink) >= 4.5, `${m} btn`); need(contrast(u.board, '#ffffff') >= 4.5, `${m} board`); }
  assert.deepEqual(bad, []);
});
