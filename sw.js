// Service worker del Termómetro BTC: primero la red (datos del día frescos); si la red
// falla o tarda demasiado, la última copia guardada.
// El origen (github.io) lo comparten otros proyectos: solo se toca lo propio, y solo las
// cachés con el prefijo "termometro-".
const PREFIJO = "termometro-";
const CACHE = PREFIJO + "2";          // subir el número al cambiar la estrategia o el armazón
const LIMITE_RED_MS = 4000;           // pasado este tiempo se sirve la copia, si la hay

// Armazón de la app, relativo a la ubicación de este fichero. Los .js de datos NO se
// precargan (cambian a diario). app.css y app.js son parte de la web (index.html los enlaza);
// si alguno faltara, su fallo se tolera y no impide instalar.
const ARMAZON = ["./", "index.html", "manifest.webmanifest", "icon-192.png", "icon-512.png", "app.css", "app.js"];

// Clave de caché de una URL: sin ?marca ni #ancla, para que provisional.js?123 y
// provisional.js?456 sean la misma entrada y la caché no crezca sin límite.
function clave(url) {
  const u = new URL(url, self.location.href);
  u.search = "";
  u.hash = "";
  return u.href;
}

// Solo se guarda lo que es una respuesta completa y propia: 200 (no 206 parcial) y
// del mismo origen (no opaca ni de otro dominio).
function guardable(resp) {
  return resp.status === 200 && resp.type === "basic";
}

async function precargar() {
  const cache = await caches.open(CACHE);
  await Promise.all(ARMAZON.map(async (ruta) => {
    try {
      const url = clave(ruta);
      const resp = await fetch(url, { cache: "reload" });   // saltando la caché HTTP
      if (guardable(resp)) await cache.put(url, resp);
    } catch (_) { /* un fichero que falta o no llega no impide instalar */ }
  }));
}

// Copia guardada de la petición; para una navegación sin copia propia, el armazón.
async function buscarCopia(req) {
  const cache = await caches.open(CACHE);
  const opts = { ignoreVary: true };
  let copia = await cache.match(clave(req.url), opts);
  if (!copia && req.mode === "navigate") {
    copia = (await cache.match(clave("./"), opts)) || (await cache.match(clave("index.html"), opts));
  }
  return copia;
}

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(precargar());
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    // Solo se borran las cachés de este proyecto y de otra versión; las ajenas no se tocan.
    const nombres = await caches.keys();
    await Promise.all(nombres
      .filter((n) => n.startsWith(PREFIJO) && n !== CACHE)
      .map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;

  // La petición va a la red con su URL original (con ?marca, para saltar la caché HTTP);
  // solo la clave de caché va normalizada. Si responde tarde, la copia se actualiza igual.
  let guardado = Promise.resolve();
  const red = fetch(req).then((resp) => {
    if (guardable(resp)) {
      const copia = resp.clone();
      guardado = caches.open(CACHE).then((c) => c.put(clave(req.url), copia));
    }
    return resp;
  });
  // Mantiene vivo el worker hasta que la red acabe y la copia se guarde (también si ya se respondió con la caché).
  e.waitUntil(red.then(() => guardado).catch(() => {}));

  e.respondWith((async () => {
    let limite;
    const agotado = new Promise((res) => { limite = setTimeout(() => res(null), LIMITE_RED_MS); });
    try {
      const resp = await Promise.race([red, agotado]);
      clearTimeout(limite);
      if (resp) return resp;
    } catch (err) {                                  // la red falló antes del límite
      clearTimeout(limite);
      const copia = await buscarCopia(req);
      if (copia) return copia;
      throw err;                                     // sin copia: el error de red original
    }
    // La red tarda demasiado: copia si hay; si no, seguir esperando a la red (resultado o error originales).
    const copia = await buscarCopia(req);
    return copia || red;
  })());
});
