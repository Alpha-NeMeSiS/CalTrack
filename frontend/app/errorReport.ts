// Suivi des erreurs en production (audit B-10, déjà relevé en A-25).
//
// Quand le garde-fou (AppErrorBoundary) affiche « Une erreur est survenue »,
// un rapport anonyme part dans la table client_errors : version, message,
// pile d'appels, écran et navigateur. Rien ne le relie au compte, et
// l'application ne peut pas relire les rapports : on les consulte dans le
// tableau de bord Supabase. Pas de service tiers.
//
// La base borne aussi les abus (30 rapports par heure, conservés 30 jours) :
// voir la migration …_client_errors.sql.
import { supabase } from '../shared/supabase';

/** Tailles maximales acceptées par la base */
const LIMITS = { message: 300, stack: 2000, componentStack: 2000, userAgent: 300 };

/** Une même erreur se répète souvent (rendu relancé) : un rapport suffit */
const MAX_REPORTS_PER_PAGE = 3;
const reported = new Set<string>();

function truncate(text: string | null | undefined, max: number): string | null {
  return text ? text.slice(0, max) : null;
}

function describe(error: unknown): string {
  const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return truncate(text, LIMITS.message) || 'Erreur sans message';
}

/**
 * Enregistre un rapport d'erreur, en production seulement. Ne lève jamais
 * d'erreur : hors connexion ou en cas de refus, le rapport est perdu.
 */
export async function reportError(error: unknown, componentStack?: string | null): Promise<void> {
  if (!import.meta.env.PROD) return;

  const message = describe(error);
  if (reported.has(message) || reported.size >= MAX_REPORTS_PER_PAGE) return;
  reported.add(message);

  try {
    const { error: refused } = await supabase.from('client_errors').insert({
      app_version: __APP_VERSION__,
      message,
      stack: truncate(error instanceof Error ? error.stack : null, LIMITS.stack),
      component_stack: truncate(componentStack, LIMITS.componentStack),
      user_agent: truncate(navigator.userAgent, LIMITS.userAgent),
    });
    if (refused) console.warn('Rapport d’erreur non enregistré :', refused.message);
  } catch {
    // Hors connexion : rien à faire, l'utilisateur voit déjà le message d'erreur
  }
}
