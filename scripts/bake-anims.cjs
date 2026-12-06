// Bakes every Mixamo FBX the manifest uses into public/models/anims/anims.json + anims.bin, so the game
// downloads a few hundred KB instead of 13 MB of FBX and skips unpacking them on every load.
// Run with the dev server up (npm run dev -- --host 127.0.0.1 --port 5295):  npm run bake-anims
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
(async () => {
  const url = process.argv[2] || 'http://127.0.0.1:5295/';
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.goto(url);
  const { index, data } = await p.evaluate(async () => {
    const m = await import('/src/game/view/mixamo.ts');
    return m.bakePack();
  });
  await b.close();
  const dir = path.join(__dirname, '..', 'public', 'models', 'anims');
  const bin = Buffer.alloc(data.length * 2);
  data.forEach((v, i) => bin.writeInt16LE(Math.max(-32768, Math.min(32767, v)), i * 2));
  fs.writeFileSync(path.join(dir, 'anims.bin'), bin);
  fs.writeFileSync(path.join(dir, 'anims.json'), JSON.stringify(index));
  console.log(`baked ${Object.keys(index.files).length} files, ${(bin.length / 1024).toFixed(0)} KB`);
})();
