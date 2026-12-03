// Android „Teilen mit Büro Manager“: Dateien aus dem Teilen-Menü kurz zwischenlegen,
// die Seite /eingang lädt sie dann mit der Anmeldung der Person hoch.
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'POST' || url.pathname !== '/eingang/teilen') return;
  // Echte Aufrufe aus dem Teilen-Menü kommen mit „none“. Formulare fremder Webseiten nicht annehmen.
  // Zusätzlich lädt /eingang nichts hoch, bevor die Person „Übernehmen“ tippt.
  const site = event.request.headers.get('sec-fetch-site');
  if (site === 'cross-site' || site === 'same-site') {
    event.respondWith(Response.redirect('/eingang', 303));
    return;
  }
  event.respondWith(
    (async () => {
      try {
        const form = await event.request.formData();
        const cache = await caches.open('share-target');
        let i = 0;
        for (const file of form.getAll('files')) {
          if (!(file instanceof File) || !file.size) continue;
          await cache.put(
            `/__geteilt/${Date.now()}-${i++}`,
            new Response(file, { headers: { 'content-type': file.type || 'application/octet-stream', 'x-file-name': encodeURIComponent(file.name || 'Geteilt') } }),
          );
        }
      } catch (e) {
        // ohne Dateien trotzdem zum Eingang
      }
      return Response.redirect('/eingang?geteilt=1', 303);
    })(),
  );
});
