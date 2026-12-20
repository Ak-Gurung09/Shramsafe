// ShramSafe service worker: makes the site open offline and keeps the last forecast per town.
// Bump VERSION when the list of shell files changes.
const VERSION = "v6";
const SHELL = `shell-${VERSION}`;
const RUNTIME = "runtime-v1"; // forecasts and fonts; kept across versions

const SHELL_FILES = [
  "./", "index.html", "styles.css", "app.js", "heat.js", "model.js", "advice.js",
  "i18n/en.json", "i18n/ne.json", "data/cities.json", "data/weights.json", "data/metrics.json",
  "data/replay.json", "data/snapshot.json", "manifest.webmanifest", "icons/icon.svg", "icons/icon-192.png",
  "geo.js", "map.js", "data/terai.json", "vendor/leaflet/leaflet.js", "vendor/leaflet/leaflet.css", "vendor/qrcode-generator/qrcode.mjs",
];
const FORECAST_HOST = "api.open-meteo.com";
const FONT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];
// OpenStreetMap tiles are deliberately NOT cached here: the OSM tile usage policy forbids
// offline/prefetch use, so they go straight to the network (handled by the browser).
const NETWORK_WAIT_MS = 4500; // the page gives up at 5 s; answer from cache just before that

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("shell-") && k !== SHELL) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.host === FORECAST_HOST) e.respondWith(forecast(req));
  else if (FONT_HOSTS.includes(url.host)) e.respondWith(cacheFirst(req));
  else if (url.origin === self.location.origin) e.respondWith(staleWhileRevalidate(req));
});

// Same-origin files: answer from cache at once (fast on slow data), refresh in the background.
async function staleWhileRevalidate(req) {
  const cache = await caches.open(SHELL);
  const cached = await cache.match(req, { ignoreSearch: true });
  const network = fetch(req).then((res) => {
    if (res.ok) cache.put(req, res.clone());
    return res;
  }).catch(() => null);
  return cached || (await network) || new Response("offline", { status: 503 });
}

async function cacheFirst(req) {
  const cache = await caches.open(RUNTIME);
  const hit = await cache.match(req);
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res.ok || res.type === "opaque") cache.put(req, res.clone());
    return res;
  } catch {
    return new Response("", { status: 503 });
  }
}

// Forecast: network first. If it fails or is too slow, return the last good copy and mark it
// with x-shramsafe-cached so the page says "saved forecast from <time>" instead of "live".
async function forecast(req) {
  const cache = await caches.open(RUNTIME);
  const network = fetch(req).then(async (res) => {
    if (res.ok) {
      const body = await res.clone().arrayBuffer();
      const headers = new Headers(res.headers);
      headers.set("x-shramsafe-saved-at", new Date().toISOString());
      await cache.put(req, new Response(body, { status: 200, headers }));
    }
    return res;
  });
  network.catch(() => {}); // handled below; avoid an unhandled-rejection warning
  const fromCache = async () => {
    const hit = await cache.match(req);
    if (!hit) return null;
    const headers = new Headers(hit.headers);
    headers.set("x-shramsafe-cached", hit.headers.get("x-shramsafe-saved-at") || "");
    headers.set("access-control-expose-headers", "x-shramsafe-cached");
    return new Response(await hit.arrayBuffer(), { status: 200, headers });
  };
  const timeout = new Promise((resolve) => setTimeout(resolve, NETWORK_WAIT_MS, "timeout"));
  try {
    const first = await Promise.race([network, timeout]);
    if (first !== "timeout") return first;
    return (await fromCache()) || (await network);
  } catch {
    return (await fromCache()) || Response.error();
  }
}
