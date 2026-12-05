-- Rapports d'erreur de l'application (table client_errors) — audit B-10.
-- Quand le garde-fou affiche « Une erreur est survenue », l'application
-- enregistre un rapport anonyme. Tout visiteur peut en écrire (l'erreur peut
-- arriver avant la connexion), personne ne peut les relire par l'API.

-- Visiteur non connecté : insertion comme le fait l'API (RETURNING 1, sans relecture)
SET ROLE anon;
WITH inserted AS (
  INSERT INTO public.client_errors (app_version, message, stack, component_stack, user_agent)
  VALUES ('2.4.1', 'Cannot read properties of undefined', 'TypeError: …', 'at WeeklyTrends', 'Mozilla/5.0')
  RETURNING 1
)
SELECT test.ok((SELECT count(*) = 1 FROM inserted), 'visiteur non connecté : rapport enregistré');

SELECT test.raises($$ SELECT * FROM public.client_errors $$, '42501', 'visiteur : ne peut pas relire les rapports');
SELECT test.raises($$ DELETE FROM public.client_errors $$, '42501', 'visiteur : ne peut pas supprimer les rapports');
SELECT test.raises(
  $$ INSERT INTO public.client_errors (app_version, message) VALUES ('pas une version', 'x') $$,
  '42501', 'rapport refusé sans numéro de version de CalTrack'
);
SELECT test.raises(
  $$ INSERT INTO public.client_errors (app_version, message) VALUES ('2.4.1', repeat('x', 301)) $$,
  '23514', 'message de plus de 300 caractères refusé'
);
SELECT test.raises(
  $$ INSERT INTO public.client_errors (app_version, message, stack) VALUES ('2.4.1', 'x', repeat('x', 2001)) $$,
  '23514', 'pile d''appels de plus de 2 000 caractères refusée'
);
RESET ROLE;

-- Utilisateur connecté : même chose, et le rapport ne dit pas qui il est
SELECT test.create_user('alice');
SELECT test.login(test.uid('alice'));
SET ROLE authenticated;
INSERT INTO public.client_errors (app_version, message) VALUES ('2.4.1', 'Erreur pendant la connexion');
SELECT test.raises($$ SELECT * FROM public.client_errors $$, '42501', 'utilisateur : ne peut pas relire les rapports');
SELECT test.raises(
  $$ UPDATE public.client_errors SET message = 'modifié' $$,
  '42501', 'utilisateur : ne peut pas modifier les rapports'
);
RESET ROLE;

SELECT test.ok(
  NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'client_errors' AND column_name IN ('user_id', 'email', 'ip')
  ),
  'rapport anonyme : aucune colonne pour l''utilisateur'
);

-- La date vient du serveur, pas du navigateur
SET ROLE anon;
INSERT INTO public.client_errors (app_version, message, created_at) VALUES ('2.4.1', 'date imposée', '2000-01-01');
RESET ROLE;
SELECT test.ok(
  (SELECT created_at = now() FROM public.client_errors WHERE message = 'date imposée'),
  'date du rapport fixée par le serveur'
);

-- Conservation : 30 jours. Les rapports plus anciens partent au rapport suivant.
UPDATE public.client_errors SET created_at = now() - interval '31 days' WHERE message = 'date imposée';
SET ROLE anon;
INSERT INTO public.client_errors (app_version, message) VALUES ('2.4.1', 'rapport suivant');
RESET ROLE;
SELECT test.ok(
  NOT EXISTS (SELECT 1 FROM public.client_errors WHERE message = 'date imposée'),
  'rapport de plus de 30 jours supprimé'
);

-- Au plus 30 rapports par heure, tous visiteurs confondus : les suivants sont
-- ignorés sans erreur (protection contre un envoi en boucle ou malveillant)
SET ROLE anon;
INSERT INTO public.client_errors (app_version, message)
SELECT '2.4.1', 'rafale ' || n FROM generate_series(1, 40) AS n;
RESET ROLE;
SELECT test.ok(
  (SELECT count(*) = 30 FROM public.client_errors WHERE created_at > now() - interval '1 hour'),
  'au plus 30 rapports par heure, les suivants ignorés'
);
