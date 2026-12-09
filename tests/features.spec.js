// What a visitor actually does: browse the home page, open an article,
// use the menu, search, filter, switch theme.
const { test, expect } = require('@playwright/test');
const { open, firstArticleId } = require('./helpers');

const isPhone = testInfo => ['phone', 'iphone'].includes(testInfo.project.name);

test.describe('home page', () => {
  test('shows latest articles, people and topics', async ({ page }) => {
    await open(page, '/');
    await expect(page.locator('#articlesGrid .nx-card').first()).toBeVisible();
    expect(await page.locator('#articlesGrid .nx-card:not(.nx-card--skeleton)').count()).toBeGreaterThan(2);
    await expect(page.locator('#featuredGrid .avatar-card').first()).toBeVisible();
    expect(await page.locator('#categoryChips .avatar-card').count()).toBeGreaterThan(0);
    await expect(page.locator('#quoteText')).not.toBeEmpty();
  });

  test('every latest-article card links to a real article', async ({ page }) => {
    await open(page, '/');
    const hrefs = await page.locator('#articlesGrid a.nx-card').evaluateAll(as => as.map(a => a.getAttribute('href')));
    expect(hrefs.length).toBeGreaterThan(0);
    for (const h of hrefs) expect(h).toMatch(/^article\.html\?id=[^&]+$/);
  });

  test('clicking a latest article opens it', async ({ page }) => {
    await open(page, '/');
    const card = page.locator('#articlesGrid a.nx-card').first();
    const title = (await card.locator('.nx-card-title').innerText()).trim();
    await card.click();
    await expect(page).toHaveURL(/article(\.html)?\?id=/);
    await expect(page.locator('.article-title-h1, h1').first()).toBeVisible();
    // The card title is the article title (or a snippet of it)
    const h1 = (await page.locator('.article-title-h1, h1').first().innerText()).trim();
    expect(h1.length).toBeGreaterThan(0);
    expect(title.length).toBeGreaterThan(0);
  });

  test('person tile opens that person\'s prasang page', async ({ page }) => {
    await open(page, '/');
    const tile = page.locator('#featuredGrid a.avatar-card').first();
    await tile.scrollIntoViewIfNeeded();
    await tile.click();
    await expect(page).toHaveURL(/prasang(\.html)?\?prasang=/);
    await expect(page.locator('.prasang-banner-title')).not.toBeEmpty();
  });

  test('topic tile opens a category page with articles', async ({ page }) => {
    await open(page, '/');
    const tile = page.locator('#categoryChips a.avatar-card').first();
    await tile.scrollIntoViewIfNeeded();
    await tile.click();
    await expect(page).toHaveURL(/category-detail(\.html)?\?id=/);
    await expect(page.locator('#catArticlesGrid .article-card').first()).toBeVisible();
  });

  test('scroll arrows move the latest row', async ({ page }) => {
    await open(page, '/');
    const row = page.locator('#articlesGrid');
    await expect(row.locator('.nx-card').nth(2)).toBeVisible();
    const canScroll = await row.evaluate(r => r.scrollWidth > r.clientWidth + 5);
    test.skip(!canScroll, 'row fits on screen');
    await page.locator('#latest .next-btn').click();
    await expect.poll(() => row.evaluate(r => r.scrollLeft)).toBeGreaterThan(0);
  });
});

test.describe('navigation', () => {
  test('menu works at this screen size', async ({ page }, testInfo) => {
    await open(page, '/');
    const toggle = page.locator('#navToggle');
    const links = page.locator('#navLinks .nav-link');

    if (isPhone(testInfo)) {
      await expect(toggle).toBeVisible();
      await toggle.click();
      await expect(page.locator('#navLinks')).toHaveClass(/open/);
      // Wait for the slide-in animation to finish (drawer's right edge at the screen edge)
      await expect.poll(() => page.locator('#navLinks').evaluate(el =>
        Math.round(el.getBoundingClientRect().right) - document.documentElement.clientWidth)).toBe(0);
      // The link must be the top-most element where it is drawn (not covered by the backdrop)
      const link = links.first();
      await expect(link).toBeVisible();
      const onTop = await link.evaluate(el => {
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return el === hit || el.contains(hit);
      });
      expect(onTop, 'menu link is covered by another element').toBeTruthy();
      await link.click();
      await expect(page).toHaveURL(/prasangs/);
    } else {
      await expect(toggle).toBeHidden();
      await expect(links.first()).toBeVisible();
      await links.first().click();
      await expect(page).toHaveURL(/prasangs/);
    }
  });

  test('phone menu closes with the close button', async ({ page }, testInfo) => {
    test.skip(!isPhone(testInfo), 'phone only');
    await open(page, '/');
    await page.locator('#navToggle').click();
    await expect(page.locator('#navLinks')).toHaveClass(/open/);
    await page.locator('.nav-mobile-close').click();
    await expect(page.locator('#navLinks')).not.toHaveClass(/open/);
  });

  test('logo goes home', async ({ page }) => {
    await open(page, '/paravani.html');
    await page.locator('.nav-logo').click();
    await expect(page).toHaveURL(/\/(index\.html)?$/);
  });
});

