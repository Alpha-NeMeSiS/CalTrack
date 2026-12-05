// Enregistre le service worker (public/sw.js) en production uniquement :
// en développement, il mettrait en cache des fichiers que Vite recharge à chaud.
//
// Audit B-04 : le navigateur n'installe un nouveau service worker (et ne lance
// donc pas « activate », qui purge les fichiers des anciennes versions) que si
// le contenu ou l'adresse de sw.js change. sw.js ne change presque jamais :
// la version de l'application dans l'adresse le réinstalle à chaque mise en ligne.
export function registerServiceWorker() {
  if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`/sw.js?v=${encodeURIComponent(__APP_VERSION__)}`).catch((error) => {
      // Non bloquant : l'application fonctionne sans service worker
      console.error('Service worker registration failed:', error);
    });
  });
}
