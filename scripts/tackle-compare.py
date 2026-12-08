# Before vs after strip for one tackle type: python3 scripts/tackle-compare.py <beforeDir> <afterDir> <kind> <out.jpg> <title> [stepMs]
import sys, json, os
from PIL import Image, ImageDraw, ImageFont
bd, ad, kind, out, title = sys.argv[1:6]
step = int(sys.argv[6]) if len(sys.argv) > 6 else 150
F = lambda n: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', n)
f1, f2 = F(24), F(15)
W, H = 320, 180
cols = 9
times = [i * step for i in range(cols)]
sheet = Image.new('RGB', (cols * W + 110, 2 * H + 90), (18, 26, 48))
dr = ImageDraw.Draw(sheet)
dr.text((12, 10), title, fill=(223, 214, 174), font=f1)
for r, (d, tag, lab, col) in enumerate([(bd, 'before', 'BEFORE', (200, 200, 200)), (ad, 'after', 'AFTER', (235, 143, 72))]):
    log = json.load(open(os.path.join(d, f'{tag}-{kind}.json')))['log']
    y = 50 + r * (H + 20)
    dr.text((10, y + H // 2 - 10), lab, fill=col, font=f1 if False else F(20))
    for i, t in enumerate(times):
        p = os.path.join(d, f'{tag}-{kind}-{t:04d}.png')
        if not os.path.exists(p): continue
        im = Image.open(p).convert('RGB')
        # crop the middle of the frame (the contact zone) a little tighter
        w, h = im.size
        im = im.crop((int(w * 0.12), int(h * 0.12), int(w * 0.88), int(h * 0.88))).resize((W, H))
        x = 110 + i * W
        sheet.paste(im, (x, y))
        s = log[t // 50] if t // 50 < len(log) else {}
        dr.rectangle([x, y, x + W, y + 19], fill=(0, 0, 0))
        dr.text((x + 5, y + 2), f"{t} ms  gap {s.get('gap','')} m", fill=(255, 255, 255), font=f2)
sheet.save(out, quality=85)
print(out)
