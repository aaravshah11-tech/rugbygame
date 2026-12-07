# Contact sheet of pass frames: python3 scripts/pass-sheet.py <dir> <tag> <kind> <out.jpg> [title]
import sys, glob, json, os
from PIL import Image, ImageDraw, ImageFont
d, tag, kind, out = sys.argv[1:5]
title = sys.argv[5] if len(sys.argv) > 5 else f'{tag} {kind}'
files = sorted(glob.glob(os.path.join(d, f'{tag}-{kind}-*.png')))
info = json.load(open(os.path.join(d, f'{tag}-{kind}.json')))
cols, W, H = 7, 400, 225
rows = (len(files) + cols - 1) // cols
sheet = Image.new('RGB', (cols * W, rows * H + 44), (18, 26, 48))
dr = ImageDraw.Draw(sheet)
try:
    f1 = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 22)
    f2 = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 16)
except Exception:
    f1 = f2 = ImageFont.load_default()
m = info['meta']
dr.text((12, 10), f"{title}   ({m['passer']} to {m['receiver']}, {m['span']} m, running {m['speed']} m/s)", fill=(223, 214, 174), font=f1)
for i, f in enumerate(files):
    im = Image.open(f).convert('RGB').resize((W, H))
    x, y = (i % cols) * W, (i // cols) * H + 44
    sheet.paste(im, (x, y))
    s = info['speeds'][i]
    lab = f"{i*50} ms  {s['v']} m/s  {s['st']}"
    dr.rectangle([x, y, x + W, y + 22], fill=(0, 0, 0))
    dr.text((x + 6, y + 2), lab, fill=(235, 143, 72) if s['st'] == 'pass' else (255, 255, 255), font=f2)
sheet.save(out, quality=86)
print(out, sheet.size)
