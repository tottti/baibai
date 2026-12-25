# ばいばい

同じ数字を合わせて倍々に増やす、4×4の数字パズルです。iPhoneのホーム画面に追加して、電波なしでも遊べます。

広告、ログイン、利用状況の収集はありません。盤面と得点は、遊んでいる端末の中だけに保存されます。

## 作り

- `src/game.js` ルール
- `src/swipe.js` 指の動きを上下左右に変える
- `src/meter.js` 軽さの計測
- `src/sound.js` 音。録音は使わず計算で作る
- `src/app.js` 画面
- `src/sw.js` 電波なしで開くための控え
- `src/colors.js` 配色。名前と配色は `src/config.json` で選ぶ

## 組み立て

Node.jsと、アイコンを描くためのPython（Pillow）を使います。

```
npm install
npm test
```

`docs/` がGitHub Pagesに置く一式、`dist/trial/` は1枚で試すための版です。

ルールは2014年のGabriele Cirulliさんの「2048」で広まった遊びにならい、コードと見た目は新しく作りました。
