import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type FxRate } from './fx';
import {
  buildStorefront,
  priceBookFromDoc,
  sameStorefront,
  storefrontFromDoc,
  storefrontToDoc,
  type PriceBook,
} from './storefront';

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
const settings = { ...DEFAULT_SETTINGS, whatsappNumber: '+971500000000' };
const book: PriceBook = {
  oud: { active: true, supplierAed: 250, wholesalerAed: 300, resellerAed: 350, individualAed: 420, resaleEur: 119 },
  fleur: { active: true, supplierAed: 150, wholesalerAed: null, resellerAed: 210, individualAed: 260, resaleEur: 75 },
  brouillon: { active: false, supplierAed: 100, wholesalerAed: 120, resellerAed: 140, individualAed: 170, resaleEur: 50 },
  incomplet: { active: true, supplierAed: 100, wholesalerAed: null, resellerAed: null, individualAed: 170, resaleEur: null },
};

describe('buildStorefront', () => {
  it("donne aux clients retail leur prix en euros, à l'euro supérieur", () => {
    const s = buildStorefront('public', book, fx, settings);
    expect(s.prices).toEqual({
      oud: { priceEur: 107, resaleEur: null, resellerEur: null },
      fleur: { priceEur: 67, resaleEur: null, resellerEur: null },
      incomplet: { priceEur: 44, resaleEur: null, resellerEur: null },
    });
    expect(s).toMatchObject({ rate: 3.9336, asOfMs, sourceLabel: 'Twelve Data', whatsappNumber: '+971500000000' });
  });
  it('donne aux revendeurs leur prix et la revente conseillée', () => {
    const s = buildStorefront('reseller', book, fx, settings);
    expect(s.prices).toEqual({
      oud: { priceEur: 89, resaleEur: 119, resellerEur: null },
      fleur: { priceEur: 54, resaleEur: 75, resellerEur: null },
    });
  });
  it('donne aux grossistes leur prix, le prix revendeur et la revente conseillée', () => {
    const s = buildStorefront('wholesaler', book, fx, settings);
    // 300 AED → 76,27 → 77 € ; il revend à un revendeur 89 €.
    expect(s.prices.oud).toEqual({ priceEur: 77, resaleEur: 119, resellerEur: 89 });
  });
  it('sans prix grossiste, un grossiste paie le prix revendeur', () => {
    const s = buildStorefront('wholesaler', book, fx, settings);
    expect(s.prices.fleur).toEqual({ priceEur: 54, resaleEur: 75, resellerEur: null });
    expect(s.prices).not.toHaveProperty('incomplet');
    expect(s.prices).not.toHaveProperty('brouillon');
  });
  it('laisse de côté les produits masqués et ceux sans prix pour ce public', () => {
    expect(buildStorefront('public', book, fx, settings).prices).not.toHaveProperty('brouillon');
    expect(buildStorefront('reseller', book, fx, settings).prices).not.toHaveProperty('incomplet');
  });
  it('applique la marge de sécurité et publie le taux réellement utilisé', () => {
    const s = buildStorefront('public', book, fx, { ...settings, marginPct: 2 });
    expect(s.rate).toBe(3.854928);
    expect(s.prices.oud.priceEur).toBe(109); // 420 / 3,854928 = 108,95
  });
  it('suit le taux', () => {
    const s = buildStorefront('reseller', book, { ...fx, rate: 4.05 }, settings);
    expect(s.prices.oud.priceEur).toBe(87); // 86,42
  });

  it('ne laisse sortir aucun montant en AED, ni le prix fournisseur, ni le prix d\'un autre public', () => {
    // Des montants reconnaissables entre tous, pour les chercher dans ce qui est publié.
    const marked: PriceBook = {
      p: { active: true, supplierAed: 7001, wholesalerAed: 7502, resellerAed: 8002, individualAed: 9003, resaleEur: 4004 },
    };
    const doc = (audience: 'public' | 'reseller' | 'wholesaler') =>
      JSON.stringify(storefrontToDoc(buildStorefront(audience, marked, fx, settings), (ms) => ms));
    const forPublic = doc('public');
    const forResellers = doc('reseller');
    const forWholesalers = doc('wholesaler');
    for (const published of [forPublic, forResellers, forWholesalers]) {
      expect(published).not.toMatch(/7001|7502|8002|9003|aed/i);
    }
    // 9003 AED → 2289 € en retail ; 8002 AED → 2035 € pour le revendeur ; 7502 AED → 1908 € pour le grossiste.
    expect(forPublic).toContain('2289');
    expect(forPublic).not.toMatch(/2035|1908|4004/);
    expect(forResellers).toContain('2035');
    expect(forResellers).not.toMatch(/2289|1908/);
    expect(forWholesalers).toContain('1908');
    expect(forWholesalers).toContain('2035');
    expect(forWholesalers).not.toContain('2289');
  });
});

