// Audit B-08 : les polices sont servies par CalTrack. Avant, elles venaient de
// Google Fonts, et l'adresse IP de chaque visiteur partait chez Google.
import { expect, test } from '@playwright/test';
import { mockSupabase } from './fixtures/supabase';

test('les polices Inter et Bangers viennent de CalTrack, jamais de Google', async ({ page }) => {
  const requested: string[] = [];
  page.on('request', (request) => requested.push(request.url()));
  await mockSupabase(page);

  // Écran de connexion : texte en Inter, logo « CalTrack » en Bangers
  await page.goto('/');
  await expect(page.getByRole('button', { name: /Se connecter/ }).first()).toBeVisible();

  // Script en texte : les fichiers e2e sont compilés sans les types du DOM
  const loadedFamilies = () =>
    page.evaluate(`document.fonts.ready.then(() =>
      [...document.fonts].filter((font) => font.status === 'loaded').map((font) => font.family.replace(/"/g, ''))
    )`);
  await expect.poll(loadedFamilies).toEqual(expect.arrayContaining(['Inter', 'Bangers']));

  expect(requested.filter((url) => /fonts\.(googleapis|gstatic)\.com/.test(url))).toEqual([]);
});
