import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { assertPublicBuild } from './public-security.mjs';
import { publicPageFiles } from '../src/routing/publicPages.js';

// Pages deploys the browser assets and the bundled advanced-mode Worker
// together. No Node.js runtime or external npm imports are needed at the edge.
await assertPublicBuild();
await build({ build: { manifest: true } });
const template = await readFile('dist/index.html', 'utf8');
if (!template.includes('<div id="root"></div>')) {
  throw new Error('SSR template is missing the React root placeholder.');
}
const manifest = JSON.parse(await readFile('dist/.vite/manifest.json', 'utf8'));
const entry = manifest['index.html'];
const assetPath = /^assets\/[A-Za-z0-9_./-]+$/;
function collect(key, visited = new Set(), assets = { js: new Set(), css: new Set() }) {
  if (visited.has(key)) return assets;
  visited.add(key);
  const chunk = manifest[key];
  if (!chunk) throw new Error(`Missing browser asset manifest entry ${key}`);
  if (assetPath.test(chunk.file)) assets.js.add(chunk.file);
  for (const file of chunk.css ?? []) if (assetPath.test(file)) assets.css.add(file);
  for (const dependency of chunk.imports ?? []) collect(dependency, visited, assets);
  return assets;
}
const shared = entry ? collect('index.html') : { js: new Set(), css: new Set() };
const routeAssets = Object.fromEntries(Object.entries(publicPageFiles).map(([name, file]) => {
  const path = 'src/' + file.slice(2);
  // Rollup can emit an entry facade under its chunk name when it also exports shared code.
  const moduleName = path.split('/').pop().replace(/\.jsx$/, '');
  const candidates = Object.keys(manifest).filter(key => manifest[key].isDynamicEntry && manifest[key].name === moduleName);
  const key = manifest[path] ? path : candidates.length === 1 ? candidates[0] : path;
  const assets = collect(key);
  return [name, {
    js: [...assets.js].filter(asset => !shared.js.has(asset)),
    css: [...assets.css].filter(asset => !shared.css.has(asset)),
  }];
}));
await build({
  configFile: false,
  plugins: [react()],
  publicDir: false,
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
    __DAJA_SSR_RELEASE__: JSON.stringify(randomUUID()),
    __DAJA_PUBLIC_PAGE_ASSETS__: JSON.stringify(routeAssets),
      __DAJA_SSR_TEMPLATE__: JSON.stringify(template),
  },
  ssr: { target: 'webworker', noExternal: true },
  build: {
    ssr: 'src/ssr/worker.js',
    outDir: 'dist',
    emptyOutDir: false,
    minify: true,
    rollupOptions: {
      output: { entryFileNames: '_worker.js', inlineDynamicImports: true },
    },
  },
});
