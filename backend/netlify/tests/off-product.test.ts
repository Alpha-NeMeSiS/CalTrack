// @vitest-environment node
// Placé hors de backend/netlify/functions/ : Netlify y traiterait chaque fichier comme une fonction.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { handler } from '../functions/off-product';
import { OFF_USER_AGENT } from '../lib/productNutrition';
import { resetRateLimit } from '../lib/rateLimit';
import { silentServer, useFakeClock, watch } from './silentServer';

const fetchMock = vi.fn();

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
  // Voir off-search.test.ts : le compteur de débit est en mémoire.
  resetRateLimit();
});

const call = (code?: string) => {
  vi.stubGlobal('fetch', fetchMock);
  return handler({ queryStringParameters: code === undefined ? {} : { code } });
};

describe('off-product', () => {
  it('refuse un code qui n’est pas un code-barres', async () => {
    for (const code of [undefined, '', 'abc', '1234567', '123456789012345', '30176204220a3']) {
      const response = await call(code);
      expect(response.statusCode).toBe(400);
      expect(response.headers['Cache-Control']).toBe('no-store');
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('renvoie le produit avec les champs utiles', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          code: '3017620422003',
          status: 1,
          product: {
            code: '3017620422003',
            product_name: 'Nutella',
            brands: 'Nutella, Ferrero',
            image_small_url: 'https://images.openfoodfacts.org/n.jpg',
            nutriments: { 'energy-kcal_100g': 539 },
            serving_size: '15 g',
            ingredients_text: 'ignoré',
          },
        }),
        { status: 200 },
      ),
    );

    const response = await call(' 3017620422003 ');

    expect(response.statusCode).toBe(200);
    expect(response.headers['Cache-Control']).toContain('max-age=');
    const url = new URL(fetchMock.mock.calls[0][0] as string);
    expect(url.pathname).toBe('/api/v2/product/3017620422003');
    expect(url.searchParams.get('fields')).toContain('nutriments');
    expect(JSON.parse(response.body)).toEqual({
      product: {
        code: '3017620422003',
        product_name: 'Nutella',
        brands: 'Nutella, Ferrero',
        image_small_url: 'https://images.openfoodfacts.org/n.jpg',
        nutriments: { 'energy-kcal_100g': 539 },
        serving_size: '15 g',
      },
    });
  });

  it('signale un produit inconnu (404 ou statut 0)', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ status: 0, status_verbose: 'product not found' }), { status: 404 }),
    );
    expect((await call('3245678901236')).statusCode).toBe(404);

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ status: 0 }), { status: 200 }));
    const response = await call('3245678901236');
    expect(response.statusCode).toBe(404);
    expect(JSON.parse(response.body)).toEqual({ error: 'not_found' });
  });

  it('ne met pas en cache une panne d’Open Food Facts qui dure (deux essais)', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(new Response('busy', { status: 503 })));
    const unavailable = await call('3017620422003');
    expect(unavailable.statusCode).toBe(502);
    expect(unavailable.headers['Cache-Control']).toBe('no-store');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    fetchMock.mockReset();
    fetchMock.mockRejectedValue(new Error('network'));
    const offline = await call('3017620422003');
    expect(offline.statusCode).toBe(503);
    expect(offline.headers['Cache-Control']).toBe('no-store');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('réessaie une fois quand Open Food Facts a une panne passagère', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response('bad gateway', { status: 502 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: 1, product: { code: '3250393399282', product_name: 'Paquito' } }), { status: 200 }),
      );
    const response = await call('3250393399282');
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body).product.product_name).toBe('Paquito');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('réessaie aussi après une coupure réseau', async () => {
    fetchMock
      .mockRejectedValueOnce(new Error('ECONNRESET'))
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: 1, product: { code: '3017620422003' } }), { status: 200 }));
    expect((await call('3017620422003')).statusCode).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('ne réessaie pas un produit inconnu', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ status: 0 }), { status: 404 }));
    expect((await call('3245678901236')).statusCode).toBe(404);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  // Audit B-07 : sans délai, le scanner restait en attente aussi longtemps
  // qu'Open Food Facts ne répondait pas.
  it('renvoie 503 en moins de 7 s si Open Food Facts ne répond pas', async () => {
    useFakeClock();
    fetchMock.mockImplementation(silentServer());

    const pending = call('3017620422003');
    const state = watch(pending);
    await vi.advanceTimersByTimeAsync(7000);

    expect(state.settled).toBe(true);
    const response = await pending;
    expect(response.statusCode).toBe(503);
    expect(JSON.parse(response.body)).toEqual({ error: 'unavailable' });
  });
});

// Audit B-17 : Open Food Facts demande un vrai contact, pour pouvoir prévenir
// avant de bloquer. L'adresse support@caltrack.app n'appartenait pas au projet.
describe('en-tête User-Agent envoyé à Open Food Facts', () => {
  it('donne l’adresse du site comme contact, avec la version de CalTrack', () => {
    const { version } = JSON.parse(readFileSync(join(__dirname, '../../../package.json'), 'utf8')) as { version: string };
    const [major, minor] = version.split('.');
    expect(OFF_USER_AGENT).toBe(`CalTrack/${major}.${minor} (+https://caltrack-ap.netlify.app)`);
  });

  it('fiche produit : même en-tête que la recherche', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ status: 0 }), { status: 404 }));
    await call('3017620422003');
    expect(fetchMock.mock.calls[0][1].headers['User-Agent']).toBe(OFF_USER_AGENT);
  });
});
