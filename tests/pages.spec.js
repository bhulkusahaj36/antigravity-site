// Every public page: loads, no script/console/network errors, no sideways scroll,
// header and footer present, new theme applied.
const { test, expect } = require('@playwright/test');
const { watchPage, expectNoHorizontalScroll, open, firstArticleId } = require('./helpers');

const PAGES = [
  { name: 'home', path: '/' },
  { name: 'prasangs', path: '/prasangs.html' },
  { name: 'prasang detail', path: '/prasang.html?prasang=hariprasad' },
  { name: 'paravani', path: '/paravani.html' },
  { name: 'search', path: '/search.html' },
  { name: 'search results', path: '/search.html?q=' + encodeURIComponent('મહારાજ') },
  { name: 'category', path: '/category-detail.html?id=mahima' },
  { name: 'contact', path: '/contact.html' },
];

for (const p of PAGES) {
  test(`${p.name} page loads cleanly`, async ({ page, baseURL }) => {
    const w = watchPage(page, baseURL);
    await open(page, p.path);

    await expect(page.locator('#navbar')).toBeVisible();
    await expect(page.locator('footer.footer')).toBeAttached();
    expect(await page.title()).not.toBe('');

    // New theme stylesheet is loaded and applied
    const themeLoaded = await page.evaluate(() =>
      [...document.styleSheets].some(s => (s.href || '').includes('/css/theme.css')));
    expect(themeLoaded, 'css/theme.css not loaded').toBeTruthy();

    // Give data-driven sections time to render before checking layout
    await page.waitForTimeout(1500);
    await expectNoHorizontalScroll(page);
    w.expectClean();
  });
}

test('article page loads cleanly', async ({ page, request, baseURL }) => {
  const id = await firstArticleId(request);
  const w = watchPage(page, baseURL);
  await open(page, `/article.html?id=${encodeURIComponent(id)}`);

  await expect(page.locator('.article-title-h1, h1').first()).not.toBeEmpty();
  const text = await page.locator('#articleContent, .article-content').first().innerText();
  expect(text.trim().length, 'article body is empty').toBeGreaterThan(50);

  await page.waitForTimeout(1000);
  await expectNoHorizontalScroll(page);
  w.expectClean();
});

test('unknown article shows a message, not a blank page', async ({ page }) => {
  await open(page, '/article.html?id=does-not-exist-123');
  await page.waitForTimeout(2500);
  const bodyText = (await page.locator('body').innerText()).trim();
  expect(bodyText.length).toBeGreaterThan(20);
});
