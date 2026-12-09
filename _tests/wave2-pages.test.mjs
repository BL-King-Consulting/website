// Checks for FOC_012 Wave 2 pages, CMMC Cost Calculator quote/order form (INIT-0006),
// and booking funnel wiring (INIT-0020).
// Run with: node --test _tests/wave2-pages.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const WAVE2_PAGES = [
  { file: 'compare/index.md', permalink: '/compare/' },
  { file: 'compare/cmmc-in-a-box-vs-diy/index.md', permalink: '/compare/cmmc-in-a-box-vs-diy/' },
  { file: 'services/index.md', permalink: '/services/' },
  { file: 'catalog/index.md', permalink: '/catalog/' },
];

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function splitFrontMatter(src) {
  const m = src.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  assert.ok(m, 'Missing YAML front matter');
  return { fm: m[1], body: m[2] };
}

function fmField(fm, key) {
  const m = fm.match(new RegExp(`^${key}:\\s*(.+)$`, 'm'));
  return m ? m[1].trim().replace(/^["']|["']$/g, '') : null;
}

test('all four Wave 2 pages exist with expected permalinks and valid hero/og images', () => {
  for (const { file, permalink } of WAVE2_PAGES) {
    const abs = path.join(ROOT, file);
    assert.ok(fs.existsSync(abs), `Missing ${file}`);
    const { fm } = splitFrontMatter(read(file));
    assert.equal(fmField(fm, 'permalink'), permalink, `${file}: permalink mismatch`);
    assert.equal(fmField(fm, 'layout'), 'page', `${file}: layout must be page`);
    assert.equal(fmField(fm, 'extra_css'), '/assets/css/wave2.css', `${file}: missing wave2.css`);

    for (const imgKey of ['hero_image', 'og_image']) {
      const imgPath = fmField(fm, imgKey);
      assert.ok(imgPath, `${file}: missing ${imgKey}`);
      const onDisk = path.join(ROOT, imgPath.replace(/^\//, ''));
      assert.ok(fs.existsSync(onDisk), `${file}: ${imgKey} does not exist on disk: ${imgPath}`);
    }
  }
});

test('all internal links on Wave 2 pages resolve to existing pages in the repo', () => {
  for (const { file } of WAVE2_PAGES) {
    const { body } = splitFrontMatter(read(file));
    const links = new Set();
    for (const m of body.matchAll(/href="(\/[^"#?]*)"/g)) links.add(m[1]);
    for (const m of body.matchAll(/\]\((\/[^)#?]*)\)/g)) links.add(m[1]);

    for (const route of links) {
      const clean = route.replace(/^\/|\/$/g, '');
      const candidates = [
        path.join(ROOT, clean, 'index.md'),
        path.join(ROOT, clean, 'index.html'),
        path.join(ROOT, `${clean}.md`),
        path.join(ROOT, `${clean}.html`),
      ];
      const exists = candidates.some(c => fs.existsSync(c));
      assert.ok(exists, `${file}: broken internal link ${route}`);
    }
  }
});

test('Wave 2 pages comply with RULES.md (no emojis, prices, control counts, pilot counts, or Department of War)', () => {
  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  const priceRe = /\$\d/;
  const controlCountRe = /\b(92|18|110)\s+(of\s+110\s+)?controls?\b/i;
  const pilotCountRe = /\b3\s*(of|\/)\s*3\b|100%\s*(first[- ]attempt\s*)?pass/i;
  const dowRe = /Department of War/i;

  for (const { file } of WAVE2_PAGES) {
    const src = read(file);
    assert.ok(!emojiRe.test(src), `${file}: contains emoji/iconography (RULES.md #21)`);
    assert.ok(!priceRe.test(src), `${file}: contains hardcoded dollar figure (RULES.md #3)`);
    assert.ok(!controlCountRe.test(src), `${file}: contains control count (RULES.md #2)`);
    assert.ok(!pilotCountRe.test(src), `${file}: contains pilot count or pass-rate % (RULES.md #1)`);
    assert.ok(!dowRe.test(src), `${file}: uses forbidden Department of War phrasing (RULES.md #8)`);
  }
});

test('calculator order form (INIT-0006) and booking CTA (INIT-0020) are wired on all Wave 2 pages and /compliance/cmmc/', () => {
  const config = read('_config.yml');
  assert.match(config, /^cmmc_calculator_src:\s*"https:\/\/assets\.blking\.net\/cloudflare-pkg\/dist\/blkc-calculator\.js"/m);
  assert.match(config, /^booking_url:\s*"https:\/\/api\.leadconnectorhq\.com\/widget\/bookings\/prospect-call-9755"/m);

  const calcInclude = read('_includes/calculator-order-form.html');
  assert.match(calcInclude, /<blkc-calculator/);
  assert.match(calcInclude, /site\.cmmc_calculator_src/);
  assert.match(calcInclude, /formsubmit\.co\/\{\{\s*site\.company_email\s*\}\}/);
  assert.match(calcInclude, /SMS Consent/);
  assert.match(calcInclude, /data-booking-link/);
  assert.match(calcInclude, /\/assets\/js\/calculator-funnel\.js/);

  const bookingInclude = read('_includes/booking-cta.html');
  assert.match(bookingInclude, /site\.booking_url/);
  assert.match(bookingInclude, /data-booking-link/);

  for (const { file } of [...WAVE2_PAGES, { file: 'compliance/cmmc/index.md' }]) {
    const src = read(file);
    assert.match(src, /\{%\s*include\s+calculator-order-form\.html/, `${file}: missing calculator-order-form.html include`);
  }

  for (const { file } of WAVE2_PAGES) {
    const src = read(file);
    assert.match(src, /\{%\s*include\s+booking-cta\.html/, `${file}: missing booking-cta.html include`);
  }
});
