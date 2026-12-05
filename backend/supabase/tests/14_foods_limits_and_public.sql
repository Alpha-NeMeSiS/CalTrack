-- Aliments personnels (table foods).
-- Audit B-05 : les valeurs pour 100 g n'avaient aucune limite haute ; une faute
-- de frappe (9 000 kcal, 250 g de protéines) faussait le bilan du jour.
-- Audit B-06 : un utilisateur pouvait publier un aliment, lisible par tous.

SELECT test.create_user('alice');
SELECT test.login(test.uid('alice'));
SET ROLE authenticated;

-- B-05 : mêmes limites que les favoris et les recettes
INSERT INTO public.foods (user_id, name, kcal_per_100g, protein_g, fat_g, carbs_g, fiber_g)
VALUES (auth.uid(), 'Huile de tournesol', 901, 0, 100, 0, 0);
SELECT test.ok(
  (SELECT count(*) = 1 FROM public.foods WHERE user_id = auth.uid() AND name = 'Huile de tournesol'),
  'aliment personnel : 901 kcal et 100 g de lipides pour 100 g acceptés'
);
SELECT test.raises(
  $$ INSERT INTO public.foods (user_id, name, kcal_per_100g, protein_g, fat_g, carbs_g)
     VALUES (auth.uid(), 'Faute de frappe', 9000, 1, 1, 1) $$,
  '23514', 'aliment personnel : plus de 1 000 kcal/100 g refusé'
);
SELECT test.raises(
  $$ INSERT INTO public.foods (user_id, name, kcal_per_100g, protein_g, fat_g, carbs_g)
     VALUES (auth.uid(), 'Faute de frappe', 400, 250, 1, 1) $$,
  '23514', 'aliment personnel : plus de 100 g de protéines pour 100 g refusé'
);
SELECT test.raises(
  $$ INSERT INTO public.foods (user_id, name, kcal_per_100g, protein_g, fat_g, carbs_g)
     VALUES (auth.uid(), 'Faute de frappe', 400, 1, 101, 1) $$,
  '23514', 'aliment personnel : plus de 100 g de lipides pour 100 g refusé'
);
SELECT test.raises(
  $$ INSERT INTO public.foods (user_id, name, kcal_per_100g, protein_g, fat_g, carbs_g)
     VALUES (auth.uid(), 'Faute de frappe', 400, 1, 1, 101) $$,
  '23514', 'aliment personnel : plus de 100 g de glucides pour 100 g refusé'
);
SELECT test.raises(
  $$ INSERT INTO public.foods (user_id, name, kcal_per_100g, protein_g, fat_g, carbs_g, fiber_g)
     VALUES (auth.uid(), 'Faute de frappe', 400, 1, 1, 1, 101) $$,
  '23514', 'aliment personnel : plus de 100 g de fibres pour 100 g refusé'
);
SELECT test.raises(
  $$ UPDATE public.foods SET kcal_per_100g = 9000 WHERE user_id = auth.uid() $$,
  '23514', 'aliment personnel : modification au-delà de la limite refusée'
);

-- B-06 : seuls les aliments de base (sans propriétaire) peuvent être publics
SELECT test.raises(
  $$ INSERT INTO public.foods (user_id, name, kcal_per_100g, protein_g, fat_g, carbs_g, is_public)
     VALUES (auth.uid(), 'Mon aliment pour tous', 50, 1, 1, 1, true) $$,
  '23514', 'un utilisateur ne peut pas publier son aliment'
);
SELECT test.raises(
  $$ UPDATE public.foods SET is_public = true WHERE user_id = auth.uid() $$,
  '23514', 'un utilisateur ne peut pas rendre public un aliment existant'
);

RESET ROLE;

-- La base commune reste possible : aliment public sans propriétaire
INSERT INTO public.foods (name, kcal_per_100g, protein_g, fat_g, carbs_g, is_public)
VALUES ('Pomme (base commune)', 52, 0.3, 0.2, 14, true);
SELECT test.ok(
  (SELECT is_public FROM public.foods WHERE name = 'Pomme (base commune)'),
  'aliment de base sans propriétaire : public accepté'
);
