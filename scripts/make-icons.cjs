// Lagar PNG-ikon frå icons/icon.svg med Chromium (Playwright). Køyr: node scripts/make-icons.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
(async () => {
  const dir = path.join(__dirname, '..', 'icons');
  const svg = fs.readFileSync(path.join(dir, 'icon.svg'), 'utf8');
  const fullBleed = svg.replace('rx="112"', 'rx="0"');
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  const jobs = [
    ['icon-192.png', 192, svg, true],
    ['icon-512.png', 512, svg, true],
    ['icon-maskable-512.png', 512, fullBleed, false],
    ['apple-touch-icon.png', 180, fullBleed, false],
  ];
  for (const [name, size, src, transparent] of jobs) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<html><body style="margin:0;background:transparent">${src.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
    await page.screenshot({ path: path.join(dir, name), omitBackground: transparent, clip: { x: 0, y: 0, width: size, height: size } });
    console.log('skreiv', name);
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
