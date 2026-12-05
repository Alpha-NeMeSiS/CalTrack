/*
  # Audit B-13 : deux rappels dus au même passage, un seul était envoyé

  ## Le problème
  `claim_due_reminders` marquait la pesée et le journal comme « envoyés » dans
  deux `UPDATE` de la même ligne de `user_preferences`, dans une seule
  requête. Postgres n'applique alors qu'une des deux modifications : avec la
  pesée et le journal réglés à la même heure, un seul rappel partait, l'autre
  15 min plus tard.

  ## Après cette migration
  Un seul `UPDATE` par utilisateur, qui marque les deux rappels à la fois.
  La sous-requête verrouille la ligne (`FOR UPDATE`) et lit son état à jour :
  deux exécutions simultanées ne réclament toujours pas le même rappel.
  Le reste de la fonction (rappels dus, fuseaux, droits) ne change pas.
*/

CREATE OR REPLACE FUNCTION public.claim_due_reminders(p_now timestamptz DEFAULT now())
RETURNS TABLE (user_id uuid, kind text, local_date date, entry_count integer)
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH prefs AS (
    SELECT
      p.user_id,
      p.reminder_weigh_in_time,
      p.reminder_log_time,
      p.reminder_weigh_in_sent_on,
      p.reminder_log_sent_on,
      (p_now AT TIME ZONE tz.name) AS local_ts
    FROM public.user_preferences p
    -- Fuseau inconnu : utilisateur ignoré (pas d'erreur pour les autres)
    JOIN pg_catalog.pg_timezone_names tz ON tz.name = p.timezone
    WHERE (p.reminder_weigh_in_time IS NOT NULL OR p.reminder_log_time IS NOT NULL)
      AND EXISTS (SELECT 1 FROM public.push_subscriptions s WHERE s.user_id = p.user_id)
  ),
  due AS (
    SELECT pr.user_id, 'weigh_in'::text AS kind, pr.local_ts::date AS local_date
    FROM prefs pr
    WHERE pr.reminder_weigh_in_time IS NOT NULL
      AND pr.local_ts - (pr.local_ts::date + pr.reminder_weigh_in_time) >= interval '0'
      AND pr.local_ts - (pr.local_ts::date + pr.reminder_weigh_in_time) < interval '1 hour'
      AND (pr.reminder_weigh_in_sent_on IS NULL OR pr.reminder_weigh_in_sent_on < pr.local_ts::date)
      AND NOT EXISTS (
        SELECT 1 FROM public.weight_logs w WHERE w.user_id = pr.user_id AND w.date = pr.local_ts::date
      )
    UNION ALL
    SELECT pr.user_id, 'log'::text, pr.local_ts::date
    FROM prefs pr
    WHERE pr.reminder_log_time IS NOT NULL
      AND pr.local_ts - (pr.local_ts::date + pr.reminder_log_time) >= interval '0'
      AND pr.local_ts - (pr.local_ts::date + pr.reminder_log_time) < interval '1 hour'
      AND (pr.reminder_log_sent_on IS NULL OR pr.reminder_log_sent_on < pr.local_ts::date)
      AND NOT EXISTS (
        SELECT 1 FROM public.entries e
        WHERE e.user_id = pr.user_id AND e.date = pr.local_ts::date AND e.meal_type = 'dinner'
      )
  ),
  -- Une ligne par utilisateur : date du rappel de pesée et du journal (ou NULL)
  due_by_user AS (
    SELECT
      d.user_id,
      max(d.local_date) FILTER (WHERE d.kind = 'weigh_in') AS weigh_in_date,
      max(d.local_date) FILTER (WHERE d.kind = 'log') AS log_date
    FROM due d
    GROUP BY d.user_id
  ),
  -- Audit B-13 : un seul UPDATE par ligne, qui marque les deux rappels.
  -- La sous-requête verrouille la ligne et lit son état à jour : la décision
  -- (claim_*) est revérifiée si une autre exécution vient de la modifier.
  claimed AS (
    UPDATE public.user_preferences up
    SET
      reminder_weigh_in_sent_on = CASE WHEN c.claim_weigh_in THEN c.weigh_in_date ELSE up.reminder_weigh_in_sent_on END,
      reminder_log_sent_on = CASE WHEN c.claim_log THEN c.log_date ELSE up.reminder_log_sent_on END
    FROM (
      SELECT
        cur.user_id,
        dbu.weigh_in_date,
        dbu.log_date,
        (dbu.weigh_in_date IS NOT NULL
          AND (cur.reminder_weigh_in_sent_on IS NULL OR cur.reminder_weigh_in_sent_on < dbu.weigh_in_date)) AS claim_weigh_in,
        (dbu.log_date IS NOT NULL
          AND (cur.reminder_log_sent_on IS NULL OR cur.reminder_log_sent_on < dbu.log_date)) AS claim_log
      FROM public.user_preferences cur
      JOIN due_by_user dbu ON dbu.user_id = cur.user_id
      FOR UPDATE OF cur
    ) c
    WHERE up.user_id = c.user_id
      AND (c.claim_weigh_in OR c.claim_log)
    RETURNING c.user_id, c.claim_weigh_in, c.claim_log
  )
  SELECT
    d.user_id,
    d.kind,
    d.local_date,
    (SELECT count(*)::integer FROM public.entries e WHERE e.user_id = d.user_id AND e.date = d.local_date)
  FROM due d
  JOIN claimed c ON c.user_id = d.user_id
  WHERE (d.kind = 'weigh_in' AND c.claim_weigh_in)
     OR (d.kind = 'log' AND c.claim_log);
$$;

-- CREATE OR REPLACE garde les droits : réservée à la tâche planifiée
-- (service_role), refusée à anon et authenticated. Vérifié par 06_reminders.sql.
