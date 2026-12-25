# 使い方: python3 -I icon.py <薄い色> <中の色> <重なりの色> <地の色> <出力フォルダ>
# 2枚のタイルが重なって新しい色になる絵。数字は入れない。4倍で描いて縮める。
import sys
from PIL import Image, ImageDraw
a, b, mix, ground, out = sys.argv[1:6]
S = 2048
def tile(box):
    m = Image.new('L', (S, S), 0)
    ImageDraw.Draw(m).rounded_rectangle([int(v * S) for v in box], radius=int(.095 * S), fill=255)
    return m
# 中央80%に収め、丸く切り抜かれても欠けない
m1, m2 = tile((.17, .17, .62, .62)), tile((.38, .38, .83, .83))
img = Image.new('RGB', (S, S), ground)
img.paste(a, mask=m1); img.paste(b, mask=m2)
both = Image.new('L', (S, S), 0); both.paste(m1, mask=m2)
img.paste(mix, mask=both)
for n in (180, 192, 512): img.resize((n, n), Image.LANCZOS).save(f'{out}/icon-{n}.png', optimize=True)
