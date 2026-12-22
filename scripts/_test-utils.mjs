import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = fileURLToPath(new URL('../', import.meta.url)).replace(/[\\/]$/, '');
export const DIST_ROOT = join(REPO_ROOT, 'dist');
export const VENDOR_ROOT = join(DIST_ROOT, 'vendor');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gz': 'application/gzip',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
};

// Windows can assign an ephemeral port such as 6667 that Chromium blocks.
// Exclude the non-system ports from the Fetch standard's bad port table.
const blockedPorts = new Set([1719,1720,1723,2049,3659,4045,4190,5060,5061,6000,6566,
  6665,6666,6667,6668,6669,6679,6697,10080]);

export function mimeFor(filePath) {
  return MIME[extname(filePath)] || 'application/octet-stream';
}

/**
 * Serve built vendor modules and compressed models from dist, other files from source.
 */
export function resolveSiteAsset(pathname) {
  const clean = decodeURIComponent(pathname);
  if (/^\/games\/assets\/cs\/(?:[\w-]+\.glb\.gz|runtime-[A-Z0-9]+\.js)$/.test(clean)) return join(DIST_ROOT, clean);
  if (clean.startsWith('/vendor/')) {
    const file = resolve(VENDOR_ROOT, '.' + clean.slice('/vendor'.length));
    return file.startsWith(VENDOR_ROOT + sep) ? file : null;
  }
  const file = resolve(REPO_ROOT, '.' + clean);
  return file.startsWith(REPO_ROOT + sep) ? file : null;
}

/**
 * Start a loopback HTTP server that serves /vendor/* from dist/vendor and optionally
 * overrides a specific route with custom HTML content.
 */
export async function startAssetServer(overrides = {}) {
  const server = createServer(async (req, res) => {
    try {
      const { pathname, search } = new URL(req.url, 'http://127.0.0.1');
      const keyWithSearch = pathname + search;
      if (keyWithSearch in overrides) {
        const body = typeof overrides[keyWithSearch] === 'function' ? await overrides[keyWithSearch](req) : overrides[keyWithSearch];
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(body);
        return;
      }
      if (pathname in overrides) {
        const body = typeof overrides[pathname] === 'function' ? await overrides[pathname](req) : overrides[pathname];
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(body);
        return;
      }
      const file = resolveSiteAsset(pathname);
      if (!file) { res.writeHead(403).end(); return; }
      const data = await readFile(file);
      res.writeHead(200, { 'content-type': mimeFor(file) }).end(data);
    } catch {
      res.writeHead(404).end();
    }
  });
  for (let attempt = 0; ; attempt++) {
    await new Promise(done => server.listen(0, '127.0.0.1', done));
    const { port } = server.address();
    if (port >= 1024 && !blockedPorts.has(port)) break;
    await new Promise(done => server.close(done));
    if (attempt >= 15) throw new Error('Could not allocate a browser-compatible loopback port');
  }
  return {
    server,
    origin: `http://127.0.0.1:${server.address().port}`,
    async close() {
      if (server.listening) {
        server.closeAllConnections?.();
        await new Promise(done => server.close(done));
      }
    },
  };
}

/**
 * Intercept loopback /games/ace.html and /vendor/* requests via Playwright route without an HTTP server.
 */
export async function routeLocalGame(page, { url, html, errors }) {
  await page.route(/^https?:\/\//, async route => {
    const reqUrl = route.request().url();
    if (reqUrl === url) {
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
    }
    const parsed = new URL(reqUrl);
    if (parsed.hostname === '127.0.0.1' && parsed.pathname.startsWith('/vendor/')) {
      const file = resolveSiteAsset(parsed.pathname);
      if (file) {
        return route.fulfill({ path: file, contentType: mimeFor(file) });
      }
    }
    if (errors) errors.push(`Unexpected request: ${reqUrl}`);
    return route.abort();
  });
}
