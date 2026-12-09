// Local stand-in for Vercel, used to test a branch's code before it goes live.
// - Serves the site's files from the repository root
// - Follows vercel.json: clean URLs, rewrites and response headers (CSP etc.)
// - Sends /api/* to the live site, so pages get real articles
// Usage: node serve.js [port]
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.argv[2] || process.env.PORT || 4173);
const API_ORIGIN = process.env.API_ORIGIN || 'https://www.bhulku.com';
const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
const ignored = fs.readFileSync(path.join(ROOT, '.vercelignore'), 'utf8')
  .split(/\r?\n/).map(s => s.trim()).filter(s => s && !s.startsWith('#'));

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain',
};

// "/css/(.*)" -> /^\/css\/(.*)$/
const escapeRx = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const toRegex = src => new RegExp('^' + src.split('(.*)').map(escapeRx).join('(.*)') + '$');
const headerRules = (vercel.headers || []).map(h => ({ rx: toRegex(h.source), headers: h.headers }));
const rewrites = (vercel.rewrites || []).map(r => ({ rx: toRegex(r.source), dest: r.destination }));

function isIgnored(rel) {
  const parts = rel.split('/');
  return ignored.some(pat => {
    if (pat.startsWith('*.')) return rel.endsWith(pat.slice(1));
    return rel === pat || parts[0] === pat;
  });
}

function applyHeaders(res, pathname) {
  for (const rule of headerRules) {
    if (!rule.rx.test(pathname)) continue;
    for (const { key, value } of rule.headers) {
      // Local server is plain http, so don't upgrade requests to https
      const v = key.toLowerCase() === 'content-security-policy'
        ? value.replace(/;\s*upgrade-insecure-requests/, '')
        : value;
      if (key.toLowerCase() === 'strict-transport-security') continue;
      res.setHeader(key, v);
    }
  }
}

function resolveFile(pathname) {
  for (const r of rewrites) if (r.rx.test(pathname)) { pathname = r.dest; break; }
  let rel = decodeURIComponent(pathname).replace(/^\/+/, '');
  if (rel === '' ) rel = 'index.html';
  if (rel.endsWith('/')) rel += 'index.html';
  const candidates = [rel];
  if (vercel.cleanUrls && !path.extname(rel)) candidates.push(rel + '.html');
  for (const c of candidates) {
    const full = path.join(ROOT, c);
    if (!full.startsWith(ROOT)) return null;
    if (isIgnored(c.replace(/\\/g, '/'))) return null;
    if (fs.existsSync(full) && fs.statSync(full).isFile()) return full;
  }
  return null;
}

async function proxyApi(req, res, url) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const headers = { ...req.headers };
  delete headers.host; delete headers.connection; delete headers['accept-encoding'];
  try {
    const r = await fetch(API_ORIGIN + url.pathname + url.search, {
      method: req.method, headers,
      body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks),
    });
    res.statusCode = r.status;
    r.headers.forEach((v, k) => {
      if (!['content-encoding', 'content-length', 'transfer-encoding', 'connection'].includes(k)) res.setHeader(k, v);
    });
    res.end(Buffer.from(await r.arrayBuffer()));
  } catch (e) {
    res.statusCode = 502;
    res.end('API proxy error: ' + e.message);
  }
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (url.pathname.startsWith('/api/')) return proxyApi(req, res, url);

  applyHeaders(res, url.pathname);
  const file = resolveFile(url.pathname);
  if (!file) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.end('Not found');
  }
  res.setHeader('Content-Type', TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream');
  fs.createReadStream(file).pipe(res);
}).listen(PORT, () => console.log(`Serving ${ROOT} on http://localhost:${PORT} (API -> ${API_ORIGIN})`));
