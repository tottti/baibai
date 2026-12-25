// 置き場所に置く一式。電波なしの動きは、控えの仕組みをまねた環境で確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync, readdirSync } from 'node:fs';
const dir = new URL('../docs/', import.meta.url), text = (f) => readFileSync(new URL(f, dir), 'utf8');

function worker(code, store) {
  const on = {}, base = 'https://host.test/game/', net = { up: true, calls: 0 };
  const abs = (r) => new URL(typeof r === 'string' ? r : r.url, base).href.replace(/\?.*$/, '');
  class Req { constructor(u) { this.url = new URL(u, base).href; } }
  const get = async (r) => { net.calls++; if (!net.up) throw new Error('offline'); return { from: 'net', url: abs(r) }; };
  const caches = {
    open: async (n) => { const m = store[n] ??= new Map(); return { addAll: async (rs) => { for (const r of rs) m.set(abs(r), { from: n, url: (await get(r)).url }); }, match: async (r) => m.get(abs(r)) }; },
    keys: async () => Object.keys(store), delete: async (n) => delete store[n] };
  const self = { addEventListener: (t, f) => { on[t] = f; }, skipWaiting: async () => {}, clients: { claim: async () => {} }, location: { origin: 'https://host.test' } };
  vm.runInNewContext(code, { self, caches, Request: Req, URL, fetch: get, Promise });
  const wait = async (t) => { let p; on[t]({ waitUntil: (x) => { p = x; } }); await p; };
  const go = async (path, mode = 'no-cors', method = 'GET') => { let p = null; on.fetch({ request: { url: new URL(path, base).href, mode, method }, respondWith: (x) => { p = x; } }); return p && await p; };
  return { wait, go, net };
}

test('一度開けば、電波なしでも画面とアイコンが開く', async () => {
  const store = {}, w = worker(text('sw.js'), store); await w.wait('install'); await w.wait('activate');
  w.net.up = false;
  for (const [p, mode] of [['./', 'navigate'], ['./index.html', 'navigate'], ['./?source=home', 'navigate'], ['./icon-180.png'], ['./manifest.webmanifest']]) assert.match((await w.go(p, mode)).from, /^sliding-numbers-/, p);
  assert.equal(await w.go('https://other.test/x'), null, '別サイトには触らない'); assert.equal(await w.go('./', 'cors', 'POST'), null);
});

test('新しい版を入れると古い控えだけ消え、保存した盤面には触らない', async () => {
  const store = { 'someone-else': new Map() }, code = text('sw.js');
  const a = worker(code, store); await a.wait('install'); await a.wait('activate');
  const b = worker(code.replace(/VERSION = '\w+'/, "VERSION = 'next'"), store); await b.wait('install'); await b.wait('activate');
  assert.deepEqual(Object.keys(store).sort(), ['sliding-numbers-next', 'someone-else']); assert.doesNotMatch(code, /localStorage|indexedDB/);
});

test('必要なファイルがそろい、外への通信がなく、場所が変わっても開ける', () => {
  const files = readdirSync(dir), html = text('index.html'), m = JSON.parse(text('manifest.webmanifest'));
  for (const f of text('sw.js').match(/'\.\/[^']+'/g).map((s) => s.slice(3, -1))) assert.ok(files.includes(f), f);
  assert.equal(m.display, 'standalone'); assert.equal(m.start_url, './'); assert.equal(m.icons.length, 2);
  assert.match(html, /viewport-fit=cover/); assert.match(html, /safe-area-inset-top/); assert.match(html, /apple-touch-icon/);
  assert.deepEqual(html.match(/(?:src|href)="(?!\.\/)[^"]*"/g), null); assert.doesNotMatch(html, /\{\{/); assert.equal(html.match(/fetch\(/g).length, 1, '取りに行くのは、同じ場所に置いた学んだ表だけ'); assert.doesNotMatch(html, /XMLHttp|sendBeacon/);
  assert.ok(files.includes(html.match(/TABLE = '\.\/([\w-]+\.bin)'/)[1])); assert.equal(files.filter((f) => f.endsWith('.bin')).length, 1); assert.doesNotMatch(text('sw.js'), /\.bin/);
  assert.equal(readFileSync(new URL('icon-180.png', dir)).readUInt32BE(16), 180);
});
