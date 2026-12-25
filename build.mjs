// 2種類を作る。縮めたり変換したりはしない。
//   dist/trial/index.html … claude.aiで試すための1枚
//   docs/                 … GitHub Pagesに置く一式。ホーム画面からの起動と電波なしに対応
import { readFileSync, writeFileSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { COLORS, colorCss } from './src/colors.js';

const here = (f) => new URL(f, import.meta.url);
const read = (f) => readFileSync(here(`src/${f}`), 'utf8');
const plain = (f) => read(f).replace(/^import .*\n/gm, '').replace(/^export /gm, '');
const { name, colors } = JSON.parse(read('config.json'));
const c = COLORS[colors];
if (!c) throw new Error(`配色がない: ${colors}`);

const app = ['game.js', 'swipe.js', 'meter.js', 'sound.js', 'solver.js', 'thinker.js', 'app.js'].map((f) => `// ===== ${f} =====\n${plain(f)}`).join('\n');
const css = `\n${colorCss(colors)}\n${read('style.css')}`;
const siteHead = `<meta name="theme-color" media="(prefers-color-scheme: light)" content="${c.light.bg}">
<meta name="theme-color" media="(prefers-color-scheme: dark)" content="${c.dark.bg}">
<meta name="apple-mobile-web-app-title" content="${name}">
<meta name="robots" content="noindex">
<link rel="manifest" href="./manifest.webmanifest">
<link rel="apple-touch-icon" href="./icon-180.png">
<link rel="icon" href="./icon-192.png">`;
const page = ({ title, head, fit }) => read('index.html').replaceAll('{{title}}', title).replaceAll('{{name}}', name)
  .replace('{{fit}}', fit).replace('<!--{{head}}-->', head).replace('/*{{style}}*/', () => css).replace('/*{{app}}*/', () => `\n${app}`);

// 学んだ表。名前に中身の印を入れ、変わったら取り込み直されるようにする。試すための1枚には入れない
const table = readFileSync(here('table.gz')), tableName = `table-${createHash('sha256').update(table).digest('hex').slice(0, 10)}.bin`;
const withTable = (h, on) => h.replace('{{table}}', on ? `./${tableName}` : '').replace('{{tableMB}}', on ? (table.length / 1e6).toFixed(1) : '0');
mkdirSync(here('dist/trial/'), { recursive: true });
mkdirSync(here('docs/'), { recursive: true });
writeFileSync(here('dist/trial/index.html'), withTable(page({ title: '2048アプリ 試作', head: '<meta name="claude:search" content="スワイプで同じ数字のタイルを合体させる4×4の数字パズル、2048の試作。得点、1手戻す、新しいゲームのほか、設定で方向ボタンと軽さの計測を出せる。盤面の読み上げにも対応している。">', fit: '' }), false));

const html = withTable(page({ title: name, head: siteHead, fit: ', viewport-fit=cover' }), true);
for (const f of readdirSync(here('docs/'))) if (/^table-\w+\.bin$/.test(f) && f !== tableName) unlinkSync(here(`docs/${f}`));
writeFileSync(here(`docs/${tableName}`), table);
const manifest = JSON.stringify({ name, short_name: name, lang: 'ja', start_url: './', scope: './', display: 'standalone', orientation: 'portrait',
  background_color: c.light.bg, theme_color: c.light.bg,
  icons: [192, 512].map((n) => ({ src: `./icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose: 'any maskable' })) }, null, 2);
const t = c.tiles;
execFileSync('python3', ['-I', fileURLToPath(here('icon.py')), t[1][0], t[4][0], t[8][0], c.dark.board, fileURLToPath(here('docs'))]);
const icons = [180, 192, 512].map((n) => readFileSync(here(`docs/icon-${n}.png`)));
const version = [html, manifest, read('sw.js'), ...icons].reduce((h, x) => h.update(x), createHash('sha256')).digest('hex').slice(0, 12);
writeFileSync(here('docs/index.html'), html);
writeFileSync(here('docs/manifest.webmanifest'), manifest);
writeFileSync(here('docs/sw.js'), read('sw.js').replace('{{version}}', version));
console.log(`「${name}」${c.label} ${(Buffer.byteLength(html) / 1024).toFixed(1)} KB、版 ${version}`);
