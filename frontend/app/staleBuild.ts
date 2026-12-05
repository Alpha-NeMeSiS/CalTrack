// Application restée ouverte pendant une mise en ligne (audit B-03).
//
// Les écrans secondaires sont des fichiers séparés, chargés à la demande
// (React.lazy, audit A-12), dont le nom change à chaque version. Netlify ne sert
// que les fichiers de la dernière version : une page ouverte avant la mise en
// ligne demande un fichier qui n'existe plus (404), et l'écran ne peut pas
// s'afficher. Vite le signale par l'événement « vite:preloadError ».
//
// On recharge alors la page une fois, pour récupérer la nouvelle version. Si le
// fichier manque encore juste après (panne, hors connexion), on ne recharge pas
// de nouveau : jamais de boucle de rechargements.
//
// Dans les deux cas, l'erreur suit son cours jusqu'au garde-fou
// (AppErrorBoundary), qui la reconnaît et annonce « Une nouvelle version de
// CalTrack est disponible ». On n'appelle pas event.preventDefault() : Vite
// renverrait alors un module vide, React planterait sur une autre erreur et le
// garde-fou afficherait « Une erreur est survenue » le temps du rechargement.

/** Intervalle minimal entre deux rechargements automatiques */
export const STALE_BUILD_RELOAD_INTERVAL_MS = 60_000;

const LAST_RELOAD_KEY = 'caltrack-stale-build-reload-at';

type ReloadableWindow = Pick<Window, 'addEventListener'> & { location: Pick<Location, 'reload'> };
type SessionStore = Pick<Storage, 'getItem' | 'setItem'>;

/** Messages des navigateurs quand un fichier chargé à la demande est introuvable */
const STALE_BUILD_MESSAGES = [
  'Failed to fetch dynamically imported module', // Chrome, Edge
  'error loading dynamically imported module', // Firefox
  'Importing a module script failed', // Safari
  'Unable to preload CSS', // Vite (feuille de style d'un écran)
];

/** true si l'erreur vient d'un fichier d'une ancienne version introuvable */
export function isStaleBuildError(error: unknown): boolean {
  return error instanceof Error && STALE_BUILD_MESSAGES.some((message) => error.message.includes(message));
}

/**
 * Installe le rechargement automatique (une fois par minute au plus).
 * Paramètres injectables pour les tests.
 */
export function installStaleBuildReload(
  win: ReloadableWindow = window,
  storage: SessionStore = window.sessionStorage,
  now: () => number = Date.now
): void {
  win.addEventListener('vite:preloadError', () => {
    try {
      const last = Number(storage.getItem(LAST_RELOAD_KEY)) || 0;
      if (last && now() - last < STALE_BUILD_RELOAD_INTERVAL_MS) return;
      storage.setItem(LAST_RELOAD_KEY, String(now()));
    } catch {
      // Stockage indisponible : impossible de garantir l'absence de boucle
      return;
    }
    win.location.reload();
  });
}
