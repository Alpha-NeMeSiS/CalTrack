// Audit B-03 : après une mise en ligne, un écran chargé à la demande peut
// demander un fichier de l'ancienne version, que Netlify ne sert plus (404).
import { describe, expect, it, vi } from 'vitest';
import { installStaleBuildReload, isStaleBuildError, STALE_BUILD_RELOAD_INTERVAL_MS } from './staleBuild';

/** Fenêtre simulée : événements, rechargement et horloge contrôlés */
function fakeWindow(start = 1_000_000) {
  const target = new EventTarget();
  const reload = vi.fn();
  const store = new Map<string, string>();
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  };
  let now = start;
  const win = Object.assign(target, { location: { reload } });
  installStaleBuildReload(win, storage, () => now);

  /** Échec de chargement d'un fichier, tel que Vite le signale */
  const preloadError = () => {
    const event = new Event('vite:preloadError', { cancelable: true });
    win.dispatchEvent(event);
    return event;
  };
  return { reload, preloadError, advance: (ms: number) => (now += ms), store };
}

describe('installStaleBuildReload', () => {
  it('recharge la page une fois pour récupérer la nouvelle version', () => {
    const { reload, preloadError } = fakeWindow();
    const event = preloadError();
    expect(reload).toHaveBeenCalledTimes(1);
    // L'erreur n'est pas absorbée : sinon Vite renverrait un module vide et le
    // garde-fou afficherait « Une erreur est survenue » le temps du rechargement.
    // Elle y arrive telle quelle et il annonce une nouvelle version.
    expect(event.defaultPrevented).toBe(false);
  });

  it('ne recharge pas en boucle si le fichier manque encore après le rechargement', () => {
    const { reload, preloadError, advance } = fakeWindow();
    preloadError();
    advance(5_000);
    const second = preloadError();
    expect(reload).toHaveBeenCalledTimes(1);
    // Le garde-fou annonce la nouvelle version et propose de recharger
    expect(second.defaultPrevented).toBe(false);
  });

  it('recharge de nouveau pour une mise en ligne suivante', () => {
    const { reload, preloadError, advance } = fakeWindow();
    preloadError();
    advance(STALE_BUILD_RELOAD_INTERVAL_MS + 1);
    preloadError();
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('sans stockage disponible, ne recharge pas (pas de boucle possible)', () => {
    const target = new EventTarget();
    const reload = vi.fn();
    const win = Object.assign(target, { location: { reload } });
    const broken = {
      getItem: () => {
        throw new Error('stockage bloqué');
      },
      setItem: () => {
        throw new Error('stockage bloqué');
      },
    };
    installStaleBuildReload(win, broken, () => 0);
    const event = new Event('vite:preloadError', { cancelable: true });
    win.dispatchEvent(event);
    expect(reload).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });
});

describe('isStaleBuildError', () => {
  it.each([
    'Failed to fetch dynamically imported module: https://caltrack-ap.netlify.app/assets/GoalPage-BRp2FxUg.js', // Chrome
    'Importing a module script failed.', // Safari
    'error loading dynamically imported module: https://caltrack-ap.netlify.app/assets/GoalPage-BRp2FxUg.js', // Firefox
    'Unable to preload CSS for /assets/WeeklyTrends-x.css', // Vite
  ])('reconnaît « %s »', (message) => {
    expect(isStaleBuildError(new Error(message))).toBe(true);
  });

  it('ne confond pas avec une autre erreur', () => {
    expect(isStaleBuildError(new Error('rendu impossible'))).toBe(false);
    expect(isStaleBuildError('Failed to fetch dynamically imported module')).toBe(false);
    expect(isStaleBuildError(null)).toBe(false);
  });
});
