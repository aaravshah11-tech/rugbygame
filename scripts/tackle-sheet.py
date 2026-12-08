# Contact sheet of tackle frames: python3 scripts/tackle-sheet.py <dir> <tag> <kind> <out.jpg> [title] [every]
import sys, glob, json, os
from PIL import Image, ImageDraw, ImageFont
d, tag, kind, out = sys.argv[1:5]
title = sys.argv[5] if len(sys.argv) > 5 else f'{tag} {kind}'
every = int(sys.argv[6]) if len(sys.argv) > 6 else 1
files = sorted(glob.glob(os.path.join(d, f'{tag}-{kind}-*.png')))[::every]
info = json.load(open(os.path.join(d, f'{tag}-{kind}.json')))
log = info['log'][::every]
cols, W, H = 6, 400, 225
rows = (len(files) + cols - 1) // cols
sheet = Image.new('RGB', (cols * W, rows * H + 44), (18, 26, 48))
dr = ImageDraw.Draw(sheet)
try:
    f1 = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 22)
    f2 = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 15)
except Exception:
    f1 = f2 = ImageFont.load_default()
m = info['meta']
dr.text((12, 10), f"{title}   ({m['tackler']} on {m['carrier']})", fill=(223, 214, 174), font=f1)
for i, f in enumerate(files):
    im = Image.open(f).convert('RGB').resize((W, H))
    x, y = (i % cols) * W, (i // cols) * H + 44
    sheet.paste(im, (x, y))
    s = log[i] if i < len(log) else {}
    lab = f"{i*50*every} ms  gap {s.get('gap','')}m  {s.get('tfx') or s.get('ts','')}"
    dr.rectangle([x, y, x + W, y + 20], fill=(0, 0, 0))
    dr.text((x + 6, y + 2), lab, fill=(235, 143, 72) if s.get('phase') != 'play' else (255, 255, 255), font=f2)
sheet.save(out, quality=84)
print(out, sheet.size)
