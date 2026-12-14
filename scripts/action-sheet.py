# Contact sheet of 50 ms action frames: python3 scripts/action-sheet.py <framesDir> <tag> <kind> <out.jpg> [every]
import sys, glob, json, os
from PIL import Image, ImageDraw, ImageFont
d, tag, kind, out = sys.argv[1:5]
every = int(sys.argv[5]) if len(sys.argv) > 5 else 1
files = sorted(glob.glob(os.path.join(d, f'{tag}-{kind}-*.png')))[::every]
try:
    log = json.load(open(os.path.join(d, f'{tag}-{kind}.json'))).get('log', [])[::every]
except Exception:
    log = []
cols, W, H = 6, 320, 180
rows = (len(files) + cols - 1) // cols
sheet = Image.new('RGB', (cols * W, rows * H + 40), (14, 18, 30))
dr = ImageDraw.Draw(sheet)
try:
    f1 = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 20)
    f2 = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 13)
except Exception:
    f1 = f2 = ImageFont.load_default()
dr.text((12, 9), f"{tag.upper()}  {kind}  (every {50*every} ms)", fill=(214, 255, 60), font=f1)
for i, f in enumerate(files):
    im = Image.open(f).convert('RGB').resize((W, H))
    x, y = (i % cols) * W, (i // cols) * H + 40
    sheet.paste(im, (x, y))
    s = log[i] if i < len(log) else {}
    lab = f"{i*50*every} ms  {s.get('phase','')}"
    dr.rectangle([x, y, x + W, y + 18], fill=(0, 0, 0))
    dr.text((x + 5, y + 2), lab, fill=(255, 255, 255), font=f2)
sheet.save(out, quality=80)
print(out, sheet.size)
