import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { get as httpGet } from 'node:http';
import { packCatalogPageData, unpackCatalogPageData } from '../src/ssr/catalogWireData.js';
import { edgeCatalogRoute } from '../src/ssr/catalogCache.js';
import { resolve } from 'node:path';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import cdn from '../src/workers/r2-image-worker.js';
import { isSensitivePath } from '../src/ssr/requestSecurity.js';
import { assertPublicBuild } from './public-security.mjs';
import { descriptionHtml } from '../src/components/description.js';
import { safeApiErrorMessage } from '../src/services/publicApiError.js';
import { createOAuthBrowserState, consumeOAuthBrowserState } from '../src/services/oauthBrowserState.js';

const attacks = ['/.env', '/en/.env.production', '/.git/config', '/backup.sql',
  '/.dev.vars', '/package-lock.json', '/src/main.jsx', '/scripts/build.mjs',
  '/node_modules/a/index.js', '/key.pem', '/db.sqlite', '/assets/main.js.map',
  '/%252eenv', '/%2egit/config', '/%00env', '/%ZZ', '/foo%5c.env', '/__ssr-data/v1/catalog'];

test('OAuth callback accepts only the initiating tab and consumes its state once', () => {
  const values = new Map();
  const storage = { setItem: (key, value) => values.set(key, value), getItem: key => values.get(key), removeItem: key => values.delete(key) };
  const nonce = createOAuthBrowserState(storage);
  assert.match(nonce, /^[a-f0-9]{64}$/);
  assert.equal(consumeOAuthBrowserState('0'.repeat(64), storage), false);
  assert.equal(consumeOAuthBrowserState(nonce, { getItem: () => null }), false);
  assert.equal(consumeOAuthBrowserState(nonce, storage), true);
  assert.equal(consumeOAuthBrowserState(nonce, storage), false);
  const expired = createOAuthBrowserState(storage);
  for (const [key, value] of values) values.set(key, JSON.stringify({ ...JSON.parse(value), createdAt: Date.now() - 11 * 60_000 }));
  assert.equal(consumeOAuthBrowserState(expired, storage), false);
});

test('API errors hide server diagnostics and proxy HTML while preserving safe validation messages', () => {
  for (const data of [{ message: 'SELECT secret FROM users' }, { error: { message: 'internal password' } }, '<h1>Proxy stack trace</h1>']) {
    assert.equal(safeApiErrorMessage(500, data), 'Usluga je privremeno nedostupna. Pokušajte ponovo kasnije.');
  }
  for (const data of ['<h1>Proxy error</h1>', { message: 'postgres://user:password@private/db' },
    { message: 'at handler (/private/server.js:12:34)' }, { message: 'x'.repeat(301) }]) {
    assert.equal(safeApiErrorMessage(400, data), 'Zahtev nije uspeo. Proverite podatke i pokušajte ponovo.');
  }
  assert.equal(safeApiErrorMessage(422, { error: { message: 'Invalid email' } }), 'Invalid email');
});

test('private paths, encoded bypasses and source maps are denied', () => {
  for (const path of attacks) assert.equal(isSensitivePath(path), true, path);
  for (const path of ['/catalog', '/en/catalog', '/product/casio', '/assets/index-abc.js',
    '/images/product-placeholder.svg', '/robots.txt', '/.well-known/security.txt']) {
    assert.equal(isSensitivePath(path), false, path);
  }
});

test('public build refuses unapproved environment names without printing values', async () => {
  const name = 'VITE_PRIVATE_SECURITY_TEST_KEY';
  const previous = process.env[name];
  process.env[name] = 'fake-value-must-never-be-printed';
  try {
    await assert.rejects(assertPublicBuild, error => error.message.includes(name)
      && !error.message.includes(process.env[name]));
  } finally {
    if (previous === undefined) delete process.env[name]; else process.env[name] = previous;
  }
});

test('product descriptions discard active tags and attributes, retaining safe formatting', () => {
  for (const payload of ['<img src=x onerror=alert(1)>', '<svg><script>alert(1)</script></svg>',
    '<p onclick="alert(1)">Hello</p><iframe srcdoc="evil"></iframe>',
    '<p><a href="javascript:alert(1)">Link</a></p>', '<p>&lt;img src=x onerror=alert(1)&gt;</p>']) {
    const html = descriptionHtml(payload);
    assert.doesNotMatch(html, /<(?:script|iframe|svg|img|a)\b|<[^>]+\s(?:on\w+|href|src)\s*=/i);
  }
  assert.equal(descriptionHtml('<p>Hello <strong>watch</strong></p>'), '<p>Hello <strong>watch</strong></p>');
});

test('CDN write methods never reach R2, even with an old shared token', async () => {
  const env = { DAJASHOP_IMAGES: new Proxy({}, { get() { throw new Error('R2 must not be accessed'); } }) };
  for (const method of ['PUT', 'DELETE', 'POST', 'PATCH']) {
    const response = await cdn.fetch(new Request('https://cdn.dajashop.rs/images/product.webp', {
      method, headers: { 'X-Auth-Token': 'old-token' },
    }), env);
    assert.equal(response.status, 405, method);
    assert.equal(response.headers.get('Allow'), 'GET, HEAD, OPTIONS');
  }
});

