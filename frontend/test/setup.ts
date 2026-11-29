// Initialisation commune à tous les tests (référencé dans vite.config.ts)
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Node 25+ ajoute ses propres localStorage et sessionStorage (localStorage vaut
// undefined sans --localstorage-file). Vitest 1.6 ne remplace pas une globale
// qui existe déjà : on remet le stockage de jsdom (absent en environnement node).
const dom = (globalThis as { jsdom?: { window: Pick<Window, 'localStorage' | 'sessionStorage'> } }).jsdom;
if (dom) {
  for (const key of ['localStorage', 'sessionStorage'] as const) {
    Object.defineProperty(globalThis, key, { configurable: true, enumerable: true, value: dom.window[key] });
  }
}

// Démonte les composants React rendus après chaque test
afterEach(() => {
  cleanup();
});
