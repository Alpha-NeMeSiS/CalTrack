// Audit B-01 : ce que l'application enregistre doit être accepté par la base.
// L'huile de tournesol de Ciqual (901 kcal/100 g) dépassait l'ancienne limite
// des favoris et des ingrédients de recettes (900) : les deux échouaient.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  fitsNutritionLimits,
  MAX_GRAMS_PER_100G,
  MAX_KCAL_PER_100G,
  MAX_QUANTITY_G,
  nutrientTooHighMessage,
  quantityTooHighMessage,
} from './nutritionLimits';

const ROOT = join(__dirname, '../../..');
const MIGRATIONS = join(ROOT, 'backend/supabase/migrations');

interface CiqualRow {
  code: string;
  name: string;
  kcal_per_100g: number;
  protein_g: number;
  fat_g: number;
  carbs_g: number;
  fiber_g: number;
}

const ciqual = JSON.parse(readFileSync(join(ROOT, 'public/data/ciqual-min.json'), 'utf8')) as CiqualRow[];

/** Dernière définition (dans l'ordre des migrations) d'une contrainte CHECK */
function lastConstraintDefinition(constraint: string): string | undefined {
  let found: string | undefined;
  for (const file of readdirSync(MIGRATIONS).sort()) {
    const sql = readFileSync(join(MIGRATIONS, file), 'utf8');
    const match = new RegExp(`ADD CONSTRAINT ${constraint}\\s+CHECK\\s*\\(([^;]+)\\);`, 'i').exec(sql);
    if (match) found = match[1];
  }
  return found;
}

describe('limites des valeurs nutritionnelles', () => {
  it('chaque aliment Ciqual est accepté par la base', () => {
    const refused = ciqual.filter((row) => !fitsNutritionLimits(row)).map((row) => `${row.code} ${row.name}`);
    expect(refused).toEqual([]);
  });

  it('accepte l’huile de tournesol, refuse une valeur impossible', () => {
    const oil = { kcal_per_100g: 901, protein_g: 0, fat_g: 100, carbs_g: 0, fiber_g: 0 };
    expect(fitsNutritionLimits(oil)).toBe(true);
    expect(fitsNutritionLimits({ ...oil, kcal_per_100g: 1001 })).toBe(false);
    expect(fitsNutritionLimits({ ...oil, fat_g: 101 })).toBe(false);
    expect(fitsNutritionLimits({ ...oil, carbs_g: -1 })).toBe(false);
  });

  it.each(['favorite_foods', 'recipe_ingredients', 'foods'])('la base de %s utilise les mêmes limites', (table) => {
    expect(lastConstraintDefinition(`${table}_kcal_per_100g_check`)).toContain(`AND ${MAX_KCAL_PER_100G}`);
    expect(MAX_GRAMS_PER_100G).toBe(100);
  });

  // Audit B-05 : les aliments personnels n'avaient aucune limite haute en base
  it.each(['protein_g', 'fat_g', 'carbs_g', 'fiber_g'])('la base de foods limite %s pour 100 g', (column) => {
    expect(lastConstraintDefinition(`foods_${column}_check`)).toContain(`AND ${MAX_GRAMS_PER_100G}`);
  });
});

// Audit B-05 : une faute de frappe (9 000 kcal, 250 g de protéines pour 100 g)
// faussait le bilan du jour et l'ajustement automatique des calories.
// Nombres à la française : espace fine insécable (U+202F) entre les milliers
describe('nutrientTooHighMessage', () => {
  it('accepte une valeur possible pour 100 g', () => {
    expect(nutrientTooHighMessage('kcal', 1000, 100)).toBeNull();
    expect(nutrientTooHighMessage('fat_g', 100, 100)).toBeNull();
  });

  it('refuse plus de 1 000 kcal ou de 100 g de nutriment pour 100 g', () => {
    expect(nutrientTooHighMessage('kcal', 1001, 100)).toBe('Valeur trop élevée : 1\u202f000 kcal au plus pour 100 g.');
    expect(nutrientTooHighMessage('protein_g', 250, 100)).toBe('Valeur trop élevée : 100 g au plus pour 100 g.');
  });

  it('rapporte la limite à la quantité saisie', () => {
    expect(nutrientTooHighMessage('kcal', 2500, 250)).toBeNull();
    expect(nutrientTooHighMessage('kcal', 2600, 250)).toBe('Valeur trop élevée : 2\u202f500 kcal au plus pour 250 g.');
    expect(nutrientTooHighMessage('fat_g', 60, 50)).toBe('Valeur trop élevée : 50 g au plus pour 50 g.');
  });
});

describe('quantityTooHighMessage', () => {
  it('limite une quantité à 5 000 g, comme la modification du journal et les recettes', () => {
    expect(MAX_QUANTITY_G).toBe(5000);
    expect(quantityTooHighMessage(5000)).toBeNull();
    expect(quantityTooHighMessage(5001)).toBe('La quantité ne peut pas dépasser 5\u202f000 g.');
  });
});
