// Limites des valeurs nutritionnelles, les mêmes partout : saisie manuelle,
// Open Food Facts, et base de données (contraintes CHECK des tables foods,
// favorite_foods et recipe_ingredients). À garder identiques aux migrations :
// le test nutritionLimits.test.ts le vérifie.
//
// Audit B-01 : 1 000 kcal, et non 900. 100 g de matière grasse pure font
// environ 900 kcal, mais Ciqual arrondit un peu au-dessus (huile de
// tournesol : 901 kcal), ce qui faisait échouer favoris et recettes.
//
// Audit B-05 : sans limite haute, une faute de frappe (9 000 kcal, 250 g de
// protéines pour 100 g, 80 kg d'un aliment) faussait le bilan du jour et
// l'ajustement automatique des calories.
import { formatDecimal } from '../../shared/format';

export const MAX_KCAL_PER_100G = 1000;
/** Protéines, lipides, glucides et fibres : au plus 100 g dans 100 g */
export const MAX_GRAMS_PER_100G = 100;
/** Quantité d'un aliment : même limite que la modification du journal et les recettes */
export const MAX_QUANTITY_G = 5000;

export interface NutritionPer100g {
  kcal_per_100g: number;
  protein_g: number;
  fat_g: number;
  carbs_g: number;
  fiber_g?: number;
}

/** Champ d'une saisie de valeurs nutritionnelles */
export type NutrientField = 'kcal' | 'protein_g' | 'fat_g' | 'carbs_g' | 'fiber_g';

const within = (value: number, max: number) => Number.isFinite(value) && value >= 0 && value <= max;

/** Valeurs pour 100 g que la base accepte d'enregistrer */
export function fitsNutritionLimits(values: NutritionPer100g): boolean {
  return (
    within(values.kcal_per_100g, MAX_KCAL_PER_100G) &&
    [values.protein_g, values.fat_g, values.carbs_g, values.fiber_g ?? 0].every((grams) => within(grams, MAX_GRAMS_PER_100G))
  );
}

/**
 * Message d'erreur si `value` est impossible pour `grams` g d'aliment (plus de
 * 1 000 kcal ou de 100 g de nutriment pour 100 g), sinon null.
 */
export function nutrientTooHighMessage(field: NutrientField, value: number, grams: number): string | null {
  const maxPer100g = field === 'kcal' ? MAX_KCAL_PER_100G : MAX_GRAMS_PER_100G;
  const max = (maxPer100g * grams) / 100;
  if (value <= max) return null;
  const unit = field === 'kcal' ? 'kcal' : 'g';
  return `Valeur trop élevée : ${formatDecimal(max)} ${unit} au plus pour ${formatDecimal(grams)} g.`;
}

/** Message d'erreur si la quantité dépasse 5 000 g, sinon null */
export function quantityTooHighMessage(grams: number): string | null {
  return grams > MAX_QUANTITY_G ? `La quantité ne peut pas dépasser ${formatDecimal(MAX_QUANTITY_G)} g.` : null;
}
