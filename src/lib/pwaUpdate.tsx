import { registerSW } from 'virtual:pwa-register';
import { toast } from 'react-hot-toast';

/*
 * Updates für die installierte App.
 * Die App fragt regelmäßig nach einer neuen Version (alle 15 Minuten und immer, wenn sie
 * wieder in den Vordergrund kommt). Eine neue Version wird nur dann sofort geladen, wenn dabei
 * nichts verloren gehen kann: direkt nach dem Start oder während die App im Hintergrund liegt
 * und kein Dialog (z. B. ein halb ausgefülltes Formular) offen ist. Sonst erscheint ein Hinweis
 * mit „Aktualisieren“.
 */

const CHECK_EVERY = 15 * 60_000;
const MIN_GAP = 60_000;
const STARTUP_WINDOW = 15_000;

const startedAt = Date.now();
let ready = false;
let applying = false;
let apply: (reload?: boolean) => Promise<void> = async () => {};

const dialogOpen = () => !!document.querySelector('[role="dialog"], [aria-modal="true"]');

function applyNow() {
  if (applying) return;
  applying = true;
  void apply(true);
}

function offerUpdate() {
  toast(
    (t) => (
      <span className="flex items-center gap-3">
        <span>Neue Version verfügbar.</span>
        <button
          type="button"
          className="rounded-md bg-brand-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-brand-700"
          onClick={() => {
            toast.dismiss(t.id);
            applyNow();
          }}
        >
          Aktualisieren
        </button>
      </span>
    ),
    { id: 'pwa-update', duration: Infinity },
  );
}

export function setupPwaUpdates() {
  let lastCheck = 0;

  apply = registerSW({
    immediate: true,
    onNeedRefresh() {
      ready = true;
      if (Date.now() - startedAt < STARTUP_WINDOW && !dialogOpen()) applyNow();
      else if (document.visibilityState === 'hidden' && !dialogOpen()) applyNow();
      else offerUpdate();
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      const check = () => {
        if (Date.now() - lastCheck < MIN_GAP || !navigator.onLine) return;
        lastCheck = Date.now();
        registration.update().catch(() => {});
      };
      setInterval(() => {
        if (document.visibilityState === 'visible') check();
      }, CHECK_EVERY);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
        // Wartet schon eine neue Version und niemand schaut hin: jetzt laden
        else if (ready && !dialogOpen()) applyNow();
      });
    },
  });
}
