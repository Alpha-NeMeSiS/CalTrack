// Limites des valeurs pour 100 g acceptées par la base (contraintes CHECK des
// tables favorite_foods et recipe_ingredients). À garder identiques aux
// migrations : le test nutritionLimits.test.ts le vérifie.
//
// Audit B-01 : 1 000 kcal, et non 900. 100 g de matière grasse pure font
// environ 900 kcal, mais Ciqual arrondit un peu au-dessus (huile de
// tournesol : 901 kcal), ce qui faisait échouer favoris et recettes.

export const MAX_KCAL_PER_100G = 1000;
/** Protéines, lipides, glucides et fibres : au plus 100 g dans 100 g */
export const MAX_GRAMS_PER_100G = 100;

export interface NutritionPer100g {
  kcal_per_100g: number;
  protein_g: number;
  fat_g: number;
  carbs_g: number;
  fiber_g?: number;
}

const within = (value: number, max: number) => Number.isFinite(value) && value >= 0 && value <= max;

/** Valeurs pour 100 g que la base accepte d'enregistrer */
export function fitsNutritionLimits(values: NutritionPer100g): boolean {
  return (
    within(values.kcal_per_100g, MAX_KCAL_PER_100G) &&
    [values.protein_g, values.fat_g, values.carbs_g, values.fiber_g ?? 0].every((grams) => within(grams, MAX_GRAMS_PER_100G))
  );
}
