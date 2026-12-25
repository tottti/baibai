# 盤面の良さを学ぶ

自分どうしで何十万局も遊び、「この盤面からあと何点取れるか」の見込みを表にします。ほかの人のコードや重みは使っていません。

考え方は、公開されている研究にならっています。

- 6マスの形を4種類使う表と、1手ごとに見込みを直す学び方（Szubert & Jaśkowski 2014、Jaśkowski 2016）
- 重みごとに学ぶ速さを変える方法（Temporal Coherence）

工夫したのは次の点です。

- 16384ができたあとは、別の表に替える
- 終わりに近い盤面からも遊び始める。32768の手前は経験が足りずに崩れるので、8192の手前の盤面の数をすべて2倍にして、出発点に加える

```
gcc -O3 -march=native -DNT=4 -DTL=6 '-DSHAPES={{0,1,2,3,4,5},{4,5,6,7,8,9},{0,1,2,4,5,6},{4,5,6,8,9,10}}' -o train train.c -lm -lpthread
gcc -O3 -march=native -o count count.c -lm -lpthread
gcc -O3 -march=native -o play play.c -lm -lpthread
./train out.net 7000                # out.net.v ができる
COUNT=k.bin ./count out.net.v 400 300 200   # よく使う場所を数える
python3 quantize.py out.net.v table 5 .7    # table.gz ができる
./play out.net.v 100 5000 600       # 強さを測る
```
