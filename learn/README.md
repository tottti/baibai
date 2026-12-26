# 盤面の良さを学ぶ

自分どうしで何十万局も遊び、「この盤面からあと何点取れるか」の見込みを表にします。ほかの人のコードや重みは使っていません。

考え方は、公開されている研究にならっています。

- 6マスの形を使う表と、対局を終わりからさかのぼって見込みを直す学び方（Szubert & Jaśkowski 2014、Jaśkowski 2016、Matsuzaki 2017）
- 重みごとに学ぶ速さを変える方法（Temporal Coherence）。仕上げは学ぶ速さを下げる
- 大きいタイルを1段下げて見る方法（tile-downgrading、Guei ほか 2021）

工夫したのは次の点です。

- 形は8種類。16384ができたあとは、別の表に替える
- 終わりに近い盤面からも遊び始める。8192の手前の盤面の数をすべて2倍にして、32768の手前の練習にする
- 32768ができたら、その下で使っていない最大の数を1つ詰め、16384までの盤として続きを遊ぶ。練習でも本番でも同じ見方をするので、32768のある盤面も学びに入る
- 先読みでは「4」が出る場合を省かない。省くと、32768の手前での成功が目に見えて減った

```
gcc -O3 -march=native -o train train.c -lm -lpthread
gcc -O3 -march=native -o play play.c -lm -lpthread
gcc -O3 -march=native -DTALLY -o tally play.c -lm -lpthread
./train out.net 7000                          # 学ぶ。LR=0.1 で仕上げ
COUNT=k.bin ./tally out.net 400 1000 600      # よく使う場所を数える
python3 quantize.py out.net k.bin table 80 .7 # table.gz ができる
CUT=0.0001 FOUR=1 ./play table.v 200 10000 6000   # 強さを測る
```