test('CDN GET/HEAD stream public images with safe headers and support CORS', async () => {
  const calls = [];
  const object = { body: 'ok', size: 2, httpEtag: '"abc"', httpMetadata: { contentType: 'image/webp' },
    writeHttpMetadata(headers) { headers.set('Content-Type', this.httpMetadata.contentType); } };
  const env = { DAJASHOP_IMAGES: {
    async get(key) { calls.push(['get', key]); return object; },
    async head(key) { calls.push(['head', key]); return object; },
  } };
  for (const method of ['GET', 'HEAD']) {
    const r = await cdn.fetch(new Request('https://cdn.dajashop.rs/images/casio/image.webp', { method }), env);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('Content-Type'), 'image/webp');
    assert.equal(r.headers.get('Access-Control-Allow-Origin'), '*');
    assert.equal(r.headers.get('X-Content-Type-Options'), 'nosniff');
    assert.match(r.headers.get('Content-Security-Policy'), /sandbox/);
    assert.equal(await r.text(), method === 'HEAD' ? '' : 'ok');
  }
  assert.deepEqual(calls, [['get', 'casio/image.webp'], ['head', 'casio/image.webp']]);
  const preflight = await cdn.fetch(new Request('https://cdn.dajashop.rs/images/a.webp', { method: 'OPTIONS' }), env);
  assert.equal(preflight.status, 204);
  assert.doesNotMatch(preflight.headers.get('Access-Control-Allow-Methods'), /PUT|DELETE/);
  object.httpMetadata.contentType = 'text/html';
  const download = await cdn.fetch(new Request('https://cdn.dajashop.rs/images/file'), env);
  assert.equal(download.headers.get('Content-Disposition'), 'attachment');
});

const template = readFileSync('dist/index.html', 'utf8');
let edge;
before(async () => {
edge = new Miniflare(convertV4MiniflareOptions({
  modules: true, scriptPath: resolve('dist/_worker.js'), compatibilityDate: '2026-04-12',
  bindings: { EDGE_SHARED_SECRET: 'synthetic-test-binding-for-local-worker-only' },
  outboundService: async request => {
    const match = new URL(request.url).pathname.match(/\/public\/catalog\/products\/(stock-[03])$/);
    if (!match) return new Response(null, { status: 404 });
    const availableQuantity = match[1] === 'stock-3' ? 3 : 0;
    return Response.json({ data: {
      id: '00000000-0000-4000-8000-000000000001', slug: match[1], name: 'Test watch',
      department: 'satovi', price: 123400, currency: 'RSD',
      availability: { availableQuantity, inStock: availableQuantity > 0 },
    } });
  },
  serviceBindings: { ASSETS: async request => {
    const path = new URL(request.url).pathname;
    return new Response(path === '/assets/existing.js' ? 'export default 1' : template, {
      headers: { 'Content-Type': path === '/assets/existing.js' ? 'text/javascript' : 'text/html' },
    });
  } },
}));
await edge.ready;
});
after(() => edge?.dispose());

test('public product HTML shows current stock and keeps the existing cart action', async () => {
  for (const [slug, stock] of [['stock-3', 'Na stanju: 3 kom'], ['stock-0', 'Trenutno nije na stanju']]) {
    const response = await edge.dispatchFetch('https://dajashop.rs/product/' + slug);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.ok(html.includes('>' + stock + '</p>'), slug);
    assert.match(html, /<button[^>]*class="cta-button"[^>]*>Dodaj u korpu<\/button>/);
  }
});

test('built Pages Worker rejects sensitive paths and missing assets instead of SPA fallback', async () => {
  for (const path of [...attacks.filter(p => p !== '/%ZZ'), '/missing.json', '/assets/removed.js']) {
    const r = await edge.dispatchFetch(`https://dajashop.rs${path}`);
    assert.equal(r.status, 404, path);
    assert.equal(r.headers.get('Cache-Control'), 'no-store');
    assert.doesNotMatch(await r.text(), /<html|id="root"/i);
    assert.equal(r.headers.get('X-Content-Type-Options'), 'nosniff');
  }
  const asset = await edge.dispatchFetch('https://dajashop.rs/assets/existing.js');
  assert.equal(asset.status, 200);
  assert.equal(await asset.text(), 'export default 1');
});

