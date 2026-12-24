// Draws the app icons (public/icons/*.png) from the Tomoni mark: two speech bubbles whose overlap is white.
// Run: node scripts/make-icons.mjs (needs Chrome; set CHROME to its path if it is not in the usual place).
import { chromium } from "playwright-core";
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const mark = (scale) => `<g transform="translate(256 256) scale(${scale}) translate(-256 -256) translate(0 -19)">
  <circle cx="206" cy="232" r="122" fill="url(#b)"/><path fill="url(#b)" d="M150 330 Q128 372 90 394 Q150 388 190 351 Z"/>
  <circle cx="306" cy="280" r="122" fill="url(#g)"/><path fill="url(#g)" d="M362 378 Q384 420 422 442 Q362 436 322 399 Z"/>
  <g clip-path="url(#cl)"><circle cx="306" cy="280" r="122" fill="url(#l)"/></g></g>`;
const svg = (scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512"><defs>
  <linearGradient id="b" x1="90" y1="110" x2="320" y2="380" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#5d9dff"/><stop offset="1" stop-color="#7a5cf5"/></linearGradient>
  <linearGradient id="g" x1="200" y1="160" x2="430" y2="440" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#30e3b8"/><stop offset="1" stop-color="#10a9b0"/></linearGradient>
  <linearGradient id="l" x1="215" y1="170" x2="300" y2="345" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff"/><stop offset=".6" stop-color="#f3f7ff"/><stop offset="1" stop-color="#dff5ff"/></linearGradient>
  <radialGradient id="ga" cx="110" cy="80" r="340" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#4f8cff" stop-opacity=".4"/><stop offset="1" stop-color="#4f8cff" stop-opacity="0"/></radialGradient>
  <radialGradient id="gb" cx="440" cy="460" r="330" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#22d3a6" stop-opacity=".26"/><stop offset="1" stop-color="#22d3a6" stop-opacity="0"/></radialGradient>
  <clipPath id="cl"><circle cx="206" cy="232" r="122"/></clipPath></defs>
  <rect width="512" height="512" fill="#0b0d14"/><rect width="512" height="512" fill="url(#ga)"/><rect width="512" height="512" fill="url(#gb)"/>${mark(scale)}</svg>`;
const OUT = new URL("../public/icons/", import.meta.url).pathname;
const b = await chromium.launch({ executablePath: CHROME });
const p = await b.newPage({ viewport: { width: 512, height: 512 } });
for (const [name, size, scale] of [["icon-512", 512, 1.12], ["icon-192", 192, 1.12], ["apple-touch-icon", 180, 1.06], ["maskable-512", 512, 0.86], ["favicon-32", 32, 1.2]]) {
  await p.setViewportSize({ width: size, height: size });
  await p.setContent(`<style>html,body{margin:0;background:#0b0d14}svg{display:block;width:${size}px;height:${size}px}</style>${svg(scale)}`);
  await p.screenshot({ path: OUT + name + ".png", omitBackground: false });
  console.log(name, size);
}
await b.close();
