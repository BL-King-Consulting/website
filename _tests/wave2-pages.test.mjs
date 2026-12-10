// Checks for FOC_012 Wave 2 pages, CMMC Cost Calculator quote/order form (INIT-0006),
// and booking funnel wiring (INIT-0020).
// Run with: node --test _tests/wave2-pages.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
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

/**
 * Validate that a file on disk is a non-empty, supported, structurally valid image
 * with positive pixel dimensions (JPEG, PNG, WebP, GIF, or SVG).
 */
function assertValidImageFile(filePath, contextLabel) {
  assert.ok(fs.existsSync(filePath), `${contextLabel}: file does not exist on disk: ${filePath}`);
  const buf = fs.readFileSync(filePath);
  assert.ok(buf.length > 0, `${contextLabel}: image file is empty: ${filePath}`);
  const ext = path.extname(filePath).toLowerCase();

  if (ext === '.jpg' || ext === '.jpeg') {
    assert.ok(
      buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
      `${contextLabel}: invalid JPEG header in ${filePath}`
    );
    // Scan JPEG markers for a Start Of Frame (SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15)
    let offset = 2;
    let width = 0;
    let height = 0;
    while (offset + 4 <= buf.length) {
      if (buf[offset] !== 0xff) {
        offset++;
        continue;
      }
      while (offset < buf.length && buf[offset] === 0xff) offset++;
      if (offset >= buf.length) break;
      const marker = buf[offset++];
      if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue; // standalone markers
      if (offset + 2 > buf.length) break;
      const segLen = buf.readUInt16BE(offset);
      if (segLen < 2 || offset + segLen > buf.length) break;
      const isSOF =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSOF && segLen >= 7) {
        height = buf.readUInt16BE(offset + 3);
        width = buf.readUInt16BE(offset + 5);
        break;
      }
      offset += segLen;
    }
    assert.ok(
      width > 0 && height > 0,
      `${contextLabel}: could not decode positive JPEG dimensions in ${filePath}`
    );
    return;
  }

  if (ext === '.png') {
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    assert.ok(
      buf.length >= 24 && buf.subarray(0, 8).equals(pngSig),
      `${contextLabel}: invalid PNG signature in ${filePath}`
    );
    assert.equal(buf.toString('ascii', 12, 16), 'IHDR', `${contextLabel}: missing PNG IHDR chunk`);
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    assert.ok(width > 0 && height > 0, `${contextLabel}: invalid PNG dimensions in ${filePath}`);
    return;
  }

  if (ext === '.webp') {
    assert.ok(
      buf.length >= 16 &&
        buf.toString('ascii', 0, 4) === 'RIFF' &&
        buf.toString('ascii', 8, 12) === 'WEBP',
      `${contextLabel}: invalid WebP header in ${filePath}`
    );
    return;
  }

  if (ext === '.gif') {
    const hdr = buf.toString('ascii', 0, 6);
    assert.ok(hdr === 'GIF87a' || hdr === 'GIF89a', `${contextLabel}: invalid GIF header in ${filePath}`);
    const width = buf.readUInt16LE(6);
    const height = buf.readUInt16LE(8);
    assert.ok(width > 0 && height > 0, `${contextLabel}: invalid GIF dimensions in ${filePath}`);
    return;
  }

  if (ext === '.svg') {
    const text = buf.toString('utf8');
    assert.match(text, /<svg[\s>]/i, `${contextLabel}: invalid SVG root tag in ${filePath}`);
    return;
  }

  assert.fail(`${contextLabel}: unsupported image extension "${ext}" for ${filePath}`);
}

