// Opens the worker pages without a signal. Pages: network first, the copy saved by
// components/offline-sync.tsx when the network does not answer. App files: copy first (their names
// change with every release). Scans themselves are queued by lib/offline.ts, not here.
// shortcut: old releases' app files stay until the browser clears them; prune when a phone runs low.
const PAGES = "pages-v1";
const FILES = "files-v1";
const PATIENCE = 5000;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

const patient = (request) => fetch(request, { signal: AbortSignal.timeout(PATIENCE) });

async function page(request, url) {
  try {
    return await patient(request);
  } catch {
    const cache = await caches.open(PAGES);
    const hit = await cache.match(url.pathname + url.search);
    if (hit) return hit;
    const scan = `/${url.pathname.split("/")[1]}/w/scan`;
    // A put-away in progress: the scanner takes the unit from the address and asks for the slot.
    const unit = url.searchParams.get("code") ?? url.searchParams.get("unit");
    if (url.pathname.startsWith(scan) && url.pathname !== `${scan}/refused` && unit && !url.searchParams.has("hold")) return Response.redirect(`${scan}?hold=${encodeURIComponent(unit)}`);
    return (await cache.match(url.pathname)) ?? (await cache.match(`/${url.pathname.split("/")[1]}/w`)) ?? Response.error();
  }
}

async function file(request) {
  const cache = await caches.open(FILES);
  const hit = await cache.match(request, { ignoreSearch: true });
  if (hit) return hit;
  const fresh = await fetch(request);
  if (fresh.ok) cache.put(request, fresh.clone());
  return fresh;
}

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (/^\/(_next\/static|zxing|icons)\//.test(url.pathname)) return e.respondWith(file(e.request));
  if (!/^\/[a-z]{2}\/w(\/|$)/.test(url.pathname)) return;
  if (e.request.mode === "navigate") e.respondWith(page(e.request, url));
  // A page change inside the app: fail fast, and the browser then opens the page through the rule above.
  else if (e.request.headers.has("RSC")) e.respondWith(patient(e.request).catch(() => Response.error()));
});
