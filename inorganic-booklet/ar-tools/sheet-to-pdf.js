// HTMLのプリントをA4 PDFにする。使い方: node sheet-to-pdf.js sheet.html out.pdf
const { chromium } = require('playwright'); const path = require('path');
const [src, out] = process.argv.slice(2);
(async () => { const b = await chromium.launch(); const p = await b.newPage();
  await p.goto('file://' + path.resolve(src)); await p.waitForTimeout(500);
  await p.pdf({ path: out, format: 'A4', preferCSSPageSize: true, printBackground: true }); await b.close(); })();
