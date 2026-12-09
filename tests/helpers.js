const { expect } = require('@playwright/test');

/**
 * Records problems while a page is open: uncaught script errors,
 * console errors, and same-site requests that fail or return 4xx/5xx.
 */
function watchPage(page, baseURL) {
  const origin = new URL(baseURL).origin;
  const problems = [];

  page.on('pageerror', err => problems.push(`script error: ${err.message}`));
  page.on('console', msg => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    // Resource failures are reported (with their URL) by the response handler below.
    if (/Failed to load resource/i.test(text)) return;
    problems.push(`console error: ${text}`);
  });
  page.on('response', res => {
    const url = res.url();
    if (!url.startsWith(origin)) return;
    if (res.status() >= 400) problems.push(`HTTP ${res.status()}: ${url.replace(origin, '')}`);
  });
  page.on('requestfailed', req => {
    const url = req.url();
    if (!url.startsWith(origin)) return;
    const why = req.failure()?.errorText || '';
    if (/ERR_ABORTED/.test(why)) return; // navigation away, cancelled image, etc.
    problems.push(`request failed (${why}): ${url.replace(origin, '')}`);
  });

  return {
    problems,
    expectClean() {
      expect(problems, problems.join('\n')).toEqual([]);
    },
  };
}

/** Fails if the page can be scrolled sideways. */
async function expectNoHorizontalScroll(page) {
  const { sw, iw, culprits } = await page.evaluate(() => {
    const iw = document.documentElement.clientWidth;
    const culprits = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right > iw + 1) {
        // Ignore elements inside a container that clips or scrolls them.
        let p = el.parentElement, clipped = false;
        while (p && p !== document.body) {
          const o = getComputedStyle(p).overflowX;
          if (o !== 'visible') { clipped = true; break; }
          p = p.parentElement;
        }
        if (!clipped && getComputedStyle(el).position !== 'fixed') {
          culprits.push(`${el.tagName.toLowerCase()}.${[...el.classList].join('.')} right=${Math.round(r.right)}`);
        }
      }
      if (culprits.length >= 5) break;
    }
    return { sw: document.documentElement.scrollWidth, iw, culprits };
  });
  expect(sw, `page is ${sw}px wide in a ${iw}px window. Wide elements: ${culprits.join(', ')}`).toBeLessThanOrEqual(iw + 1);
}

/** Opens a page and waits for the loader to go and fonts to settle. */
async function open(page, path) {
  const res = await page.goto(path, { waitUntil: 'domcontentloaded' });
  expect(res, `no response for ${path}`).not.toBeNull();
  expect(res.status(), `${path} returned ${res.status()}`).toBeLessThan(400);
  await page.waitForLoadState('load');
  await expect(page.locator('#global-loader')).toBeHidden({ timeout: 8_000 }).catch(() => {});
  await page.evaluate(() => document.fonts && document.fonts.ready);
  return res;
}

/** Returns the id of a real, public article from the API. */
async function firstArticleId(request) {
  const res = await request.get('/api/articles?compact=true&limit=5');
  expect(res.ok(), `/api/articles returned ${res.status()}`).toBeTruthy();
  const data = await res.json();
  const items = Array.isArray(data) ? data : data.items || [];
  const a = items.find(x => x && x.id && x.title && x.type !== 'paravani') || items[0];
  expect(a, 'API returned no articles').toBeTruthy();
  return a.id;
}

module.exports = { watchPage, expectNoHorizontalScroll, open, firstArticleId };
