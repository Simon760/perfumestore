import { describe, expect, it } from 'vitest';
import { fetchFrankfurterPeg, fetchTwelveData, type HttpGet, type HttpResult } from './providers';

const now = new Date('2026-12-16T10:00:00Z').getTime();

/** Faux serveur : une réponse (ou une erreur réseau) par chemin d'URL. */
function fakeGet(routes: Record<string, HttpResult | Error>) {
  const calls: string[] = [];
  const get: HttpGet = async (url) => {
    calls.push(url);
    const hit = Object.entries(routes).find(([path]) => url.includes(path));
    if (!hit) return { status: 404, body: null };
    if (hit[1] instanceof Error) throw hit[1];
    return hit[1];
  };
  return { get, calls };
}

describe('fetchTwelveData', () => {
  it('lit le taux et l’horodatage Unix', async () => {
    const { get, calls } = fakeGet({
      '/exchange_rate': { status: 200, body: { symbol: 'EUR/AED', rate: 3.9336, timestamp: now / 1000 - 30 } },
    });
    const quote = await fetchTwelveData(get, 'cle-secrete', now);
    expect(quote).toEqual({ rate: 3.9336, asOfMs: now - 30_000, source: 'twelvedata', eurUsd: null });
    expect(calls[0]).toBe('https://api.twelvedata.com/exchange_rate?symbol=EUR/AED&apikey=cle-secrete');
  });
  it('accepte un taux envoyé sous forme de texte', async () => {
    const { get } = fakeGet({ '/exchange_rate': { status: 200, body: { rate: '3.9336', timestamp: now / 1000 } } });
    expect((await fetchTwelveData(get, 'k', now)).rate).toBe(3.9336);
  });
  it("prend l'heure courante si l'horodatage manque, et jamais une heure future", async () => {
    const missing = fakeGet({ '/exchange_rate': { status: 200, body: { rate: 3.9 } } });
    expect((await fetchTwelveData(missing.get, 'k', now)).asOfMs).toBe(now);
    const future = fakeGet({ '/exchange_rate': { status: 200, body: { rate: 3.9, timestamp: now / 1000 + 600 } } });
    expect((await fetchTwelveData(future.get, 'k', now)).asOfMs).toBe(now);
  });
  it('reconnaît une erreur renvoyée avec un statut HTTP 200', async () => {
    const { get } = fakeGet({
      '/exchange_rate': {
        status: 200,
        body: { code: 429, message: 'You have run out of API credits for the current minute.', status: 'error' },
      },
    });
    await expect(fetchTwelveData(get, 'k', now)).rejects.toThrow(/Twelve Data a répondu 429 : You have run out/);
  });
  it('reconnaît une clé refusée (réponse réelle : HTTP 401 et corps JSON)', async () => {
    const { get } = fakeGet({
      '/exchange_rate': {
        status: 401,
        body: { code: 401, message: '**apikey** parameter is incorrect or not specified.', status: 'error' },
      },
    });
    await expect(fetchTwelveData(get, 'cle-refusee-0123', now)).rejects.toThrow(
      'Twelve Data a répondu 401 : **apikey** parameter is incorrect or not specified.',
    );
  });
  it('reconnaît une erreur HTTP sans corps JSON', async () => {
    const { get } = fakeGet({ '/exchange_rate': { status: 502, body: null } });
    await expect(fetchTwelveData(get, 'k', now)).rejects.toThrow('Twelve Data a répondu 502');
  });
  it("ne laisse jamais la clé dans le message d'erreur", async () => {
    const { get } = fakeGet({
      '/exchange_rate': { status: 401, body: { code: 401, message: 'apikey cle-secrete is invalid', status: 'error' } },
    });
    const error = await fetchTwelveData(get, 'cle-secrete', now).catch((e: Error) => e);
    expect((error as Error).message).toContain('401');
    expect((error as Error).message).not.toContain('cle-secrete');
  });
  it('refuse un taux incohérent (paire inversée, zéro, absent)', async () => {
    for (const rate of [0.2542, 0, 39.3, undefined]) {
      const { get } = fakeGet({ '/exchange_rate': { status: 200, body: { rate, timestamp: now / 1000 } } });
      await expect(fetchTwelveData(get, 'k', now)).rejects.toThrow(/incohérent/);
    }
  });
});

describe('fetchFrankfurterPeg', () => {
  it('multiplie le taux de référence BCE par 3,6725 (API v2)', async () => {
    const { get, calls } = fakeGet({
      '/v2/rate/EUR/USD': { status: 200, body: { date: '2026-12-15', base: 'EUR', quote: 'USD', rate: 1.0704 } },
    });
    const quote = await fetchFrankfurterPeg(get, now);
    expect(quote.rate).toBeCloseTo(1.0704 * 3.6725, 6);
    expect(quote.eurUsd).toBe(1.0704);
    expect(quote.source).toBe('frankfurter-peg');
    expect(calls).toEqual(['https://api.frankfurter.dev/v2/rate/EUR/USD?providers=ecb']);
  });
  it('date la cotation à 16 h, heure de Paris, été comme hiver', async () => {
    const winter = fakeGet({ '/v2/rate/EUR/USD': { status: 200, body: { date: '2026-12-15', rate: 1.07 } } });
    expect(new Date((await fetchFrankfurterPeg(winter.get, now)).asOfMs).toISOString()).toBe('2026-12-15T15:00:00.000Z');
    const summer = fakeGet({ '/v2/rate/EUR/USD': { status: 200, body: { date: '2026-07-15', rate: 1.07 } } });
    expect(new Date((await fetchFrankfurterPeg(summer.get, now)).asOfMs).toISOString()).toBe('2026-07-15T14:00:00.000Z');
  });
  it("lit l'erreur de l'API ({ status, message })", async () => {
    const { get } = fakeGet({ '/v2/rate/EUR/USD': { status: 422, body: { status: 422, message: 'invalid currency: XXX' } } });
    await expect(fetchFrankfurterPeg(get, now)).rejects.toThrow('Frankfurter : réponse 422 : invalid currency: XXX');
  });
  it("se rabat sur l'API v1 si la v2 ne répond pas", async () => {
    const { get, calls } = fakeGet({
      '/v2/rate/EUR/USD': { status: 404, body: { message: 'not found' } },
      '/v1/latest': { status: 200, body: { amount: 1, base: 'EUR', date: '2026-12-15', rates: { USD: 1.0711 } } },
    });
    expect((await fetchFrankfurterPeg(get, now)).eurUsd).toBe(1.0711);
    expect(calls).toHaveLength(2);
  });
  it('ne date pas la cotation dans le futur', async () => {
    const { get } = fakeGet({ '/v2/rate/EUR/USD': { status: 200, body: { date: '2026-12-16', rate: 1.07 } } });
    expect((await fetchFrankfurterPeg(get, now)).asOfMs).toBe(now);
  });
  it('échoue proprement si rien ne répond', async () => {
    const { get } = fakeGet({
      '/v2/rate/EUR/USD': new Error('pas de réponse en 8 s'),
      '/v1/latest': { status: 500, body: null },
    });
    await expect(fetchFrankfurterPeg(get, now)).rejects.toThrow('Frankfurter : pas de réponse en 8 s');
  });
});