test.describe('theme', () => {
  test('light/dark switch works and is remembered', async ({ page }, testInfo) => {
    await open(page, '/');
    if (isPhone(testInfo)) await page.locator('#navToggle').click();
    const before = await page.evaluate(() => document.body.classList.contains('light-mode'));
    await page.locator('#themeToggle').click();
    await expect.poll(() => page.evaluate(() => document.body.classList.contains('light-mode'))).toBe(!before);
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bg).toBe(before ? 'rgb(14, 14, 15)' : 'rgb(241, 241, 236)');
    await page.reload();
    await expect.poll(() => page.evaluate(() => document.body.classList.contains('light-mode'))).toBe(!before);
  });
});

test.describe('article page', () => {
  test('text size buttons change the text size', async ({ page, request }) => {
    const id = await firstArticleId(request);
    await open(page, `/article.html?id=${encodeURIComponent(id)}`);
    const body = page.locator('#articleContent .article-content');
    await expect(body).toBeVisible();
    const size = () => body.evaluate(el => parseFloat(getComputedStyle(el.querySelector('p') || el).fontSize));
    const start = await size();
    await page.locator('#fontIncBtn').click();
    await expect.poll(size).toBeGreaterThan(start);
  });

  test('related articles link to other articles', async ({ page, request }) => {
    const id = await firstArticleId(request);
    await open(page, `/article.html?id=${encodeURIComponent(id)}`);
    await page.waitForTimeout(2000);
    const hrefs = await page.locator('#relatedList a').evaluateAll(as => as.map(a => a.getAttribute('href')));
    for (const h of hrefs) {
      expect(h).toMatch(/article(\.html)?\?id=/);
      expect(h).not.toContain(`id=${id}`);
    }
  });

  test('share links are filled in', async ({ page, request }) => {
    const id = await firstArticleId(request);
    await open(page, `/article.html?id=${encodeURIComponent(id)}`);
    await page.waitForTimeout(1500);
    const wa = await page.locator('#whatsappShare').getAttribute('href');
    expect(wa || '').toMatch(/^https:\/\/(wa\.me|api\.whatsapp\.com)\//);
  });
});

test.describe('search', () => {
  test('typing a word and searching shows highlighted results', async ({ page }) => {
    await open(page, '/search.html');
    await page.locator('#searchInput').fill('મહારાજ');
    await page.locator('#searchBtn').click();
    await expect(page.locator('#searchResults .article-card').first()).toBeVisible();
    await expect(page.locator('#searchResults mark, #searchResults .search-highlight').first()).toBeVisible();
    await expect(page.locator('#searchSummary')).toContainText(/\d/);
  });

  test('a nonsense word shows the empty state', async ({ page }) => {
    await open(page, '/search.html?q=zzqqxxnotaword');
    await expect(page.locator('#emptyState')).toBeVisible();
  });

  test('nav search button opens search', async ({ page }, testInfo) => {
    await open(page, '/');
    if (isPhone(testInfo)) await page.locator('#navToggle').click();
    await page.locator('#navSearchBtn, .nav-search-btn').first().click();
    await expect(page).toHaveURL(/search/);
  });
});

test.describe('prasangs page', () => {
  test('lists articles and search narrows them', async ({ page }) => {
    await open(page, '/prasangs.html');
    await expect(page.locator('#psResultsGrid .article-card').first()).toBeVisible();
    const total = await page.locator('#psSummary').innerText();
    await page.locator('#psSearchInput').fill('મહારાજ');
    await page.locator('#psSearchBtn').click();
    await expect.poll(() => page.locator('#psSummary').innerText()).not.toBe(total);
    await expect(page.locator('#psResultsGrid .article-card').first()).toBeVisible();
  });
});

test.describe('category page', () => {
  test('shows its article count and articles', async ({ page }) => {
    await open(page, '/category-detail.html?id=mahima');
    await expect(page.locator('#catArticlesHeading')).toContainText(/[1-9]\d*/);
    await expect(page.locator('#catArticlesGrid .article-card').first()).toBeVisible();
  });

  test('count is the full total, not just the first page', async ({ page, request }) => {
    const res = await request.get('/api/articles?compact=true&limit=200&category=mahima');
    const data = await res.json();
    const total = (data.items || data).length;
    await open(page, '/category-detail.html?id=mahima');
    await expect(page.locator('#catArticlesHeading')).toHaveText(`${total} Articles`);
  });

  test('topics named in Gujarati open with their articles', async ({ page, request }) => {
    const res = await request.get('/api/articles?facets=topics');
    expect(res.ok()).toBeTruthy();
    const { topics } = await res.json();
    const gu = Object.keys(topics).find(t => /[^\x00-\x7F]/.test(t) && topics[t] > 0);
    test.skip(!gu, 'no Gujarati-named topics in the data');
    await open(page, `/category-detail.html?id=${encodeURIComponent(gu)}`);
    await expect(page.locator('#catDetailTitle')).toHaveText(gu);
    await expect(page.locator('#catArticlesGrid .article-card').first()).toBeVisible();
  });
});

test.describe('home topic tiles', () => {
  test('every topic tile leads to a page with articles', async ({ page, request }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'data check, once is enough');
    await open(page, '/');
    await expect(page.locator('#categoryChips a.avatar-card').first()).toBeVisible();
    const ids = await page.locator('#categoryChips a.avatar-card').evaluateAll(as =>
      as.map(a => new URL(a.href).searchParams.get('id')));
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      const res = await request.get(`/api/articles?compact=true&limit=1&category=${encodeURIComponent(id)}`);
      const data = await res.json();
      expect((data.items || data).length, `topic tile "${id}" has no articles`).toBeGreaterThan(0);
    }
  });
});
