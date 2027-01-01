// Static Vite app only. No user records, API traffic, drafts, or third-party
// requests enter this cache. Keep the previous worker until its clients close.
const version = new URL(self.location.href).searchParams;
const prefix = "agent-vault:static:";
const cacheName = prefix + version.toString();
const asset = /^\/assets\/[\w.-]+\.(?:js|css)$/;
const icons = ["/vault-icon.svg", "/apple-touch-icon.png", "/vault-192.png", "/vault-512.png"];
const bundled = [...icons, "/manifest.webmanifest"];
const anonymous = path => new Request(path, {
  credentials: "omit",
  cache: "no-store",
  redirect: "error",
});

async function installShell() {
  const shell = await fetch(anonymous("/"));
  if (!shell.ok || !shell.headers.get("Content-Type")?.includes("text/html")) {
    throw new Error("Static app unavailable");
  }
  // Resolve the Vite-generated root bundle and stylesheet, never arbitrary URLs
  // supplied by the service worker query. Reject mixed deploys during rollout.
  const html = await shell.clone().text();
  const paths = Array.from(html.matchAll(/(?:href|src)="(\/assets\/[\w.-]+\.(?:js|css))"/g), m => m[1]);
  const expected = [version.get("entry"), ...version.getAll("style")];
  if (!expected.every(path => paths.includes(path))) throw new Error("Mismatched app build");
  const cache = await caches.open(cacheName);
  await cache.addAll([...new Set([...paths, ...bundled])].map(anonymous));
  await cache.put("/", shell);
}

self.addEventListener("install", event => event.waitUntil(installShell()));
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const stale = (await caches.keys()).filter(k => k.startsWith(prefix) && k !== cacheName);
    await Promise.all(stale.map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.search) return;

  if (request.mode === "navigate" && (url.pathname === "/" || url.pathname === "/index.html")) {
    // A live shell can discover a new version. A disconnected launch uses the
    // last complete installation; the fragment stays in the browser.
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(cacheName);
      return (await cache.match("/")) || Response.error();
    }));
  } else if (asset.test(url.pathname) || bundled.includes(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName);
      return (await cache.match(url.pathname)) || fetch(request);
    })());
  }
});
