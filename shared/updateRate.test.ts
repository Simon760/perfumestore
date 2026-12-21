import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type FxRate, type ShopSettings } from './fx';
import type { HttpGet, Quote } from './providers';
import { runFxUpdate, standardProviders, type FxStore, type Provider } from './updateRate';

const MIN = 60_000;
const wednesday = new Date('2026-12-16T10:00:00Z').getTime();
const saturday = new Date('2026-12-19T12:00:00Z').getTime();

function memoryStore(initial: FxRate | null, settings: Partial<ShopSettings> = {}) {
  const state = { rate: initial, writes: 0 };
  const store: FxStore = {
    loadRate: async () => state.rate,
    loadSettings: async () => ({ ...DEFAULT_SETTINGS, ...settings }),
    saveRate: async (rate) => {
      state.rate = rate;
      state.writes++;
    },
    saveFailure: async (failure) => {
      state.rate = state.rate ? { ...state.rate, ...failure } : null;
      state.writes++;
    },
  };
  return { store, state };
}

function known(overrides: Partial<FxRate> = {}): FxRate {
  return {
    pair: 'EUR/AED',
    rate: 3.93,
    asOfMs: wednesday - 2 * MIN,
    fetchedAtMs: wednesday - 2 * MIN,
    source: 'twelvedata',
    derivedFromEurUsd: null,
    lastAttemptMs: wednesday - 2 * MIN,
    lastError: null,
    primaryError: null,
    consecutiveFailures: 0,
    ...overrides,
  };
}

function provider(id: Provider['id'], result: Partial<Quote> | Error) {
  const p = {
    id,
    calls: 0,
    fetch: async (nowMs: number): Promise<Quote> => {
      p.calls++;
      if (result instanceof Error) throw result;
      return { rate: 3.94, asOfMs: nowMs - 5000, source: id, eurUsd: null, ...result };
    },
  };
  return p;
}

