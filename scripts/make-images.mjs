#!/usr/bin/env node
/**
 * 로고와 site.config.json(회사명 · 한 줄 설명)으로 이미지를 다시 만듭니다.
 *   - og-image.png          링크 미리보기 썸네일 (1200x630)
 *   - apple-touch-icon.png  아이폰 홈 화면 아이콘 (180x180)
 *   - favicon.ico           브라우저 탭 아이콘 (16 · 32 · 48)
 *
 *   node scripts/make-images.mjs [--font-dir <Pretendard otf 폴더>]
 *
 * Playwright(크로미움)가 필요합니다: npm i -D playwright && npx playwright install chromium
 * --font-dir 를 주지 않으면 Pretendard 를 jsDelivr CDN 에서 불러옵니다.
 * 회사명을 바꿨다면 이 스크립트를 실행한 뒤 site.config.json 의 ogImageVersion 을 1 올리고
 * `node scripts/apply-seo.mjs` 를 실행하세요.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

// 프로젝트에 설치된 playwright 를 먼저 쓰고, 없으면 전역 설치본(NODE_PATH)을 씁니다.
let chromium;
try { ({ chromium } = await import('playwright')); }
catch { ({ chromium } = createRequire(import.meta.url)('playwright')); }

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(readFileSync(join(ROOT, 'site.config.json'), 'utf8'));
const mark = readFileSync(join(ROOT, 'assets/brand/logo-mark.svg'), 'utf8');
const fi = process.argv.indexOf('--font-dir');
const fontBase = fi > -1
  ? pathToFileURL(resolve(process.argv[fi + 1])).href + '/'
  : 'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/public/static/';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fontCss = [['600', 'SemiBold'], ['800', 'ExtraBold']].map(([w, n]) =>
  `@font-face{font-family:P;font-weight:${w};src:url("${fontBase}Pretendard-${n}.otf") format("opentype")}`).join('');

// 어두운 썸네일 배경에서도 보이도록 밝은 타일 버전의 마크를 씁니다.
const markLight = mark
  .replace(/fill="#ffffff"/g, 'fill="__INK__"')
  .replace(/fill="#15171b"/g, 'fill="#ffffff"')
  .replace(/__INK__/g, '#15171b');

const ogHtml = `<!doctype html><html><head><meta charset="utf-8"><style>${fontCss}
*{margin:0;box-sizing:border-box}
body{width:1200px;height:630px;overflow:hidden;font-family:P,sans-serif;color:#fff;
  background:radial-gradient(900px 520px at 50% 18%,#2a2e36 0%,#15171b 62%);
  display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;position:relative}
.mark{width:132px;height:132px;margin-bottom:34px;filter:drop-shadow(0 18px 40px rgba(0,0,0,.45))}
.mark svg{width:100%;height:100%}
h1{font-size:112px;font-weight:800;letter-spacing:-4px;line-height:1}
p{margin-top:22px;font-size:42px;font-weight:600;color:#c9cdd4;letter-spacing:-1px}
.sub{position:absolute;bottom:58px;left:0;right:0;font-size:24px;font-weight:600;color:#7d838d;letter-spacing:0}
.bar{position:absolute;left:0;right:0;bottom:0;height:10px;background:#f2662f}
.doors{position:absolute;left:0;right:0;bottom:10px;height:96px;display:flex;gap:14px;justify-content:center;opacity:.07}
.doors i{display:block;width:120px;height:100%;background:#fff;border-radius:6px 6px 0 0}
</style></head><body>
<div class="doors">${'<i></i>'.repeat(9)}</div>
<div class="mark">${markLight}</div>
<h1>${esc(config.siteName)}</h1>
<p>${esc(config.tagline)}</p>
${config.ogSubline ? `<div class="sub">${esc(config.ogSubline)}</div>` : ''}
<div class="bar"></div>
</body></html>`;

// 아이콘: iOS가 모서리를 직접 둥글게 하므로 배경을 꽉 채운 버전
const fullBleed = mark.replace(/<rect width="64" height="64" rx="14"/, '<rect width="64" height="64" rx="0"');
const iconHtml = (svg, size) => `<!doctype html><html><head><style>*{margin:0}body{width:${size}px;height:${size}px;overflow:hidden;background:transparent}svg{width:${size}px;height:${size}px;display:block}</style></head><body>${svg}</body></html>`;

function ico(pngs) {
  const head = Buffer.alloc(6 + pngs.length * 16);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
  let offset = head.length;
  pngs.forEach(({ size, buf }, i) => {
    const o = 6 + i * 16;
    head.writeUInt8(size >= 256 ? 0 : size, o);
    head.writeUInt8(size >= 256 ? 0 : size, o + 1);
    head.writeUInt8(0, o + 2); head.writeUInt8(0, o + 3);
    head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6);
    head.writeUInt32LE(buf.length, o + 8); head.writeUInt32LE(offset, o + 12);
    offset += buf.length;
  });
  return Buffer.concat([head, ...pngs.map((p) => p.buf)]);
}

const browser = await chromium.launch();
async function shot(html, w, h, omitBackground = false) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  const buf = await page.screenshot({ type: 'png', omitBackground });
  await page.close();
  return buf;
}

writeFileSync(join(ROOT, 'og-image.png'), await shot(ogHtml, 1200, 630));
writeFileSync(join(ROOT, 'apple-touch-icon.png'), await shot(iconHtml(fullBleed, 180), 180, 180));
const pngs = [];
for (const size of [16, 32, 48]) pngs.push({ size, buf: await shot(iconHtml(mark, size), size, size, true) });
writeFileSync(join(ROOT, 'favicon.ico'), ico(pngs));
await browser.close();
console.log('완료: og-image.png, apple-touch-icon.png, favicon.ico');
