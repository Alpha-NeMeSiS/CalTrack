// Rapports d'erreur envoyés à la table client_errors — audit B-10.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { version } = JSON.parse(readFileSync(join(__dirname, '../../package.json'), 'utf8')) as { version: string };

const insert = vi.fn();
const from = vi.fn(() => ({ insert }));
vi.mock('../shared/supabase', () => ({ supabase: { from } }));

/** Module rechargé à chaque test : il retient les erreurs déjà signalées */
async function loadReportError() {
  vi.resetModules();
  return (await import('./errorReport')).reportError;
}

beforeEach(() => {
  vi.stubEnv('PROD', true);
  insert.mockResolvedValue({ error: null });
});

afterEach(() => {
  vi.unstubAllEnvs();
  insert.mockReset();
  from.mockClear();
});

describe('reportError', () => {
  it('enregistre un rapport anonyme : version, message, pile d’appels, écran, navigateur', async () => {
    const reportError = await loadReportError();
    const error = new TypeError('Cannot read properties of undefined');

    await reportError(error, '\n    at WeeklyTrends\n    at App');

    expect(from).toHaveBeenCalledWith('client_errors');
    expect(insert).toHaveBeenCalledWith({
      app_version: version,
      message: 'TypeError: Cannot read properties of undefined',
      stack: error.stack,
      component_stack: '\n    at WeeklyTrends\n    at App',
      user_agent: navigator.userAgent,
    });
  });

  it('coupe les textes trop longs aux limites de la base', async () => {
    const reportError = await loadReportError();
    const error = new Error('x'.repeat(1000));
    error.stack = 'y'.repeat(5000);

    await reportError(error, 'z'.repeat(5000));

    const report = insert.mock.calls[0][0];
    expect(report.message).toHaveLength(300);
    expect(report.stack).toHaveLength(2000);
    expect(report.component_stack).toHaveLength(2000);
  });

  it('accepte une erreur qui n’est pas un objet Error', async () => {
    const reportError = await loadReportError();
    await reportError('échec brut');
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ message: 'échec brut', stack: null, component_stack: null }));
  });

  it('ne signale qu’une fois la même erreur, et au plus 3 erreurs par page ouverte', async () => {
    const reportError = await loadReportError();

    await reportError(new Error('A'));
    await reportError(new Error('A'));
    await reportError(new Error('B'));
    await reportError(new Error('C'));
    await reportError(new Error('D'));

    expect(insert.mock.calls.map(([report]) => report.message)).toEqual(['Error: A', 'Error: B', 'Error: C']);
  });

  it('n’envoie rien en développement', async () => {
    vi.stubEnv('PROD', false);
    const reportError = await loadReportError();
    await reportError(new Error('A'));
    expect(insert).not.toHaveBeenCalled();
  });

  it('ne lève jamais d’erreur, même hors connexion ou si la base refuse', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const reportError = await loadReportError();

    insert.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(reportError(new Error('A'))).resolves.toBeUndefined();

    insert.mockResolvedValueOnce({ error: { message: 'permission denied' } });
    await expect(reportError(new Error('B'))).resolves.toBeUndefined();
  });
});