describe('runFxUpdate', () => {
  it('enregistre le taux de Twelve Data avec sa valeur, son heure et sa source', async () => {
    const { store, state } = memoryStore(null);
    const td = provider('twelvedata', { rate: 3.9336 });
    const fallback = provider('frankfurter-peg', { rate: 3.93 });
    const result = await runFxUpdate({ nowMs: wednesday, store, providers: [td, fallback] });
    expect(result.outcome).toBe('updated');
    expect(state.rate).toMatchObject({
      rate: 3.9336,
      asOfMs: wednesday - 5000,
      fetchedAtMs: wednesday,
      source: 'twelvedata',
      lastError: null,
      primaryError: null,
      consecutiveFailures: 0,
    });
    expect(fallback.calls).toBe(0);
  });

  it("respecte l'intervalle réglé : 2 minutes par défaut", async () => {
    const td = provider('twelvedata', {});
    const fresh = memoryStore(known({ fetchedAtMs: wednesday - 1 * MIN, lastAttemptMs: wednesday - 1 * MIN }));
    expect((await runFxUpdate({ nowMs: wednesday, store: fresh.store, providers: [td] })).outcome).toBe('skipped');
    expect(td.calls).toBe(0);
    expect(fresh.state.writes).toBe(0);

    const due = memoryStore(known({ fetchedAtMs: wednesday - 2 * MIN + 3000, lastAttemptMs: wednesday - 2 * MIN + 3000 }));
    expect((await runFxUpdate({ nowMs: wednesday, store: due.store, providers: [td] })).outcome).toBe('updated');
    expect(td.calls).toBe(1);
  });

  it('passe à chaque minute quand on règle 1 minute', async () => {
    const td = provider('twelvedata', {});
    const { store } = memoryStore(known({ fetchedAtMs: wednesday - 1 * MIN + 2000, lastAttemptMs: wednesday - 1 * MIN + 2000 }), { fxIntervalMinutes: 1 });
    expect((await runFxUpdate({ nowMs: wednesday, store, providers: [td] })).outcome).toBe('updated');
  });

  it('reste sous 800 appels par jour avec 2 minutes', async () => {
    const td = provider('twelvedata', {});
    const { store } = memoryStore(null);
    for (let t = wednesday; t < wednesday + 24 * 60 * MIN; t += MIN) {
      await runFxUpdate({ nowMs: t, store, providers: [td] });
    }
    expect(td.calls).toBe(720);
  });

  it("le week-end, n'interroge qu'une fois par heure", async () => {
    const td = provider('twelvedata', {});
    const { store } = memoryStore(
      known({ fetchedAtMs: saturday - 10 * MIN, lastAttemptMs: saturday - 10 * MIN, asOfMs: saturday - 14 * 60 * MIN }),
    );
    expect((await runFxUpdate({ nowMs: saturday, store, providers: [td] })).outcome).toBe('skipped');
    expect((await runFxUpdate({ nowMs: saturday + 50 * MIN, store, providers: [td] })).outcome).toBe('updated');
  });

  it('si Twelve Data ne répond pas, prend le secours et garde la trace de la panne', async () => {
    const { store, state } = memoryStore(known());
    const td = provider('twelvedata', new Error('Twelve Data a répondu 429'));
    const fallback = provider('frankfurter-peg', { rate: 3.9335, eurUsd: 1.0711, asOfMs: wednesday - 19 * 60 * MIN });
    const result = await runFxUpdate({ nowMs: wednesday, store, providers: [td, fallback] });
    expect(result.outcome).toBe('updated');
    expect(state.rate).toMatchObject({
      rate: 3.9335,
      source: 'frankfurter-peg',
      derivedFromEurUsd: 1.0711,
      asOfMs: wednesday - 19 * 60 * MIN,
      fetchedAtMs: wednesday,
      lastError: null,
      primaryError: 'Twelve Data a répondu 429',
    });
  });

  it('si tout échoue, garde le dernier taux connu et son heure', async () => {
    const previous = known({ rate: 3.9311 });
    const { store, state } = memoryStore(previous);
    const result = await runFxUpdate({
      nowMs: wednesday,
      store,
      providers: [
        provider('twelvedata', new Error('Twelve Data a répondu 500')),
        provider('frankfurter-peg', new Error('Frankfurter : réseau injoignable')),
      ],
    });
    expect(result).toEqual({
      outcome: 'failed',
      error: 'Twelve Data a répondu 500 | Frankfurter : réseau injoignable',
    });
    expect(state.rate).toMatchObject({
      rate: 3.9311,
      asOfMs: previous.asOfMs,
      fetchedAtMs: previous.fetchedAtMs,
      source: 'twelvedata',
      lastAttemptMs: wednesday,
      lastError: 'Twelve Data a répondu 500 | Frankfurter : réseau injoignable',
      consecutiveFailures: 1,
    });
  });

  it('après un échec, réessaie dès la minute suivante', async () => {
    const { store, state } = memoryStore(
      known({ lastAttemptMs: wednesday - 30_000, lastError: 'panne', consecutiveFailures: 3 }),
    );
    const td = provider('twelvedata', {});
    expect((await runFxUpdate({ nowMs: wednesday, store, providers: [td] })).outcome).toBe('updated');
    expect(state.rate).toMatchObject({ lastError: null, consecutiveFailures: 0 });
  });

  it('écarte un taux qui saute de plus de 5 % si la deuxième source ne le confirme pas', async () => {
    const { store, state } = memoryStore(known({ rate: 3.93 }));
    const td = provider('twelvedata', { rate: 4.4 });
    const fallback = provider('frankfurter-peg', { rate: 3.935 });
    await runFxUpdate({ nowMs: wednesday, store, providers: [td, fallback] });
    expect(state.rate).toMatchObject({ rate: 3.935, source: 'frankfurter-peg' });
    expect(state.rate!.primaryError).toMatch(/écart de 12\.0 %/);
  });

  it('accepte un grand écart quand les deux sources concordent', async () => {
    const { store, state } = memoryStore(known({ rate: 3.93 }));
    const result = await runFxUpdate({
      nowMs: wednesday,
      store,
      providers: [provider('twelvedata', { rate: 4.4 }), provider('frankfurter-peg', { rate: 4.39 })],
    });
    expect(result.outcome).toBe('updated');
    expect(state.rate).toMatchObject({ rate: 4.4, source: 'twelvedata' });
  });

  it('garde le dernier taux si un saut reste sans confirmation', async () => {
    const { store, state } = memoryStore(known({ rate: 3.93 }));
    const result = await runFxUpdate({
      nowMs: wednesday,
      store,
      providers: [provider('twelvedata', { rate: 4.4 }), provider('frankfurter-peg', new Error('Frankfurter : réponse 503'))],
    });
    expect(result.outcome).toBe('failed');
    expect(state.rate).toMatchObject({ rate: 3.93, consecutiveFailures: 1 });
  });

  it("ne réinterroge pas la source quotidienne de secours plus d'une fois par demi-heure", async () => {
    const { store, state } = memoryStore(known());
    const td = provider('twelvedata', new Error('Twelve Data a répondu 429'));
    const fallback = { ...provider('frankfurter-peg', { rate: 3.9335, eurUsd: 1.0711, asOfMs: wednesday - 19 * 60 * MIN }), reuseForMs: 30 * MIN };
    const calls = { fallback: 0 };
    const counted: Provider = { ...fallback, fetch: (now) => (calls.fallback++, fallback.fetch(now)) };

    // Twelve Data en panne pendant une heure, un passage par minute.
    for (let t = wednesday; t < wednesday + 60 * MIN; t += MIN) {
      await runFxUpdate({ nowMs: t, store, providers: [td, counted] });
    }
    expect(td.calls).toBe(30); // retenté à chaque intervalle de 2 minutes
    expect(calls.fallback).toBe(2); // à 0 min, puis à 30 min
    expect(state.rate).toMatchObject({
      rate: 3.9335,
      source: 'frankfurter-peg',
      fetchedAtMs: wednesday + 30 * MIN,
      lastAttemptMs: wednesday + 58 * MIN,
      lastError: null,
      primaryError: 'Twelve Data a répondu 429',
    });

    // Twelve Data revient : il reprend la main dès le passage suivant.
    const back = provider('twelvedata', { rate: 3.94 });
    await runFxUpdate({ nowMs: wednesday + 60 * MIN, store, providers: [back, counted] });
    expect(state.rate).toMatchObject({ rate: 3.94, source: 'twelvedata', primaryError: null });
  });

  it("le bouton « Actualiser » relève le taux sans attendre l'intervalle", async () => {
    const td = provider('twelvedata', { rate: 3.95 });
    const { store, state } = memoryStore(known({ fetchedAtMs: wednesday - 10_000, lastAttemptMs: wednesday - 10_000 }));
    expect((await runFxUpdate({ nowMs: wednesday, store, providers: [td] })).outcome).toBe('skipped');
    expect((await runFxUpdate({ nowMs: wednesday, store, providers: [td], force: true })).outcome).toBe('updated');
    expect(td.calls).toBe(1);
    expect(state.rate).toMatchObject({ rate: 3.95, fetchedAtMs: wednesday });
  });

  it('le bouton « Actualiser » réinterroge aussi la source de secours', async () => {
    const td = provider('twelvedata', new Error('clé Twelve Data non renseignée'));
    const daily = provider('frankfurter-peg', { rate: 3.9335, eurUsd: 1.0711 });
    const fallback: Provider = { id: daily.id, fetch: daily.fetch, reuseForMs: 30 * MIN };
    const { store } = memoryStore(known({ source: 'frankfurter-peg', fetchedAtMs: wednesday - 5 * MIN, lastAttemptMs: wednesday - 5 * MIN }));
    await runFxUpdate({ nowMs: wednesday, store, providers: [td, fallback] });
    expect(daily.calls).toBe(0);
    await runFxUpdate({ nowMs: wednesday, store, providers: [td, fallback], force: true });
    expect(daily.calls).toBe(1);
  });
});

