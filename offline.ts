/* Writes sw.js at build time: the helper that keeps a copy of the whole site in the browser, so it opens without internet. */
import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';

const SHELL = ['manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable.png', 'manual.html', 'manual/start.jpg', 'manual/plan.jpg', 'manual/outlet.jpg', 'manual/view3d.jpg', 'manual/fittings.jpg', 'manual/materials.jpg'];

export const offline = (): Plugin => ({
  name: 'duct-worx-offline',
  apply: 'build',
  enforce: 'post',
  generateBundle(_, bundle) {
    const files = [...Object.keys(bundle).filter((f) => !f.endsWith('.woff')), ...SHELL].sort();
    const page = bundle['index.html'];
    const version = createHash('sha256').update(files.join() + (page && 'source' in page ? String(page.source) : '')).digest('hex').slice(0, 12);
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: worker(version, files) });
  },
});

/* Pages come from the internet when there is one, so updates arrive on reload. Everything else has a
   name that changes with its content, so the kept copy is always right. A new version waits for
   old tabs to close before clearing the old copy. */
const worker = (version: string, files: string[]) => `const CACHE = 'duct-worx-${version}';
const FILES = ${JSON.stringify(files)};
const at = (f) => new URL(f, self.registration.scope).href;
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(at(f), { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('duct-worx-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.registration.scope)) return;
  const kept = (url) => caches.open(CACHE).then((c) => c.match(url, { ignoreVary: true }));
  e.respondWith(req.mode === 'navigate'
    ? fetch(req).catch(() => kept(req.url).then((hit) => hit || kept(at('index.html'))))
    : kept(req.url).then((hit) => hit || fetch(req)));
});
`;
