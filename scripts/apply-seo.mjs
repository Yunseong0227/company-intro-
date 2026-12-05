#!/usr/bin/env node
/**
 * site.config.json 을 읽어 모든 페이지 <head>에 제목 · 설명 · 링크 미리보기(OG) · 아이콘 태그를 넣습니다.
 *
 *   node scripts/apply-seo.mjs          → 페이지에 반영
 *   node scripts/apply-seo.mjs --check  → 반영이 필요한지만 확인 (필요하면 종료 코드 1)
 *
 * 외부 패키지 없이 Node 18 이상에서 동작합니다.
 * 각 페이지의 <!-- SEO:START --> ~ <!-- SEO:END --> 사이는 이 스크립트가 덮어쓰므로 직접 고치지 마세요.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(readFileSync(join(ROOT, 'site.config.json'), 'utf8'));
const CHECK = process.argv.includes('--check');

if (!/^https:\/\//.test(config.siteUrl)) {
  console.error('siteUrl 은 https:// 로 시작해야 합니다: ' + config.siteUrl);
  process.exit(1);
}

const esc = (s) => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// 한글 도메인도 브라우저·메신저가 읽을 수 있는 형태(punycode)로 바뀝니다.
const abs = (p) => new URL(p, config.siteUrl).href;

const START = '<!-- SEO:START · site.config.json 에서 자동 생성 (scripts/apply-seo.mjs) — 직접 수정하지 마세요 -->';
const END = '<!-- SEO:END -->';

// 블록 밖에 남아 있으면 지울 기존 태그 (중복 방지)
const STRIP = [
  /^[ \t]*<!-- SEO:START[\s\S]*?<!-- SEO:END -->[ \t]*\r?\n?/m,
  /^[ \t]*<title>[\s\S]*?<\/title>[ \t]*\r?\n?/gm,
  /^[ \t]*<meta\s+name="description"[^>]*>[ \t]*\r?\n?/gm,
  /^[ \t]*<meta\s+property="og:[^"]*"[^>]*>[ \t]*\r?\n?/gm,
  /^[ \t]*<meta\s+name="twitter:[^"]*"[^>]*>[ \t]*\r?\n?/gm,
  /^[ \t]*<meta\s+name="theme-color"[^>]*>[ \t]*\r?\n?/gm,
  /^[ \t]*<link\s+rel="(?:icon|shortcut icon|apple-touch-icon|canonical)"[^>]*>[ \t]*\r?\n?/gm,
];

function block(page) {
  const ogTitle = page.ogTitle || `${config.siteName} | ${config.tagline}`;
  const url = abs(page.path);
  const image = abs(config.ogImage) + (config.ogImageVersion ? `?v=${config.ogImageVersion}` : '');
  const alt = `${config.siteName} — ${config.tagline}`;
  const lines = [
    `<title>${esc(page.title)}</title>`,
    `<meta name="description" content="${esc(page.description)}" />`,
    `<link rel="canonical" href="${esc(url)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${esc(config.siteName)}" />`,
    `<meta property="og:locale" content="${esc(config.locale || 'ko_KR')}" />`,
    `<meta property="og:title" content="${esc(ogTitle)}" />`,
    `<meta property="og:description" content="${esc(page.description)}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<meta property="og:image" content="${esc(image)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${esc(alt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(ogTitle)}" />`,
    `<meta name="twitter:description" content="${esc(page.description)}" />`,
    `<meta name="twitter:image" content="${esc(image)}" />`,
    `<link rel="icon" href="/favicon.ico" sizes="32x32" />`,
    `<link rel="icon" href="/favicon.svg" type="image/svg+xml" />`,
    `<link rel="apple-touch-icon" href="/apple-touch-icon.png" />`,
    `<meta name="theme-color" content="${esc(config.themeColor || '#ffffff')}" />`,
  ];
  return ['  ' + START, ...lines.map((l) => '  ' + l), '  ' + END, ''].join('\n');
}

let changed = 0;
for (const page of config.pages) {
  const file = join(ROOT, page.file);
  const before = readFileSync(file, 'utf8');
  let html = before;
  for (const re of STRIP) html = html.replace(re, '');
  const anchor = html.match(/^[ \t]*<meta\s+name="viewport"[^>]*>[ \t]*\r?\n/m);
  if (!anchor) {
    console.error(`${page.file}: <meta name="viewport"> 를 찾지 못해 넣을 위치를 정할 수 없습니다.`);
    process.exit(1);
  }
  const at = anchor.index + anchor[0].length;
  html = html.slice(0, at) + block(page) + html.slice(at);
  if (html !== before) {
    changed++;
    if (!CHECK) writeFileSync(file, html);
    console.log(`${CHECK ? '갱신 필요' : '갱신'}: ${page.file}`);
  } else {
    console.log(`그대로: ${page.file}`);
  }
}

if (CHECK && changed) {
  console.error('\n메타 태그가 site.config.json 과 다릅니다. `node scripts/apply-seo.mjs` 를 실행하세요.');
  process.exit(1);
}
console.log(`\n완료 · 기준 주소 ${config.siteUrl}`);
