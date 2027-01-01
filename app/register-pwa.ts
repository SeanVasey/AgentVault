// The static Vite entry calls this; the server-backed app never registers it.
export function registerPwa() {
  if (!window.isSecureContext || !("serviceWorker" in navigator)) return;
  const entry = new URL(import.meta.url).pathname;
  if (!/^\/assets\/[\w.-]+\.js$/.test(entry)) return;

  // Changing the hashed entry requests a new worker, without forcibly reloading
  // any open editor. Never pass the page URL (it can contain a brief or draft).
  const worker = new URL("/sw.js", location.origin);
  worker.searchParams.set("entry", entry);
  for (const link of document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')) {
    const style = new URL(link.href);
    if (style.origin === location.origin && /^\/assets\/[\w.-]+\.css$/.test(style.pathname)) {
      worker.searchParams.append("style", style.pathname);
    }
  }
  void navigator.serviceWorker.register(worker, { updateViaCache: "none" }).catch(() => {
    console.warn("Agent Vault could not enable offline access in this browser.");
  });
}