describe('documents Firestore', () => {
  const ts = (ms: number) => ({ toMillis: () => ms });
  it('se relisent à l\'identique', () => {
    for (const audience of ['public', 'reseller', 'wholesaler'] as const) {
      const built = buildStorefront(audience, book, fx, settings);
      const read = storefrontFromDoc(storefrontToDoc(built, ts));
      expect(read).toEqual(built);
      expect(sameStorefront(read, built)).toBe(true);
    }
  });
  it("n'écrit le prix revendeur que dans la liste des grossistes", () => {
    const written = (audience: 'public' | 'reseller' | 'wholesaler') =>
      (storefrontToDoc(buildStorefront(audience, book, fx, settings), ts).prices as Record<string, object>).oud;
    expect(written('public')).toEqual({ priceEur: 107 });
    expect(written('reseller')).toEqual({ priceEur: 89, resaleEur: 119 });
    expect(written('wholesaler')).toEqual({ priceEur: 77, resaleEur: 119, resellerEur: 89 });
  });
  it('un document absent ou sans taux est inutilisable', () => {
    expect(storefrontFromDoc(undefined)).toBeNull();
    expect(storefrontFromDoc({ prices: {} })).toBeNull();
  });
  it('sameStorefront voit un prix, un taux ou une heure qui change', () => {
    const a = buildStorefront('public', book, fx, settings);
    expect(sameStorefront(a, buildStorefront('public', book, { ...fx }, settings))).toBe(true);
    expect(sameStorefront(a, buildStorefront('public', book, { ...fx, rate: 3.2 }, settings))).toBe(false);
    expect(sameStorefront(a, buildStorefront('public', book, { ...fx, asOfMs: asOfMs + 60_000 }, settings))).toBe(false);
    expect(sameStorefront(a, buildStorefront('public', { ...book, oud: { ...book.oud, individualAed: 430 } }, fx, settings))).toBe(false);
    const w = buildStorefront('wholesaler', book, fx, settings);
    expect(sameStorefront(w, buildStorefront('wholesaler', { ...book, oud: { ...book.oud, resellerAed: 360 } }, fx, settings))).toBe(false);
    expect(sameStorefront(a, null)).toBe(false);
    expect(sameStorefront(null, null)).toBe(true);
  });
  it('lit les prix saisis par l\'admin', () => {
    const read = priceBookFromDoc({
      byProduct: {
        oud: { active: true, supplierAed: 250, wholesalerAed: 300, resellerAed: 350, individualAed: 420, resaleEur: 119 },
        // Un produit enregistré avant l'arrivée du prix grossiste n'en a pas.
        ancien: { active: true, supplierAed: 250, resellerAed: 350, individualAed: 420, resaleEur: 119 },
        vide: {},
      },
    });
    expect(read.oud).toEqual(book.oud);
    expect(read.ancien.wholesalerAed).toBeNull();
    expect(read.vide).toEqual({
      active: true,
      supplierAed: null,
      wholesalerAed: null,
      resellerAed: null,
      individualAed: null,
      resaleEur: null,
    });
    expect(priceBookFromDoc(undefined)).toEqual({});
  });
});
