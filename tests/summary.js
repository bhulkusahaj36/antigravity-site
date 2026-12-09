// Turns Playwright's JSON results into:
// - a Markdown table for the GitHub run page (stdout -> $GITHUB_STEP_SUMMARY)
// - one GitHub annotation listing every failure (readable without logging in)
const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, 'test-results', 'results.json');
if (!fs.existsSync(file)) { console.log('No results file.'); process.exit(0); }
const data = JSON.parse(fs.readFileSync(file, 'utf8'));

const clean = s => String(s || '').replace(/\u001b\[[0-9;]*m/g, '');
const rows = [];
let passed = 0, failed = 0, flaky = 0, skipped = 0;

function walk(suite, trail) {
  const here = suite.title ? [...trail, suite.title] : trail;
  for (const spec of suite.specs || []) {
    for (const t of spec.tests || []) {
      const status = t.status; // expected | unexpected | flaky | skipped
      if (status === 'skipped') { skipped++; continue; }
      if (status === 'expected') { passed++; continue; }
      if (status === 'flaky') { flaky++; continue; }
      failed++;
      const last = t.results[t.results.length - 1] || {};
      const err = clean((last.error && (last.error.message || last.error.value)) || '');
      const first = err.split('\n').filter(l => l.trim() && !/^\s*at /.test(l)).slice(0, 6).join(' | ');
      rows.push({ project: t.projectName, title: [...here.slice(1), spec.title].join(' › '), err: first.slice(0, 600) });
    }
  }
  for (const s of suite.suites || []) walk(s, here);
}
for (const s of data.suites || []) walk(s, []);

console.log(`## UI tests\n\n✅ ${passed} passed · ❌ ${failed} failed · ⚠️ ${flaky} flaky (passed on retry) · ⏭️ ${skipped} skipped\n`);
if (rows.length) {
  console.log('| Device | Test | Problem |\n|---|---|---|');
  for (const r of rows) console.log(`| ${r.project} | ${r.title.replace(/\|/g, '/')} | ${r.err.replace(/\|/g, '/')} |`);
}

// One annotation with everything (annotations are readable on public repos without logging in)
const body = rows.length
  ? rows.map(r => `[${r.project}] ${r.title} :: ${r.err}`).join('\n')
  : `All ${passed} tests passed (${flaky} flaky).`;
const esc = s => s.replace(/%/g, '%25').replace(/\r/g, '').replace(/\n/g, '%0A');
process.stderr.write(`::${rows.length ? 'error' : 'notice'} title=UI test results (${failed} failed, ${passed} passed)::${esc(body).slice(0, 60000)}\n`);
