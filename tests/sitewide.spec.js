// Checks repeated on every page, so a bug on one page can't hide behind
// a passing check on another (the Paravani menu bug was exactly that).
const { test, expect } = require('@playwright/test');
const { open, firstArticleId } = require('./helpers');

const PAGES = [
  '/',
  '/prasangs.html',
  '/prasang.html?prasang=hariprasad',
  '/paravani.html',
  '/search.html',
  '/search.html?q=' + encodeURIComponent('મહારાજ'),
  '/category-detail.html?id=mahima',
  '/contact.html',
  'ARTICLE',
];

const isPhone = p => p === 'phone' || p === 'iphone';

async function resolvePath(p, request) {
  if (p !== 'ARTICLE') return p;
  return `/article.html?id=${encodeURIComponent(await firstArticleId(request))}`;
}

for (const p of PAGES) {
  const label = p === 'ARTICLE' ? 'article' : p;

  test(`menu works on ${label}`, async ({ page, request }, testInfo) => {
    await open(page, await resolvePath(p, request));
    const nav = page.locator('#navLinks');
    const toggle = page.locator('#navToggle');

    if (!isPhone(testInfo.project.name)) {
      await expect(toggle).toBeHidden();
      await expect(page.locator('#navLinks .nav-link').first()).toBeVisible();
      return;
    }

    // Open
    await toggle.click();
    await expect(nav).toHaveClass(/open/);
    await expect.poll(() => nav.evaluate(el =>
      Math.round(el.getBoundingClientRect().right) - document.documentElement.clientWidth),
      { message: 'menu did not slide fully onto the screen' }).toBe(0);
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');

    // Every menu entry is visible and not covered by the dark backdrop
    const covered = await page.evaluate(() =>
      [...document.querySelectorAll('#navLinks a, #navLinks button')]
        .filter(el => el.offsetParent !== null)
        .filter(el => {
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return !(hit === el || el.contains(hit));
        })
        .map(el => el.textContent.trim() || el.getAttribute('aria-label')));
    expect(covered, `covered menu entries: ${covered.join(', ')}`).toEqual([]);

    // Close with the X: drawer leaves and the backdrop goes too
    await page.locator('.nav-mobile-close').click();
    await expect(nav).not.toHaveClass(/open/);
    await expect(page.locator('.nav-backdrop')).not.toHaveClass(/active/);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    // Page can scroll again
    expect(await page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');

    // Open again and close by tapping the backdrop
    await toggle.click();
    await expect(nav).toHaveClass(/open/);
    await page.mouse.click(10, 300);
    await expect(nav).not.toHaveClass(/open/);
  });

  test(`images load on ${label}`, async ({ page, request }, testInfo) => {
    test.skip(testInfo.project.name === 'tablet', 'desktop and phones cover this');
    await open(page, await resolvePath(p, request));
    // Scroll through the page so lazy images load
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 600) {
        window.scrollTo(0, y);
        await new Promise(r => setTimeout(r, 120));
      }
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(1500);
    const broken = await page.evaluate(() =>
      [...document.images]
        .filter(img => img.getAttribute('src') && img.complete && img.naturalWidth === 0)
        .map(img => img.getAttribute('src')));
    expect(broken, `broken images: ${broken.join(', ')}`).toEqual([]);
  });

  test(`page basics on ${label}`, async ({ page, request }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'markup check, once is enough');
    await open(page, await resolvePath(p, request));
    await page.waitForTimeout(1500);
    expect(await page.getAttribute('html', 'lang')).toBe('gu');
    expect((await page.title()).trim().length).toBeGreaterThan(0);
    const desc = await page.locator('meta[name="description"]').getAttribute('content').catch(() => null);
    expect(desc, 'missing meta description').toBeTruthy();
    const h1s = await page.locator('h1:visible').count();
    expect(h1s, 'each page should have exactly one visible main heading').toBe(1);
    // Every image has alt text (empty alt is fine for decorative images)
    const noAlt = await page.evaluate(() => [...document.images].filter(i => !i.hasAttribute('alt')).map(i => i.getAttribute('src')));
    expect(noAlt, `images without alt: ${noAlt.join(', ')}`).toEqual([]);
    // Every link and button has a name
    const unnamed = await page.evaluate(() =>
      [...document.querySelectorAll('a[href], button')]
        .filter(el => el.offsetParent !== null)
        .filter(el => !(el.textContent.trim() || el.getAttribute('aria-label') || el.getAttribute('title') || el.querySelector('img[alt]:not([alt=""])')))
        .map(el => el.outerHTML.slice(0, 80)));
    expect(unnamed, `unnamed controls:\n${unnamed.join('\n')}`).toEqual([]);
  });

  test(`full-page screenshot of ${label}`, async ({ page, request }, testInfo) => {
    test.skip(!['desktop', 'iphone'].includes(testInfo.project.name), 'desktop and iPhone only');
    await open(page, await resolvePath(p, request));
    await page.waitForTimeout(2000);
    await testInfo.attach(`${testInfo.project.name}-${label.replace(/[^a-z0-9]+/gi, '_')}`, {
      body: await page.screenshot({ fullPage: true }),
      contentType: 'image/png',
    });
  });
}

