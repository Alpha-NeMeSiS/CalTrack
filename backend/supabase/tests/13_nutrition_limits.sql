-- Audit B-01 : la base accepte jusqu'à 1 000 kcal pour 100 g dans les favoris
-- et les ingrédients de recettes. Avec l'ancienne limite (900), l'huile de
-- tournesol de Ciqual (901 kcal) ne pouvait être ni mise en favori ni
-- utilisée dans une recette.

SELECT test.create_user('alice');
SELECT test.login(test.uid('alice'));
SET ROLE authenticated;

-- Favoris
INSERT INTO public.favorite_foods (user_id, label, kcal_per_100g, protein_g, fat_g, carbs_g, fiber_g, default_qty_g)
VALUES (auth.uid(), 'Huile de tournesol', 901, 0, 100, 0, 0, 10);
SELECT test.ok(
  (SELECT kcal_per_100g = 901 FROM public.favorite_foods WHERE user_id = auth.uid() AND label = 'Huile de tournesol'),
  'favori : huile de tournesol de Ciqual (901 kcal/100 g) acceptée'
);
SELECT test.raises(
  $$ INSERT INTO public.favorite_foods (user_id, label, kcal_per_100g, protein_g, fat_g, carbs_g, fiber_g, default_qty_g)
     VALUES (auth.uid(), 'Valeur impossible', 1001, 0, 100, 0, 0, 10) $$,
  '23514',
  'favori : plus de 1 000 kcal/100 g refusé'
);

-- Recettes (enregistrées par save_recipe)
CREATE TEMP TABLE vinaigrette AS
  SELECT * FROM public.save_recipe(NULL, 'Vinaigrette', 4, NULL, $json$[
    {"label": "Huile de tournesol", "qty_g": 30, "kcal_per_100g": 901, "protein_g": 0, "fat_g": 100, "carbs_g": 0, "fiber_g": 0},
    {"label": "Huile de beurre ou Beurre concentré", "qty_g": 5, "kcal_per_100g": 900.2, "protein_g": 0.3, "fat_g": 99.9, "carbs_g": 0, "fiber_g": 0},
    {"label": "Vinaigre de vin", "qty_g": 10, "kcal_per_100g": 20, "protein_g": 0, "fat_g": 0, "carbs_g": 0.3, "fiber_g": 0}
  ]$json$::jsonb);
SELECT test.ok(
  (SELECT count(*) = 3 FROM public.recipe_ingredients WHERE recipe_id = (SELECT id FROM vinaigrette)),
  'recette : ingrédients au-dessus de 900 kcal/100 g acceptés'
);
SELECT test.raises(
  $$ SELECT public.save_recipe(NULL, 'Impossible', 1, NULL,
       '[{"label": "Valeur impossible", "qty_g": 10, "kcal_per_100g": 1001, "protein_g": 0, "fat_g": 100, "carbs_g": 0, "fiber_g": 0}]'::jsonb) $$,
  '23514',
  'recette : ingrédient à plus de 1 000 kcal/100 g refusé'
);

RESET ROLE;
