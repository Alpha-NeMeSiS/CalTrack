/*
  # Audit B-05 et B-06 : aliments personnels (table foods)

  ## B-05 : limites hautes des valeurs pour 100 g
  Les valeurs n'avaient qu'une limite basse (>= 0) : on pouvait enregistrer
  9 000 kcal ou 250 g de protéines pour 100 g. Une faute de frappe faussait
  alors le bilan du jour et l'ajustement automatique des calories, et
  l'aliment ne pouvait pas être mis en favori (limites de favorite_foods).
  Mêmes limites que favorite_foods et recipe_ingredients : 1 000 kcal et
  100 g par nutriment. Côté application : frontend/features/foods/nutritionLimits.ts
  (vérifié par nutritionLimits.test.ts).

  ## B-06 : seuls les aliments de base peuvent être publics
  La lecture autorise « is_public OU user_id = moi », et l'insertion vérifie
  seulement « user_id = moi ». Un compte pouvait donc envoyer par l'API un
  aliment is_public = true, lisible par tous les autres. Un aliment public
  n'a désormais pas de propriétaire (base commune).

  Vérifié en production le 05/12/2026 avant la migration : 12 aliments, tous
  publics et sans propriétaire, au plus 579 kcal et 50 g pour 100 g. Aucune
  ligne existante n'est refusée.
*/

ALTER TABLE public.foods DROP CONSTRAINT IF EXISTS foods_kcal_per_100g_check;
ALTER TABLE public.foods ADD CONSTRAINT foods_kcal_per_100g_check CHECK (kcal_per_100g BETWEEN 0 AND 1000);

ALTER TABLE public.foods DROP CONSTRAINT IF EXISTS foods_protein_g_check;
ALTER TABLE public.foods ADD CONSTRAINT foods_protein_g_check CHECK (protein_g BETWEEN 0 AND 100);

ALTER TABLE public.foods DROP CONSTRAINT IF EXISTS foods_fat_g_check;
ALTER TABLE public.foods ADD CONSTRAINT foods_fat_g_check CHECK (fat_g BETWEEN 0 AND 100);

ALTER TABLE public.foods DROP CONSTRAINT IF EXISTS foods_carbs_g_check;
ALTER TABLE public.foods ADD CONSTRAINT foods_carbs_g_check CHECK (carbs_g BETWEEN 0 AND 100);

ALTER TABLE public.foods DROP CONSTRAINT IF EXISTS foods_fiber_g_check;
ALTER TABLE public.foods ADD CONSTRAINT foods_fiber_g_check CHECK (fiber_g BETWEEN 0 AND 100);

ALTER TABLE public.foods DROP CONSTRAINT IF EXISTS foods_public_has_no_owner;
ALTER TABLE public.foods ADD CONSTRAINT foods_public_has_no_owner CHECK (NOT is_public OR user_id IS NULL);
