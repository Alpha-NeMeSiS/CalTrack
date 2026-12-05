// @vitest-environment node
// Appels à Open Food Facts avec un nouvel essai — audit B-07.
// Placé hors de backend/netlify/functions/ : Netlify y traiterait chaque fichier comme une fonction.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchWithRetry } from '../lib/fetchWithRetry';
import { silentServer, useFakeClock, watch } from './silentServer';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const URL_OFF = 'https://search.openfoodfacts.org/search?q=nutella';

describe('fetchWithRetry', () => {
  it('réessaie une fois une panne passagère (erreur 5xx)', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('busy', { status: 503 }))
      .mockResolvedValueOnce(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const response = await fetchWithRetry(URL_OFF, {}, 1, 0);

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('ne réessaie pas un 429 : Open Food Facts demande de ralentir', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('too many requests', { status: 429 }));
    vi.stubGlobal('fetch', fetchMock);

    const response = await fetchWithRetry(URL_OFF, {}, 1, 0);

    expect(response.status).toBe(429);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('abandonne au bout de 6 s si Open Food Facts ne répond pas, sans nouvel essai', async () => {
    useFakeClock();
    const fetchMock = silentServer();
    vi.stubGlobal('fetch', fetchMock);

    const pending = fetchWithRetry(URL_OFF, {});
    const state = watch(pending);

    await vi.advanceTimersByTimeAsync(5900);
    expect(state.settled).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(state.settled).toBe(true);
    await expect(pending).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('les 6 s valent pour les deux essais ensemble', async () => {
    useFakeClock();
    const slowFailure = () => new Promise<Response>((resolve) => setTimeout(() => resolve(new Response('busy', { status: 503 })), 4000));
    const fetchMock = vi.fn().mockImplementationOnce(slowFailure).mockImplementation(silentServer());
    vi.stubGlobal('fetch', fetchMock);

    const pending = fetchWithRetry(URL_OFF, {});
    const state = watch(pending);

    await vi.advanceTimersByTimeAsync(6100);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(state.settled).toBe(true);
    await expect(pending).rejects.toThrow();
  });
});
