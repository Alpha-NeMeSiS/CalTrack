// Enregistrement du service worker — audit B-04.
//
// Le navigateur n'installe un nouveau service worker (et ne lance donc la purge
// des anciens fichiers, dans « activate ») que si sw.js change. Or sw.js est un
// fichier fixe : on met la version de l'application dans son adresse, pour
// qu'elle change à chaque mise en ligne.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerServiceWorker } from './registerServiceWorker';

const { version } = JSON.parse(readFileSync(join(__dirname, '../../package.json'), 'utf8')) as { version: string };

/** jsdom ne connaît pas navigator.serviceWorker : on en pose un faux. */
function fakeServiceWorkerContainer() {
  const register = vi.fn().mockResolvedValue({});
  Object.defineProperty(navigator, 'serviceWorker', { value: { register }, configurable: true });
  return register;
}

// Écouteurs posés sur window pendant un test, retirés ensuite : sinon l'écouteur
// « load » d'un test réagirait aussi à l'événement du test suivant.
const listeners: Array<[string, EventListenerOrEventListenerObject]> = [];

beforeEach(() => {
  const addEventListener = window.addEventListener.bind(window);
  vi.spyOn(window, 'addEventListener').mockImplementation((type, listener, options) => {
    listeners.push([type, listener]);
    addEventListener(type, listener, options);
  });
});

afterEach(() => {
  for (const [type, listener] of listeners.splice(0)) window.removeEventListener(type, listener);
  vi.unstubAllEnvs();
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

describe('registerServiceWorker', () => {
  it('met la version de l’application dans l’adresse de sw.js', () => {
    vi.stubEnv('PROD', true);
    const register = fakeServiceWorkerContainer();

    registerServiceWorker();
    window.dispatchEvent(new Event('load'));

    expect(register).toHaveBeenCalledWith(`/sw.js?v=${version}`);
  });

  it('n’enregistre rien en développement', () => {
    vi.stubEnv('PROD', false);
    const register = fakeServiceWorkerContainer();

    registerServiceWorker();
    window.dispatchEvent(new Event('load'));

    expect(register).not.toHaveBeenCalled();
  });
});
