/*
  # Audit B-01 : jusqu'à 1 000 kcal pour 100 g dans les favoris et les recettes

  ## Le problème
  Les tables favorite_foods et recipe_ingredients refusaient plus de 900 kcal
  pour 100 g (migrations 20261108170840 et 20261108225422). Or la base Ciqual
  livrée avec l'application contient deux aliments au-dessus :
    - 17440 Huile de tournesol : 901 kcal ;
    - 16401 Huile de beurre ou Beurre concentré : 900,18 kcal (900,2 arrondi).
  Mettre l'huile de tournesol en favori, ou enregistrer une recette qui en
  contient, échouait donc. 100 g de matière grasse pure font environ 900 kcal :
  les tables de composition arrondissent un peu au-dessus.

  ## Après cette migration
  Limite portée à 1 000 kcal pour 100 g. Une valeur au-delà reste refusée
  (erreur de saisie). Côté application : frontend/features/foods/nutritionLimits.ts,
  vérifié par nutritionLimits.test.ts.

  Élargir une contrainte ne refuse aucune ligne existante : sans risque pour
  les données déjà enregistrées.
*/

ALTER TABLE public.favorite_foods DROP CONSTRAINT IF EXISTS favorite_foods_kcal_per_100g_check;
ALTER TABLE public.favorite_foods ADD CONSTRAINT favorite_foods_kcal_per_100g_check CHECK (kcal_per_100g BETWEEN 0 AND 1000);

ALTER TABLE public.recipe_ingredients DROP CONSTRAINT IF EXISTS recipe_ingredients_kcal_per_100g_check;
ALTER TABLE public.recipe_ingredients ADD CONSTRAINT recipe_ingredients_kcal_per_100g_check CHECK (kcal_per_100g BETWEEN 0 AND 1000);
