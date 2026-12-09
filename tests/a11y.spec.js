// Accessibility: automated axe-core checks for serious and critical problems,
// plus a few things axe does not cover.
const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;
const { open } = require('./helpers');

const PAGES = ['/', '/prasangs.html', '/paravani.html', '/search.html', '/category-detail.html?id=mahima'];

for (const path of PAGES) {
  test(`no serious accessibility problems on ${path}`, async ({ page }, testInfo) => {
    test.skip(['tablet', 'iphone'].includes(testInfo.project.name), 'desktop and phone cover this');
    await open(page, path);
    await page.waitForTimeout(1500);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    const bad = results.violations.filter(v => v.impact === 'serious' || v.impact === 'critical');
    const report = bad
      .map(v => `${v.impact}: ${v.id} — ${v.help}\n   ${v.nodes.slice(0, 3).map(n => n.target.join(' ')).join('\n   ')}`)
      .join('\n');
    expect(bad, report).toEqual([]);
  });
}

test('tap targets in the header are big enough on phones', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'phone only');
  await open(page, '/');
  const box = await page.locator('#navToggle').boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(40);
  expect(box.height).toBeGreaterThanOrEqual(40);
});