describe('standardProviders', () => {
  function recordingGet(body: unknown) {
    const urls: string[] = [];
    const get: HttpGet = async (url) => {
      urls.push(url);
      return { status: 200, body };
    };
    return { get, urls };
  }

  it('sans clé, Twelve Data est sauté sans aucun appel et le secours répond', async () => {
    for (const apiKey of ['', '  ', 'none', 'NONE']) {
      const { get, urls } = recordingGet({ date: '2026-12-16', base: 'EUR', quote: 'USD', rate: 1.0711 });
      const [td, fallback] = standardProviders({ apiKey, get });
      await expect(td.fetch(wednesday)).rejects.toThrow('clé Twelve Data non renseignée');
      expect(urls).toEqual([]);
      expect(await fallback.fetch(wednesday)).toMatchObject({ source: 'frankfurter-peg', eurUsd: 1.0711 });
      expect(urls).toEqual(['https://api.frankfurter.dev/v2/rate/EUR/USD?providers=ecb']);
    }
  });

  it('avec une clé, interroge Twelve Data sur la paire EUR/AED', async () => {
    const { get, urls } = recordingGet({ symbol: 'EUR/AED', rate: 3.9336, timestamp: Math.floor(wednesday / 1000) - 20 });
    const [td] = standardProviders({ apiKey: ' ma-cle ', get });
    expect(td.id).toBe('twelvedata');
    expect(await td.fetch(wednesday)).toMatchObject({ rate: 3.9336, source: 'twelvedata', asOfMs: wednesday - 20_000 });
    expect(urls).toEqual(['https://api.twelvedata.com/exchange_rate?symbol=EUR/AED&apikey=ma-cle']);
  });

  it("le secours n'est réinterrogé qu'une fois par demi-heure", () => {
    const [td, fallback] = standardProviders({ apiKey: 'k' });
    expect(td.reuseForMs).toBeUndefined();
    expect(fallback.reuseForMs).toBe(30 * MIN);
  });
});
