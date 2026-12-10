"""カラー写真から、ARで重ねる画像(color.jpg)と、印刷・認識用の白黒画像(target.jpg)を作る。
使い方: python3 make-target.py 元写真.jpg 出力フォルダ [--crop x0,y0,x1,y1]
"""
import sys, os
from PIL import Image, ImageOps, ImageEnhance
src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert("RGB")
if "--crop" in sys.argv:
    im = im.crop(tuple(int(v) for v in sys.argv[sys.argv.index("--crop") + 1].split(",")))
os.makedirs(out, exist_ok=True)
im.save(os.path.join(out, "color.jpg"), quality=90)
g = ImageEnhance.Contrast(ImageOps.autocontrast(ImageOps.grayscale(im), cutoff=1)).enhance(1.15)
g.save(os.path.join(out, "target.jpg"), quality=92)
print("size", im.size, "-> PlaneGeometry(1, %d / %d)" % (im.size[1], im.size[0]))