test('no broken internal links', async ({ page, request }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'once is enough');
  test.setTimeout(180_000);
  const articlePath = await resolvePath('ARTICLE', request);
  const start = ['/', '/prasangs.html', '/paravani.html', '/category-detail.html?id=mahima', articlePath];
  const links = new Set();
  for (const s of start) {
    await open(page, s);
    const origin = new URL(page.url()).origin;
    await page.waitForTimeout(2000);
    const hrefs = await page.locator('a[href]').evaluateAll(as => as.map(a => a.href));
    for (const h of hrefs) {
      const u = new URL(h);
      if (u.origin !== origin) continue;
      u.hash = '';
      links.add(u.pathname + u.search);
    }
  }
  const list = [...links].slice(0, 120);
  const bad = [];
  for (const l of list) {
    const r = await request.get(l);
    if (r.status() >= 400) bad.push(`${r.status()} ${l}`);
  }
  expect(bad, `broken links:\n${bad.join('\n')}`).toEqual([]);
});

test('Gujarati text is never letter-spaced (it breaks joined letters)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'tablet', 'desktop and phones cover this');
  for (const p of ['/', '/prasangs.html', '/paravani.html', '/category-detail.html?id=mahima']) {
    await open(page, p);
    const spaced = await page.evaluate(() => [...document.querySelectorAll('body *')]
      .filter(el => el.offsetParent !== null &&
        [...el.childNodes].some(n => n.nodeType === 3 && /[઀-૿]/.test(n.textContent)))
      .filter(el => parseFloat(getComputedStyle(el).letterSpacing) > 0.5)
      .map(el => `${el.className}: ${el.textContent.trim().slice(0, 30)}`));
    expect(spaced, `letter-spaced Gujarati on ${p}:\n${spaced.join('\n')}`).toEqual([]);
  }
});

test('topic names fit inside their tiles, without decorations', async ({ page }) => {
  await open(page, '/');
  const tiles = page.locator('#categoryChips .avatar-card');
  await expect(tiles.first()).toBeVisible();
  // Hover each tile too: the old hover zoom pushed names past the edge
  const n = await tiles.count();
  const bad = [];
  for (let i = 0; i < n; i++) {
    const tile = tiles.nth(i);
    await tile.scrollIntoViewIfNeeded();
    await tile.hover().catch(() => {});
    const problem = await tile.evaluate(c => {
      const t = c.querySelector('.avatar-fallback, .avatar-label');
      if (!t) return null;
      const cr = c.getBoundingClientRect(), tr = t.getBoundingClientRect();
      const before = getComputedStyle(c, '::before');
      if (before.display !== 'none' && before.content !== 'none') return `${t.textContent.trim()} (decoration shown)`;
      if (tr.left < cr.left - 1 || tr.right > cr.right + 1 || t.scrollWidth > t.clientWidth + 2) return `${t.textContent.trim()} (cut off)`;
      const glow = getComputedStyle(c.querySelector('.avatar-img-wrap')).boxShadow;
      if (glow && glow !== 'none') return `${t.textContent.trim()} (glow on hover)`;
      return null;
    });
    if (problem) bad.push(problem);
  }
  expect(bad, bad.join('\n')).toEqual([]);
});

test('logo shows the real logo image', async ({ page }) => {
  await open(page, '/');
  const img = page.locator('.nav-logo-img');
  await expect(img).toBeVisible();
  expect(await img.evaluate(i => i.complete && i.naturalWidth > 0)).toBe(true);
});

test('back-to-top button appears after scrolling and works', async ({ page }) => {
  await open(page, '/prasangs.html');
  await page.locator('#psResultsGrid .article-card').first().waitFor();
  await page.evaluate(() => window.scrollTo(0, 3000));
  const btn = page.locator('#scrollToTopBtn');
  await expect(btn).toBeVisible();
  await btn.click();
  await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 5000 }).toBeLessThan(50);
});

test('paravani album opens its talks', async ({ page }) => {
  await open(page, '/paravani.html');
  const album = page.locator('a.album-card').first();
  await expect(album).toBeVisible();
  await album.click();
  await expect(page).toHaveURL(/album=/);
  await expect(page.locator('.article-card').first()).toBeVisible();
});

test('prasang page lists that person\'s articles', async ({ page }) => {
  await open(page, '/prasang.html?prasang=hariprasad');
  await expect(page.locator('.prasang-banner-title')).not.toBeEmpty();
  await expect(page.locator('.article-card').first()).toBeVisible();
});

test('contact form asks for missing fields in Gujarati', async ({ page }) => {
  await open(page, '/contact.html');
  await page.locator('#contactSubmit').click();
  const fb = page.locator('#formFeedback');
  await expect(fb).toBeVisible();
  const text = await fb.innerText();
  expect(text, 'message should be in Gujarati script, not Devanagari').not.toMatch(/[ऀ-ॿ]/);
});
