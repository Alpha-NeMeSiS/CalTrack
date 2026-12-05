// Appel à Open Food Facts avec un nouvel essai en cas de panne passagère.
// Open Food Facts renvoie parfois une erreur 5xx pendant quelques secondes, ou
// la connexion est coupée : on réessaie une fois avant d'afficher
// « indisponible ». Un 404 (produit inconnu) n'est jamais réessayé.
// Placé hors de functions/ : Netlify y traiterait chaque fichier comme une fonction.
//
// Audit B-07 :
// - un 429 (« trop de requêtes ») n'est plus réessayé : Open Food Facts demande
//   de ralentir, insister 300 ms plus tard aggrave la situation ;
// - Open Food Facts a 6 s pour répondre, nouvel essai compris. Sans délai, un
//   serveur muet laissait la fonction (et la recherche dans l'app) en attente.

export const RETRY_DELAY_MS = 300;

/** Temps accordé à Open Food Facts, nouvel essai compris */
export const OFF_TIMEOUT_MS = 6000;

const isTransient = (status: number) => status >= 500;

export async function fetchWithRetry(
  url: string,
  init: Omit<RequestInit, 'signal'>,
  retries = 1,
  delayMs = RETRY_DELAY_MS,
): Promise<Response> {
  // Un seul délai pour tous les essais ; il couvre aussi la lecture de la
  // réponse (response.json()) par l'appelant.
  const signal = AbortSignal.timeout(OFF_TIMEOUT_MS);
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, { ...init, signal });
      if (!isTransient(response.status) || attempt >= retries) return response;
    } catch (error) {
      // Délai écoulé : inutile de réessayer, il n'en reste plus
      if (signal.aborted || attempt >= retries) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
}
