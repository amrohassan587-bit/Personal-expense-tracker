/* Ledger service worker — app-shell caching for offline use and share-target capture. */
const CACHE = "ledger-v2";
const SHELL = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/icon-192.png",
  "/icon-512.png",
  "/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

/**
 * Share Target (Android/Chrome): a payment SMS or receipt shared into Ledger is
 * folded into the add-transaction URL, so the editor opens pre-filled.
 */
async function handleShare(request) {
  let text = "";
  try {
    const form = await request.formData();
    text = [form.get("title"), form.get("text"), form.get("url")]
      .filter((value) => typeof value === "string" && value.trim().length > 0)
      .join("\n");
  } catch {
    text = await request.text().catch(() => "");
  }
  const target = new URL("/", self.location.origin);
  target.searchParams.set("new", "1");
  if (text) target.searchParams.set("share", text.slice(0, 280));
  return Response.redirect(target.toString(), 303);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;

  if (request.method === "POST" && new URL(request.url).pathname === "/share") {
    event.respondWith(handleShare(request));
    return;
  }

  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;

  // Pages: network first so updates land, cached shell when offline.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put("/index.html", copy));
          return response;
        })
        .catch(() => caches.match("/index.html")),
    );
    return;
  }

  // Static files (hashed build output, icons): cache first, refresh in background.
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});
