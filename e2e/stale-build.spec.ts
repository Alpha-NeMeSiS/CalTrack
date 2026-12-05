// Audit B-03 : page ouverte pendant une mise en ligne. Les écrans secondaires
// sont des fichiers chargés à la demande, dont le nom change à chaque version ;
// Netlify ne sert plus ceux de l'ancienne version (404). On simule ici ce 404
// sur le build de production.
import { expect, test, type Page } from '@playwright/test';
import { mockSupabase, signIn } from './fixtures/supabase';

// Le service worker servirait les fichiers lui-même, hors de page.route
test.use({ serviceWorkers: 'block' });

/** L'écran Tendances (fichier séparé) répond 404, comme après une mise en ligne */
async function removeTrendsScreen(page: Page, times?: number) {
  await page.route(
    '**/assets/WeeklyTrends-*.js',
    (route) => route.fulfill({ status: 404, contentType: 'text/html', body: 'Not Found' }),
    times ? { times } : undefined
  );
}

/**
 * Note dans la session si « Une erreur est survenue » s'affiche, même un
 * instant avant le rechargement (la note survit au rechargement)
 */
async function watchForGenericError(page: Page) {
  // Script en texte : les fichiers e2e sont compilés sans les types du DOM
  await page.evaluate(`
    new MutationObserver(() => {
      if (document.body?.textContent?.includes('Une erreur est survenue')) {
        sessionStorage.setItem('e2e-generic-error-seen', '1');
      }
    }).observe(document, { childList: true, subtree: true, characterData: true });
  `);
}

async function openTrends(page: Page) {
  await page.getByRole('button', { name: /Tendances/ }).first().click();
}

test.beforeEach(async ({ page }) => {
  await mockSupabase(page);
  await signIn(page);
  await page.goto('/');
  await expect(page.getByText('Journal du jour')).toBeVisible();
});

test('fichier d’une ancienne version introuvable : la page se recharge seule', async ({ page }) => {
  await removeTrendsScreen(page, 1);
  await watchForGenericError(page);
  const reloaded = page.waitForEvent('load');
  await openTrends(page);
  await reloaded;

  // Nouvelle version chargée : le journal s'affiche, pas l'écran d'erreur
  await expect(page.getByText('Journal du jour')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  // Pas même un instant avant le rechargement
  expect(await page.evaluate(() => sessionStorage.getItem('e2e-generic-error-seen'))).toBeNull();

  // L'écran Tendances s'ouvre maintenant normalement
  await openTrends(page);
  await expect(page.getByRole('heading', { name: /Tendances/ }).first()).toBeVisible();
});

test('fichier toujours introuvable après le rechargement : pas de boucle, message clair', async ({ page }) => {
  await removeTrendsScreen(page);
  const reloaded = page.waitForEvent('load');
  await openTrends(page);
  await reloaded;
  await expect(page.getByText('Journal du jour')).toBeVisible();

  await openTrends(page);
  await expect(page.getByRole('alert')).toContainText('Une nouvelle version de CalTrack est disponible');
});
