// Service worker: permite instalar la app y abrirla aunque la señal esté mala.
// Estrategia: primero internet (para tener siempre la última versión); si falla, la copia guardada.
const CACHE = 'mis-cuentas-v45';
const ARCHIVOS = ['./', 'index.html', 'css/estilos.css', 'js/app.js', 'js/datos.js', 'js/lector.js', 'js/deudas.js', 'js/captura.js', 'js/respaldo.js', 'js/analisis.js', 'js/calendario.js', 'js/hoja.js', 'js/config.js', 'vendor/supabase.js', 'vendor/xlsx-estilos.min.js',
  'manifest.webmanifest', 'iconos/icono.svg', 'iconos/icono-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // los datos nunca se guardan aquí
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }) // siempre pregunta si hay versión nueva
      .then((r) => { const copia = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copia)); return r; })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('index.html')))
  );
});
