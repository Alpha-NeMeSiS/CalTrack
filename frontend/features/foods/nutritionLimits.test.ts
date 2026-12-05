// Audit B-01 : ce que l'application enregistre doit être accepté par la base.
// L'huile de tournesol de Ciqual (901 kcal/100 g) dépassait l'ancienne limite
// des favoris et des ingrédients de recettes (900) : les deux échouaient.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fitsNutritionLimits, MAX_GRAMS_PER_100G, MAX_KCAL_PER_100G } from './nutritionLimits';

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

  it.each(['favorite_foods', 'recipe_ingredients'])('la base de %s utilise les mêmes limites', (table) => {
    expect(lastConstraintDefinition(`${table}_kcal_per_100g_check`)).toContain(`AND ${MAX_KCAL_PER_100G}`);
    expect(MAX_GRAMS_PER_100G).toBe(100);
  });
});
