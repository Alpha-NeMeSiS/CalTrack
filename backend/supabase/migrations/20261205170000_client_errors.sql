/*
  # Audit B-10 : rapports d'erreur de l'application

  ## Le problème
  Quand un utilisateur tombe sur « Une erreur est survenue », personne ne le
  sait : aucune erreur de production n'est enregistrée (audit A-25).

  ## Après cette migration
  Le garde-fou de l'application (AppErrorBoundary) enregistre un rapport
  anonyme dans `client_errors` : version, message, pile d'appels, navigateur.
  Aucune colonne ne relie le rapport à un compte.

  - Tout visiteur peut écrire un rapport (l'erreur peut arriver avant la
    connexion), personne ne peut les relire par l'API : seulement dans le
    tableau de bord Supabase (ou par SQL) :

        SELECT created_at, app_version, message, component_stack
        FROM public.client_errors ORDER BY created_at DESC LIMIT 20;

  - La clé publique de l'application permettant d'écrire, les abus sont
    bornés : tailles limitées, au plus 30 rapports par heure (les suivants
    sont ignorés sans erreur), conservation 30 jours.
*/

CREATE TABLE public.client_errors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  app_version text NOT NULL,
  message text NOT NULL CHECK (char_length(message) BETWEEN 1 AND 300),
  stack text CHECK (char_length(stack) <= 2000),
  component_stack text CHECK (char_length(component_stack) <= 2000),
  user_agent text CHECK (char_length(user_agent) <= 300)
);

COMMENT ON TABLE public.client_errors IS
  'Audit B-10 : rapports d''erreur anonymes de l''application (insertion seule, 30 rapports par heure au plus, conservés 30 jours).';

-- Date de création et purge : lues à chaque rapport
CREATE INDEX client_errors_created_at_idx ON public.client_errors (created_at);

-- Écriture seule pour l'application, aucune lecture
REVOKE ALL ON public.client_errors FROM anon, authenticated;
GRANT INSERT ON public.client_errors TO anon, authenticated;

ALTER TABLE public.client_errors ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Signaler une erreur de CalTrack"
  ON public.client_errors FOR INSERT TO anon, authenticated
  WITH CHECK (app_version ~ '^[0-9]+\.[0-9]+\.[0-9]+$');

-- Avant chaque rapport : date du serveur, purge des rapports de plus de
-- 30 jours, et plafond de 30 rapports par heure. SECURITY DEFINER : le
-- visiteur n'a pas le droit de lire ni de supprimer les rapports.
CREATE FUNCTION public.client_errors_before_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  NEW.created_at := now();

  DELETE FROM public.client_errors WHERE created_at < now() - interval '30 days';

  IF (SELECT count(*) FROM public.client_errors WHERE created_at > now() - interval '1 hour') >= 30 THEN
    RETURN NULL; -- ignoré sans erreur
  END IF;

  RETURN NEW;
END $$;

-- Fonction de déclencheur uniquement : personne ne l'appelle directement
REVOKE EXECUTE ON FUNCTION public.client_errors_before_insert() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER client_errors_before_insert
  BEFORE INSERT ON public.client_errors
  FOR EACH ROW EXECUTE FUNCTION public.client_errors_before_insert();
