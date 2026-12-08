import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const ROOT = new URL('../', import.meta.url);

test('third-party analytics script does not use defer (cannot block main.js or DOMContentLoaded)', () => {
  const layout = fs.readFileSync(new URL('_layouts/default.html', ROOT), 'utf8');
  assert.doesNotMatch(
    layout,
    /<script[^>]*\bdefer\b[^>]*umami_script_url/,
    'umami script must use async, not defer'
  );
  assert.match(
    layout,
    /<script[^>]*\basync\b[^>]*umami_script_url/,
    'umami script should use async'
  );
  assert.match(
    layout,
    /<script src="\/assets\/js\/main\.js"><\/script>/,
    'main.js at end of body should execute without defer'
  );
});

test('main.js initializes even if DOMContentLoaded already fired', () => {
  const js = fs.readFileSync(new URL('assets/js/main.js', ROOT), 'utf8');
  assert.match(js, /document\.readyState\s*===\s*'loading'/);
  assert.match(js, /\.mobile-nav-toggle/);
  assert.match(js, /nav-open/);
});

test('desktop hover/focus-within dropdown rules are scoped to min-width 900.02px and hover: hover', () => {
  const css = fs.readFileSync(new URL('assets/css/main.css', ROOT), 'utf8');
  assert.doesNotMatch(css, /@media\s*\(min-width:\s*901px\)/, 'avoid 900px-901px fractional breakpoint gap');
  // Ensure every :hover/:focus-within .dropdown or .mega-menu rule (descendant or direct-child)
  // is inside @media (min-width: 900.02px) and (hover: hover)
  const hoverRe = /\.has-dropdown:(?:hover|focus-within)\s*(?:>\s*)?\.(dropdown|mega-menu)/g;
  let m;
  while ((m = hoverRe.exec(css)) !== null) {
    const before = css.slice(0, m.index);
    const lastMin = before.lastIndexOf('@media (min-width: 900.02px) and (hover: hover)');
    assert.ok(lastMin !== -1, `Rule ${m[0]} must be inside @media (min-width: 900.02px) and (hover: hover)`);
    const between = before.slice(lastMin);
    const openBraces = (between.match(/\{/g) || []).length;
    const closeBraces = (between.match(/\}/g) || []).length;
    assert.ok(openBraces > closeBraces, `Rule ${m[0]} must be inside @media (min-width: 900.02px) and (hover: hover) block`);
  }
});
