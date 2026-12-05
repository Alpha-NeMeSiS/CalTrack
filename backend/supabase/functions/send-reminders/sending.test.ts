// @vitest-environment node
// Envoi des rappels push — audit B-14.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DueReminder } from './reminders';
import { postPush, sendDueReminders } from './sending';
import { silentServer, useFakeClock, watch } from '../../../netlify/tests/silentServer';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const reminder = (userId: string, kind: DueReminder['kind'] = 'weigh_in'): DueReminder => ({
  user_id: userId,
  kind,
  local_date: '2026-12-05',
  entry_count: 0,
});

const SENT_ONCE = { sent: 1, removed: 0, failed: 0 };

describe('sendDueReminders', () => {
  it('lit les clés VAPID AVANT de marquer les rappels « envoyés » : sinon ils seraient perdus', async () => {
    const claimDueReminders = vi.fn(async () => [reminder('alice')]);
    const steps = {
      getVapidKeys: vi.fn(async () => {
        throw new Error('Vault indisponible');
      }),
      claimDueReminders,
      sendToUser: vi.fn(async () => SENT_ONCE),
    };

    await expect(sendDueReminders(steps)).rejects.toThrow('Vault indisponible');
    expect(claimDueReminders).not.toHaveBeenCalled();
  });

  it('envoie chaque rappel dû avec son message et additionne les résultats', async () => {
    const sendToUser = vi.fn(async () => SENT_ONCE);
    const totals = await sendDueReminders({
      getVapidKeys: async () => 'clés',
      claimDueReminders: async () => [reminder('alice', 'weigh_in'), reminder('alice', 'log')],
      sendToUser,
    });

    expect(totals).toEqual({ due: 2, sent: 2, removed: 0, failed: 0 });
    expect(sendToUser).toHaveBeenCalledWith('alice', expect.objectContaining({ tag: 'caltrack-weigh-in' }), 'clés');
    expect(sendToUser).toHaveBeenCalledWith('alice', expect.objectContaining({ tag: 'caltrack-log' }), 'clés');
  });

  it('un rappel en échec n’empêche pas l’envoi des suivants', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const sendToUser = vi
      .fn()
      .mockRejectedValueOnce(new Error('lecture des abonnements impossible'))
      .mockResolvedValue(SENT_ONCE);

    const totals = await sendDueReminders({
      getVapidKeys: async () => 'clés',
      claimDueReminders: async () => [reminder('alice'), reminder('bob'), reminder('carole')],
      sendToUser,
    });

    expect(totals).toEqual({ due: 3, sent: 2, removed: 0, failed: 1 });
  });

  it('envoie plusieurs rappels en même temps, 5 au plus', async () => {
    let active = 0;
    let busiest = 0;
    const sendToUser = vi.fn(async () => {
      active += 1;
      busiest = Math.max(busiest, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
      return SENT_ONCE;
    });

    const totals = await sendDueReminders({
      getVapidKeys: async () => 'clés',
      claimDueReminders: async () => Array.from({ length: 12 }, (_, i) => reminder(`u${i}`)),
      sendToUser,
    });

    expect(totals.sent).toBe(12);
    expect(busiest).toBe(5);
  });
});

describe('postPush', () => {
  const request = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
    method: 'POST',
    headers: { TTL: '14400' },
    body: 'chiffré',
  };

  it('transmet la requête préparée par web-push', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);

    const response = await postPush(request);

    expect(response.status).toBe(201);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://fcm.googleapis.com/fcm/send/abc',
      expect.objectContaining({ method: 'POST', headers: { TTL: '14400' }, body: 'chiffré' })
    );
  });

  it('abandonne au bout de 10 s un service push qui ne répond pas', async () => {
    useFakeClock();
    vi.stubGlobal('fetch', silentServer());

    const pending = postPush(request);
    const state = watch(pending);

    await vi.advanceTimersByTimeAsync(9900);
    expect(state.settled).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(state.settled).toBe(true);
    await expect(pending).rejects.toThrow();
  });
});
