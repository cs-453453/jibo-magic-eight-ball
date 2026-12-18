#!/usr/bin/env node
// Development tool, not run on the robot: draws icon.png (330x330), the menu and store icon.
// The toy's face: a white disc with its 8 (two equal loops with cut corners) cut out, so the menu
// button's colour (manifest buttonColor) shows through as the ball. Classic Jibo icon style: a
// soft long shadow to the lower right on a transparent background; the glyph sits on (165, 180),
// where Jibo's menu puts a stock icon's centre.
// Needs Playwright with Chromium:  node tools/make-icon.mjs [path/to/node_modules/playwright]
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// One loop of the 8, a rectangle with its corners cut by c.
const loop = (x0, y0, x1, y1, c) =>
  `<path d="M${x0 + c} ${y0}H${x1 - c}L${x1} ${y0 + c}V${y1 - c}L${x1 - c} ${y1}H${x0 + c}L${x0} ${y1 - c}V${y0 + c}Z"/>`;
// Drawn in a 200x200 box; black in the mask is cut out of the disc.
const GLYPH = `<defs><mask id="m"><rect width="200" height="200" fill="#fff"/>
  <g fill="none" stroke="#000" stroke-width="11">${loop(72, 57, 128, 100, 13)}${loop(72, 100, 128, 143, 13)}</g></mask></defs>
  <circle cx="100" cy="100" r="95" fill="#fff" mask="url(#m)"/>`;

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { chromium } = require(process.argv[2] || 'playwright');
const glyph = 'data:image/svg+xml;base64,' + Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">${GLYPH}</svg>`).toString('base64');

const browser = await chromium.launch();
const page = await browser.newPage();
const data = await page.evaluate(async (src) => {
  const W = 330, H = 300, BOX = 190, X = 165 - BOX / 2, Y = 165 - BOX / 2, LONG = 140;
  const g = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = src; });
  const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const silhouette = canvas(BOX, BOX), bx = silhouette.getContext('2d');
  bx.drawImage(g, 0, 0, BOX, BOX); bx.globalCompositeOperation = 'source-in'; bx.fillRect(0, 0, BOX, BOX);
  const shadow = canvas(W, H), sx = shadow.getContext('2d');
  for (let d = 0; d <= LONG; d++) sx.drawImage(silhouette, X + d, Y + d);
  sx.globalCompositeOperation = 'destination-in';
  const fade = sx.createLinearGradient(165, 165, 165 + LONG, 165 + LONG);
  fade.addColorStop(0, 'rgba(0,0,0,1)'); fade.addColorStop(1, 'rgba(0,0,0,0)');
  sx.fillStyle = fade; sx.fillRect(0, 0, W, H);
  const out = canvas(W, W), ctx = out.getContext('2d');
  ctx.globalAlpha = 0.2; ctx.drawImage(shadow, 0, (W - H) / 2); ctx.globalAlpha = 1;
  ctx.drawImage(g, X, Y + (W - H) / 2, BOX, BOX);
  return out.toDataURL('image/png');
}, glyph);
writeFileSync(join(ROOT, 'icon.png'), Buffer.from(data.split(',')[1], 'base64'));
await browser.close();
console.log('wrote icon.png (330x330)');