test('all four Wave 2 pages exist with expected permalinks and valid, decodable hero/og images', () => {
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
      assertValidImageFile(onDisk, `${file} (${imgKey})`);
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

test('calculator order form (INIT-0006) and booking CTA (INIT-0020) are wired with CAPTCHA, readiness gating, hero attribution, and exact Liquid includes', () => {
  const config = read('_config.yml');
  assert.match(config, /^cmmc_calculator_src:\s*"https:\/\/assets\.blking\.net\/cloudflare-pkg\/dist\/blkc-calculator\.js"/m);
  assert.match(config, /^booking_url:\s*"https:\/\/api\.leadconnectorhq\.com\/widget\/bookings\/prospect-call-9755"/m);

  const calcInclude = read('_includes/calculator-order-form.html');
  assert.match(calcInclude, /<blkc-calculator/);
  assert.match(calcInclude, /site\.cmmc_calculator_src/);
  assert.match(calcInclude, /formsubmit\.co\/\{\{\s*site\.company_email\s*\}\}/);
  assert.match(calcInclude, /name="_captcha"\s+value="true"/);
  assert.doesNotMatch(calcInclude, /name="_captcha"\s+value="false"/);
  assert.match(calcInclude, /name="Submission ID"/);
  assert.match(calcInclude, /data-calc-submit[^>]*disabled/);
  assert.match(calcInclude, /data-calc-status/);
  assert.match(calcInclude, /data-calc-fallback/);
  assert.match(calcInclude, /data-calc-retry/);
  assert.match(calcInclude, /data-calc-mailto/);
  assert.match(calcInclude, /SMS Consent/);
  assert.match(calcInclude, /data-booking-link/);
  assert.match(calcInclude, /\/assets\/js\/calculator-funnel\.js/);

  const bookingInclude = read('_includes/booking-cta.html');
  assert.match(bookingInclude, /site\.booking_url/);
  assert.match(bookingInclude, /data-booking-link/);

  const pageLayout = read('_layouts/page.html');
  assert.match(pageLayout, /data-booking-link/);
  assert.match(pageLayout, /data-booking-src/);

  const defaultLayout = read('_layouts/default.html');
  assert.match(defaultLayout, /\/assets\/js\/calculator-funnel\.js/);

  for (const { file } of [...WAVE2_PAGES, { file: 'compliance/cmmc/index.md' }]) {
    const src = read(file);
    assert.match(
      src,
      /\{%\s*include\s+calculator-order-form\.html(?:\s|%\})/,
      `${file}: missing exact calculator-order-form.html include`
    );
  }

  for (const { file } of WAVE2_PAGES) {
    const src = read(file);
    assert.match(
      src,
      /\{%\s*include\s+booking-cta\.html(?:\s|%\})/,
      `${file}: missing exact booking-cta.html include`
    );
  }
});

test('calculator-funnel.js enforces readiness gating, accurate per-endpoint pricing, campaign persistence, duplicate-submit guard, and offline recovery', () => {
  const scriptSrc = read('assets/js/calculator-funnel.js');

  function makeStorage() {
    const map = new Map();
    return {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: (k) => map.delete(k),
      get length() { return map.size; },
      key: (i) => Array.from(map.keys())[i] ?? null,
    };
  }

  function runFunnel({ pathname = '/compare/', search = '', storage = makeStorage(), online = true, sections = [], bookingLinks = [] }) {
    const windowListeners = {};
    const sandbox = {
      URL,
      URLSearchParams,
      Date,
      Math,
      Number,
      Boolean,
      String,
      Object,
      Array,
      JSON,
      isFinite,
      isNaN,
      encodeURIComponent,
      setTimeout: () => 0,
      setInterval: () => 0,
      clearInterval: () => {},
      navigator: { onLine: online },
      document: {
        readyState: 'complete',
        addEventListener: () => {},
        querySelectorAll: (sel) => {
          if (sel === '[data-calc-order-section]') return sections;
          if (sel === 'a[data-booking-link]') return bookingLinks;
          return [];
        },
      },
      window: null,
    };
    sandbox.window = {
      location: { origin: 'https://www.blking.net', pathname, search },
      sessionStorage: storage,
      dataLayer: [],
      addEventListener: (evt, fn) => {
        windowListeners[evt] = windowListeners[evt] || [];
        windowListeners[evt].push(fn);
      },
    };
    vm.runInNewContext(scriptSrc, sandbox);
    return { api: sandbox.window.__blkcCalculatorFunnel, storage, window: sandbox.window, windowListeners };
  }

  // 1. Readiness & per-endpoint pricing checks
  const { api } = runFunnel({});
  assert.equal(api.isCalculatorReady(null), false, 'null element must not be ready');
  assert.equal(api.isCalculatorReady({ state: null, shadowRoot: null }), false, 'uninitialized element must not be ready');
  assert.equal(api.readCalculatorSnapshot({ state: { compliance: 'cui' }, shadowRoot: null }), null, 'uninitialized calculator must return null snapshot');

  const realCalc = {
    state: {
      compliance: 'itar',
      platform: 'microsoft',
      tier: '1-7',
      package: 'partner',
      contractTerm: '3yr',
      paymentFreq: 'aa',
      computerCount: 4,
    },
    shadowRoot: {
      getElementById: (id) => {
        if (id === 'monthly-price') return { textContent: '$14,334.00' };
        if (id === 'annual-price') return { textContent: '$3,583.50' };
        if (id === 'config-summary') return { textContent: 'CUI Specified • Microsoft • Tier 1' };
        return null;
      },
    },
  };
  assert.equal(api.isCalculatorReady(realCalc), true);
  const snap = api.readCalculatorSnapshot(realCalc);
  assert.equal(snap.totalText, '$14,334.00');
  assert.equal(snap.perComputerText, '$3,583.50');

  // Defensive guard if #annual-price ever holds the aggregate total when computerCount > 1
  const aggregateCalc = {
    state: { ...realCalc.state, computerCount: 4 },
    shadowRoot: {
      getElementById: (id) => {
        if (id === 'monthly-price') return { textContent: '$14,334.00' };
        if (id === 'annual-price') return { textContent: '$14,334.00' };
        if (id === 'config-summary') return { textContent: 'CUI Specified • Microsoft • Tier 1' };
        return null;
      },
    },
  };
  const guardedSnap = api.readCalculatorSnapshot(aggregateCalc);
  assert.equal(guardedSnap.perComputerText, '$3,583.50', 'defensive guard must divide aggregate by computerCount');

  // 2. Campaign attribution persists across internal navigation
  const sharedStorage = makeStorage();
  // Landing page with UTMs
  runFunnel({
    pathname: '/',
    search: '?src=linkedin_q4&utm_source=linkedin&utm_medium=paid&utm_campaign=cmmc2026',
    storage: sharedStorage,
  });

  // Navigate to /compare/ without query string; booking link must still receive landing UTMs & src
  const mockBookingLink = {
    attrs: {
      href: 'https://api.leadconnectorhq.com/widget/bookings/prospect-call-9755',
      'data-booking-src': 'compare_hero',
    },
    getAttribute(k) { return this.attrs[k] ?? null; },
    setAttribute(k, v) { this.attrs[k] = v; },
    addEventListener() {},
  };
  runFunnel({
    pathname: '/compare/',
    search: '',
    storage: sharedStorage,
    bookingLinks: [mockBookingLink],
  });
  const rewritten = new URL(mockBookingLink.attrs.href);
  assert.equal(rewritten.searchParams.get('src'), 'linkedin_q4');
  assert.equal(rewritten.searchParams.get('utm_source'), 'linkedin');
  assert.equal(rewritten.searchParams.get('utm_medium'), 'paid');
  assert.equal(rewritten.searchParams.get('utm_campaign'), 'cmmc2026');

  // 3. Duplicate submit prevention + offline recovery
  const hiddenInputs = {};
  for (const name of [
    'Submission ID', 'Source Page', 'Campaign Src', 'UTM Source', 'UTM Medium',
    'UTM Campaign', 'UTM Term', 'UTM Content', 'Calculator Summary', 'Compliance Track',
    'Platform', 'Volume Tier', 'Service Package', 'Contract Term', 'Payment Cadence',
    'Endpoint Count', 'Estimated Total', 'Estimated Per Endpoint',
    'Full Name', 'Company', 'Email', 'Phone', 'Notes', 'SMS Consent',
  ]) {
    hiddenInputs[name] = { name, value: name === 'Full Name' ? 'Jane Doe' : '', type: name === 'SMS Consent' ? 'checkbox' : 'text', checked: false };
  }

  const formListeners = {};
  const submitBtn = {
    disabled: true,
    textContent: 'Request Formal Quote',
    attrs: { 'data-default-label': 'Request Formal Quote' },
    getAttribute(k) { return this.attrs[k] ?? null; },
    setAttribute(k, v) { this.attrs[k] = v; },
  };
  const fallbackEl = { hidden: true };
  const fallbackMsgEl = { textContent: '' };
  const statusEl = { hidden: false, textContent: '', attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; } };
  const mailtoLink = { attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } };
  const summaryBanner = { textContent: '' };

  const mockForm = {
    getAttribute: (k) => (k === 'data-form-id' ? 'compare' : null),
    querySelector: (sel) => {
      const m = sel.match(/\[name="([^"]+)"\]/);
      if (m) return hiddenInputs[m[1]] || null;
      if (sel.includes('data-calc-submit')) return submitBtn;
      return null;
    },
    addEventListener: (evt, fn) => { formListeners[evt] = fn; },
  };
  const mockCalc = { ...realCalc, addEventListener: () => {} };
  const mockSection = {
    getAttribute: (k) => ({ 'data-calc-src': 'compare', 'data-company-email': 'info@blking.net' }[k] ?? null),
    querySelector: (sel) => ({
      'blkc-calculator': mockCalc,
      '[data-calc-order-form]': mockForm,
      '[data-calc-summary-text]': summaryBanner,
      '[data-calc-status]': statusEl,
      '[data-calc-fallback]': fallbackEl,
      '[data-calc-fallback-message]': fallbackMsgEl,
      '[data-calc-mailto]': mailtoLink,
      '[data-calc-retry]': null,
    }[sel] ?? null),
  };

  // Online submit: first submit succeeds & locks; second submit is prevented
  const submitStorage = makeStorage();
  runFunnel({ pathname: '/compare/', storage: submitStorage, online: true, sections: [mockSection] });
  assert.equal(submitBtn.disabled, false, 'submit button must enable once calculator is ready');
  assert.ok(hiddenInputs['Submission ID'].value.length > 0, 'Submission ID must be populated');
  assert.equal(hiddenInputs['Estimated Per Endpoint'].value, '$3,583.50');

  let prevented1 = false;
  formListeners.submit({ preventDefault: () => { prevented1 = true; } });
  assert.equal(prevented1, false, 'first valid submit should proceed');
  assert.equal(submitBtn.disabled, true, 'submit button must disable while in flight');

  let prevented2 = false;
  formListeners.submit({ preventDefault: () => { prevented2 = true; } });
  assert.equal(prevented2, true, 'duplicate submit while in flight must be prevented');

  // Offline submit: prevented, draft preserved, fallback shown with pre-filled mailto
  fallbackEl.hidden = true;
  const offlineStorage = makeStorage();
  runFunnel({ pathname: '/compare/', storage: offlineStorage, online: false, sections: [mockSection] });
  let preventedOffline = false;
  formListeners.submit({ preventDefault: () => { preventedOffline = true; } });
  assert.equal(preventedOffline, true, 'offline submit must be prevented');
  assert.equal(fallbackEl.hidden, false, 'fallback recovery panel must appear when offline');
  assert.match(mailtoLink.attrs.href, /^mailto:info@blking\.net\?subject=/);
  assert.match(mailtoLink.attrs.href, /Jane%20Doe/);
});
