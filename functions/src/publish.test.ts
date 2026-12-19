import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type FxRate } from '../../shared/fx';
import type { Audience, PriceBook, Storefront } from '../../shared/storefront';
import { publishStorefronts, type PublishStore } from './publish';

const asOfMs = new Date('2026-12-16T13:32:00Z').getTime();
const fx: FxRate = {
  pair: 'EUR/AED',
  rate: 3.9336,
  asOfMs,
  fetchedAtMs: asOfMs,
  source: 'twelvedata',
  derivedFromEurUsd: null,
  lastAttemptMs: asOfMs,
  lastError: null,
  primaryError: null,
  consecutiveFailures: 0,
};
const book: PriceBook = {
  oud: { active: true, supplierAed: 250, resellerAed: 350, individualAed: 420, resaleEur: 119 },
};

function memoryStore(state: { fx: FxRate | null; settings?: typeof DEFAULT_SETTINGS; book?: PriceBook }) {
  const published: Record<Audience, Storefront | null> = { public: null, reseller: null };
  const saves: Audience[] = [];
  const store: PublishStore = {
    async load() {
      return {
        fx: state.fx,
        settings: state.settings ?? DEFAULT_SETTINGS,
        book: state.book ?? book,
        published: { ...published },
      };
    },
    async save(audience, storefront) {
      published[audience] = storefront;
      saves.push(audience);
    },
  };
  return { store, state, published, saves };
}

describe('publishStorefronts', () => {
  it('publie les deux listes de prix en euros', async () => {
    const m = memoryStore({ fx });
    expect(await publishStorefronts(m.store)).toEqual(['public', 'reseller']);
    expect(m.published.public?.prices).toEqual({ oud: { priceEur: 107, resaleEur: null } });
    expect(m.published.reseller?.prices).toEqual({ oud: { priceEur: 89, resaleEur: 119 } });
  });
  it("n'écrit rien quand rien n'a changé", async () => {
    const m = memoryStore({ fx });
    await publishStorefronts(m.store);
    expect(await publishStorefronts(m.store)).toEqual([]);
    expect(m.saves).toHaveLength(2);
  });
  it('republie quand le taux change', async () => {
    const m = memoryStore({ fx });
    await publishStorefronts(m.store);
    m.state.fx = { ...fx, rate: 4.05, asOfMs: asOfMs + 120_000 };
    expect(await publishStorefronts(m.store)).toEqual(['public', 'reseller']);
    expect(m.published.public?.prices.oud.priceEur).toBe(104);
    expect(m.published.public?.asOfMs).toBe(asOfMs + 120_000);
  });
  it("republie quand l'admin change un prix ou la marge de sécurité", async () => {
    const m = memoryStore({ fx });
    await publishStorefronts(m.store);
    m.state.book = { oud: { ...book.oud, individualAed: 440 } };
    expect(await publishStorefronts(m.store)).toEqual(['public']);
    expect(m.published.public?.prices.oud.priceEur).toBe(112);
    m.state.settings = { ...DEFAULT_SETTINGS, marginPct: 2 };
    expect(await publishStorefronts(m.store)).toEqual(['public', 'reseller']);
    expect(m.published.reseller?.rate).toBe(3.854928);
  });
  it('ne publie rien tant qu\'aucun taux n\'est connu', async () => {
    const m = memoryStore({ fx: null });
    expect(await publishStorefronts(m.store)).toEqual([]);
    expect(m.published).toEqual({ public: null, reseller: null });
  });
  it('garde les prix publiés quand le taux ne peut plus être mis à jour', async () => {
    const m = memoryStore({ fx });
    await publishStorefronts(m.store);
    m.state.fx = { ...fx, lastError: 'tout est en panne', consecutiveFailures: 3, lastAttemptMs: asOfMs + 600_000 };
    expect(await publishStorefronts(m.store)).toEqual([]);
    expect(m.published.public?.asOfMs).toBe(asOfMs);
  });
});
