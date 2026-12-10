// ARページを仮想カメラでテストする。縦向きで認識 → 横向きに回転 → 再認識 を確認。
// 使い方: ffmpeg -loop 1 -i cam.png -t 20 -r 15 -pix_fmt yuv420p cam.y4m   （cam.png = 白黒図を紙に置いたような画像）
//         (ARページのフォルダを http://localhost:8766/ で配信して)
//         node test-ar.js cam.y4m
const { chromium } = require('playwright');
const cam = process.argv[2];
(async () => {
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + cam] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  p.on('pageerror', e => console.log('err', e.message));
  await p.goto('http://localhost:8766/index.html'); await p.click('#go');
  const wait = async (tag) => { for (let i = 0; i < 20; i++) { await p.waitForTimeout(1000); if ((await p.textContent('#hint')).includes('色が付')) { console.log(tag, 'found', i); return; } } console.log(tag, 'NOT found'); };
  await wait('portrait'); await p.setViewportSize({ width: 844, height: 390 }); await wait('landscape');
  await p.screenshot({ path: 'ar-test.png' }); await b.close();
})();
