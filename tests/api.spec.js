// Server side: API answers, private data stays private, security headers present,
// private files are not served. Runs once (desktop project only).
const { test, expect } = require('@playwright/test');

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'server checks run once');
  test.skip(!!process.env.LOCAL_SERVER, 'server checks need the real Vercel deployment');
});

test('articles API returns public articles only', async ({ request }) => {
  const res = await request.get('/api/articles?compact=true&limit=50');
  expect(res.status()).toBe(200);
  const data = await res.json();
  const items = Array.isArray(data) ? data : data.items || [];
  expect(items.length).toBeGreaterThan(0);
  for (const a of items) {
    expect(a.public === false || a.public === 'no', `private article ${a.id} is public`).toBeFalsy();
    expect(a.status, `draft article ${a.id} is public`).not.toBe('draft');
  }
});

test('articles API caps the page size', async ({ request }) => {
  const res = await request.get('/api/articles?compact=true&limit=100000');
  expect(res.status()).toBe(200);
  const data = await res.json();
  const items = Array.isArray(data) ? data : data.items || [];
  expect(items.length).toBeLessThanOrEqual(200);
});

test('category filter returns matching articles', async ({ request }) => {
  const res = await request.get('/api/articles?compact=true&limit=50&category=mahima');
  expect(res.status()).toBe(200);
  const data = await res.json();
  const items = Array.isArray(data) ? data : data.items || [];
  expect(items.length).toBeGreaterThan(0);
});

test('search does not break on regex characters', async ({ request }) => {
  const res = await request.get('/api/articles?compact=true&limit=5&search=' + encodeURIComponent('(.*[+?'));
  expect(res.status()).toBe(200);
});

test('quotes API answers', async ({ request }) => {
  const res = await request.get('/api/quotes');
  expect(res.status()).toBe(200);
});

test('admin-only actions are refused without login', async ({ request }) => {
  const res = await request.post('/api/articles', { data: { title: 'test' } });
  expect([401, 403, 405]).toContain(res.status());
});

test('security headers are sent', async ({ request }) => {
  const res = await request.get('/');
  const h = res.headers();
  expect(h['content-security-policy']).toBeTruthy();
  expect(h['strict-transport-security']).toBeTruthy();
  expect(h['x-content-type-options']).toBe('nosniff');
  expect(h['referrer-policy']).toBeTruthy();
});

for (const path of ['/.env', '/package.json', '/patch.py', '/deploy.zip', '/dev.js', '/local.settings.json', '/tests/playwright.config.js', '/tests/helpers.js']) {
  test(`private file ${path} is not served`, async ({ request }) => {
    const res = await request.get(path);
    expect(res.status(), `${path} is publicly readable`).toBeGreaterThanOrEqual(400);
  });
}

test('admin page is not indexed by search engines', async ({ request }) => {
  const res = await request.get('/admin.html');
  const robots = res.headers()['x-robots-tag'] || '';
  expect(robots).toContain('noindex');
});
