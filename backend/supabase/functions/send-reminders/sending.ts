// Envoi des rappels push (sans dépendance à Deno : testé avec Vitest).
//
// Audit B-14 :
// - les clés VAPID sont lues AVANT de marquer les rappels « envoyés » : si
//   leur lecture échoue, aucun rappel n'est réclamé et ils partiront au
//   passage suivant (avant, ceux du jour étaient perdus) ;
// - un envoi vers un service push (Google, Mozilla, Apple…) a 10 s au plus :
//   un service lent ne bloque plus tous les suivants ;
// - les rappels partent en parallèle, 5 à la fois, et l'échec de l'un
//   n'empêche pas les autres.
import { buildReminderMessage, DueReminder, PushMessage } from './reminders.ts';

/** Délai maximal d'un envoi vers un service push */
export const PUSH_TIMEOUT_MS = 10_000;
/** Rappels envoyés en même temps, au plus */
export const PUSH_CONCURRENCY = 5;

/** Requête chiffrée préparée par web-push (generateRequestDetails) */
export interface PushRequest {
  endpoint: string;
  method: string;
  headers: Record<string, string>;
  body: BodyInit | null;
}

/** Envoie une notification ; abandonne au bout de 10 s */
export function postPush(request: PushRequest): Promise<Response> {
  return fetch(request.endpoint, {
    method: request.method,
    headers: request.headers,
    body: request.body,
    signal: AbortSignal.timeout(PUSH_TIMEOUT_MS),
  });
}

export interface SendResult {
  sent: number;
  removed: number;
  failed: number;
}

/** Les trois étapes, fournies par index.ts (Supabase, web-push) */
export interface ReminderSteps<Keys> {
  getVapidKeys(): Promise<Keys>;
  /** Rappels dus, marqués « envoyés » dans la base (claim_due_reminders) */
  claimDueReminders(): Promise<DueReminder[]>;
  sendToUser(userId: string, message: PushMessage, keys: Keys): Promise<SendResult>;
}

/** Envoie les rappels dus ; renvoie les totaux pour le journal de la fonction */
export async function sendDueReminders<Keys>(steps: ReminderSteps<Keys>) {
  const keys = await steps.getVapidKeys();
  const reminders = await steps.claimDueReminders();
  const totals = { due: reminders.length, sent: 0, removed: 0, failed: 0 };

  await forEachLimited(reminders, PUSH_CONCURRENCY, async (reminder) => {
    try {
      const result = await steps.sendToUser(reminder.user_id, buildReminderMessage(reminder), keys);
      totals.sent += result.sent;
      totals.removed += result.removed;
      totals.failed += result.failed;
    } catch (error) {
      totals.failed += 1;
      console.error('Rappel non envoyé', reminder.kind, error);
    }
  });
  return totals;
}

/** Traite les éléments en parallèle, `limit` à la fois au plus */
async function forEachLimited<T>(items: readonly T[], limit: number, task: (item: T) => Promise<void>) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const item = items[next];
      next += 1;
      await task(item);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}