test('SSR nonces match script tags, differ between responses, and never enter shared HTML cache', async () => {
  let lastNonce;
  for (const path of ['/account', '/en/account', '/verify-email?token=fake-sensitive-token']) {
    const r = await edge.dispatchFetch(`https://dajashop.rs${path}`);
    assert.equal(r.status, 200);
    const policy = r.headers.get('Content-Security-Policy');
    const nonce = policy.match(/'nonce-([^']+)'/)?.[1];
    assert.ok(nonce);
    assert.notEqual(nonce, lastNonce);
    lastNonce = nonce;
    const scriptPolicy = policy.split(';').find(part => part.trim().startsWith('script-src'));
    assert.match(scriptPolicy, /'strict-dynamic'/);
    assert.doesNotMatch(scriptPolicy, /'unsafe-inline'/);
    const html = await r.text();
    for (const tag of html.match(/<script\b[^>]*>/g) || []) assert.ok(tag.includes(`nonce="${nonce}"`), tag);
    assert.equal(r.headers.get('Cache-Control'), 'no-store, no-transform');
    assert.equal(r.headers.get('X-Frame-Options'), 'DENY');
    assert.equal(r.headers.get('Strict-Transport-Security'), 'max-age=2592000');
    if (path.includes('token=')) assert.equal(r.headers.get('Referrer-Policy'), 'no-referrer');
  }
});

test('SSR rejects writes to read-only paths and the browser gateway rejects cross-origin OAuth writes', async () => {
  for (const path of ['/assets/existing.js', '/sitemap.xml']) {
    const r = await edge.dispatchFetch(`https://dajashop.rs${path}`, { method: 'POST', body: 'x' });
    assert.equal(r.status, 405, path);
  }
  const oauth = await edge.dispatchFetch('https://dajashop.rs/api/v1/customer-auth/oauth/google/callback', {
    method: 'POST', body: 'x', headers: { Origin: 'https://unrelated.example' }
  });
  assert.equal(oauth.status, 403);
});


test('public HTML streams gzip after CSP while identity and private pages keep their own response policy', async () => {
  const location = 'https://dajashop.rs/faq';
  const endpoint = new URL('/faq', await edge.ready);
  // dispatchFetch normalizes encoding. Use the listener to verify the wire bytes.
  const r = await new Promise((resolve, reject) => {
    httpGet(endpoint, { headers: { 'Accept-Encoding': 'gzip' } }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('error', reject);
      response.on('end', () => resolve({ headers: response.headers, status: response.statusCode, bytes: Buffer.concat(chunks) }));
    }).on('error', reject);
  });
  assert.equal(r.status, 200);
  assert.equal(r.headers['content-encoding'], 'gzip');
  assert.match(r.headers.vary, /Accept-Encoding/i);
  assert.equal(r.headers['cache-control'], 'no-store, no-transform');
  const html = gunzipSync(r.bytes).toString();
  const nonce = r.headers['content-security-policy'].match(/'nonce-([^']+)'/)?.[1];
  assert.ok(nonce);
  assert.match(html, /<link rel="modulepreload"[^>]+href="\/assets\/FAQ-/);
  for (const tag of html.match(/<script\b[^>]*>/g) || []) assert.ok(tag.includes('nonce="' + nonce + '"'), tag);

  const identity = await edge.dispatchFetch(location, { headers: { 'Accept-Encoding': 'gzip;q=0, *;q=1' } });
  assert.equal(identity.headers.get('Content-Encoding'), null);
  assert.match(await identity.text(), /FAQ|Najčešća/i);
  const privatePage = await edge.dispatchFetch('https://dajashop.rs/account', { headers: { 'Accept-Encoding': 'gzip' } });
  assert.equal(privatePage.headers.get('Content-Encoding'), null);
  await privatePage.arrayBuffer();
});

test('catalog filter wire data round trips IDs, labels, ranges, counts and metadata', () => {
  const casio = { id: 'casio', label: 'Casio', color: '', image: '', visible: true,
    conditions: [{ source: 'brand', values: ['CASIO'] }] };
  const other = { ...casio, id: 'qq', label: 'Q&Q', color: '#000', visible: false, urlSlug: 'q-q' };
  const seed = {
    filters: { satovi: { schemaVersion: 1, filters: [
      { id: 'group', children: [{ id: 'brand', options: [casio, other] }] },
    ] } },
    catalogPage: { items: [{ id: 'product' }], facets: { brand: {
      values: [{ value: 'casio', label: 'Casio', color: '', image: '', count: 2 },
        { value: 'qq', label: 'Special label', color: '#000', image: '', count: 0 }],
      numbers: [11, 15], selected: ['qq']
    } } },
  };
  const packed = JSON.parse(JSON.stringify(packCatalogPageData(seed)));
  assert.equal(packed.catalogWireFormat, 1);
  assert.deepEqual(packed.catalogPage.facets.brand.values[0], [0, 2]);
  assert.deepEqual(unpackCatalogPageData(packed), seed);
  assert.equal(unpackCatalogPageData(seed), seed);
});

test('edge admits each public brand first page and leaves actual filter requests separate', () => {
  for (const brand of ['daniel-klein', 'orient', 'casio', 'orient-star', 'q-q']) {
    const route = params => '/public/catalog/page?' + new URLSearchParams({
      department: 'satovi', pathname: '/brend/' + brand, page: '1', params
    });
    assert.match(edgeCatalogRoute(route('sort=newest')), /%2Fbrend%2F/);
    assert.equal(edgeCatalogRoute(route('sort=price-asc')), null);
    assert.equal(edgeCatalogRoute(route('sort=newest') + '&configurationVersion=current'), null);
  }
});
