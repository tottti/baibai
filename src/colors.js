// 配色。使うものはconfig.jsonで選ぶ。tilesは2,4,8…131072までの順で（足りない分は最後の色）、[地の色, 文字の色]。
const D = '#3a1730', W = '#ffffff';
export const COLORS = {
  sakura: {
    label: '桜から海',
    light: { bg: '#fff6f4', ink: D, soft: '#80566f', board: '#4a2142', cell: '#5f3257', btn: '#f6dfe3', good: '#0b6b57', bad: '#b3203f' },
    dark: { bg: '#1d0f1c', ink: '#ffeef0', soft: '#c9a3b8', board: '#3a1a35', cell: '#4d2847', btn: '#43213d', good: '#7fe0c4', bad: '#ff9aae' },
    tiles: [['#fde4e6', D], ['#fbc6cd', D], ['#f79aa9', D], ['#f0768e', D], ['#cf2f63', W], ['#a92666', W], ['#96359a', W], ['#5f37a6', W], ['#3d5fd0', W], ['#1079ab', W], ['#0a7a66', W], ['#f7fbff', '#0b4a60']],
  },
  yoake: {
    label: '夜から朝焼け',
    light: { bg: '#f3f7f8', ink: '#132638', soft: '#4d6475', board: '#16212e', cell: '#223142', btn: '#d9e6ea', good: '#0b6b57', bad: '#b3301a' },
    dark: { bg: '#0c131c', ink: '#eaf4f6', soft: '#9db4c2', board: '#182432', cell: '#243446', btn: '#22354a', good: '#7fe0c4', bad: '#ffa28c' },
    tiles: [['#34557c', W], ['#33698f', W], ['#367a9f', '#ffffff'], ['#5fa3c2', '#0d2030'], ['#85bed1', '#0d2030'], ['#b0d8e0', '#0d2030'], ['#dcedec', '#0d2030'], ['#fdeccd', '#3a1c10'], ['#ffd29a', '#3a1c10'], ['#ffad74', '#3a1c10'], ['#f47a54', '#2d0f06'], ['#ffffff', '#b5321a'], ['#ffe066', '#3a2a05'], ['#8edb8a', '#0d2a12'], ['#1f9e93', '#03201d'], ['#2f62d9', W], ['#a02a86', W]],
  },
  matcha: {
    label: '抹茶と小豆',
    light: { bg: '#fbfaf1', ink: '#23301a', soft: '#5d6b4c', board: '#251b1d', cell: '#33282a', btn: '#e6ebd0', good: '#2c6632', bad: '#a02c3a' },
    dark: { bg: '#16180f', ink: '#f2f4e2', soft: '#b3bd9b', board: '#2b2124', cell: '#382c2f', btn: '#343b25', good: '#a5dc8c', bad: '#ff9ea4' },
    tiles: [['#f3f6df', '#23301a'], ['#dbe8b2', '#23301a'], ['#bcd684', '#23301a'], ['#97be5b', '#1c2712'], ['#6da043', '#121a0b'], ['#457a38', W], ['#2b6b52', W], ['#d9a08c', '#35131a'], ['#c0675f', '#1d0709'], ['#a93c46', W], ['#8d2467', W], ['#fff8ea', '#6f1c3a']],
  },
};
const NAMES = ['2', '4', '8', '16', '32', '64', '128', '256', '512', '1024', '2048', '4096', '8192', '16384', '32768', '65536', '131072'];
const vars = (o) => Object.entries(o).map(([k, v]) => `--${k}:${v}`).join(';');
export function colorCss(id) {
  const c = COLORS[id];
  return `:root{color-scheme:light;${vars(c.light)}}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){color-scheme:dark;${vars(c.dark)}}}
:root[data-theme=dark]{color-scheme:dark;${vars(c.dark)}}
${NAMES.map((_, n) => c.tiles[Math.min(n, c.tiles.length - 1)]).map(([b, i], n) => `.v${NAMES[n]}{background:${b};color:${i}}`).join('\n')}`;
}
