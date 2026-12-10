// 使い方: (このフォルダで) npm i mind-ar@1.2.5 --ignore-scripts
//         python3 -m http.server 8765 &   ← このフォルダを配信
//         node compile-target.js <配信フォルダからの target.jpg の相対パス> <出力 .mind パス>
// Playwright の Chromium が必要（require('playwright')）。
const { chromium } = require('playwright'); const fs = require('fs');
const [src, out] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  await p.goto('http://localhost:8765/compile-target.html'); await p.waitForFunction('window.ready');
  const s = await p.evaluate((src) => window.run(src), src);
  fs.writeFileSync(out, Buffer.from(s, 'base64')); console.log('wrote', out, fs.statSync(out).size); await b.close();
})();
