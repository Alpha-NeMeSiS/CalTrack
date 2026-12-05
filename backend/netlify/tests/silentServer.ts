// Outils de test : un Open Food Facts qui ne répond pas, et une horloge simulée.
// Pas de « .test » dans le nom : ce fichier ne contient pas de tests.
import { vi } from 'vitest';

/**
 * Horloge simulée, AbortSignal.timeout compris. vi.useFakeTimers ne remplace
 * pas AbortSignal.timeout (Node l'arme avec un minuteur interne) : on le refait
 * avec setTimeout, que l'horloge simulée contrôle. Le comportement est le même.
 */
export function useFakeClock() {
  vi.useFakeTimers();
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms: number) => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(new DOMException('The operation was aborted due to timeout', 'TimeoutError')), ms);
    return controller.signal;
  });
}

/**
 * fetch qui ne répond jamais, comme un serveur muet. Il échoue seulement si
 * l'appel est annulé (signal), comme le vrai fetch.
 */
export function silentServer() {
  return vi.fn(
    (_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        const signal = init?.signal;
        signal?.addEventListener('abort', () => reject(signal.reason));
      }),
  );
}

/** Indique si une promesse a abouti (réussite ou échec), sans l'attendre. */
export function watch<T>(promise: Promise<T>) {
  const state = { settled: false };
  promise.then(
    () => (state.settled = true),
    () => (state.settled = true),
  );
  return state;
}
