// Les tests utilisent le stockage de jsdom, quelle que soit la version de Node.
// Node 25+ ajoute son propre localStorage (vide sans --localstorage-file) :
// voir frontend/test/setup.ts.
import { describe, expect, it } from 'vitest';

describe('stockage du navigateur dans les tests', () => {
  it('localStorage fonctionne', () => {
    localStorage.setItem('caltrack-test', 'ok');
    expect(window.localStorage.getItem('caltrack-test')).toBe('ok');
    localStorage.clear();
    expect(localStorage.getItem('caltrack-test')).toBeNull();
  });

  it('sessionStorage fonctionne', () => {
    sessionStorage.setItem('caltrack-test', 'ok');
    expect(window.sessionStorage.getItem('caltrack-test')).toBe('ok');
    sessionStorage.clear();
    expect(sessionStorage.getItem('caltrack-test')).toBeNull();
  });
});
