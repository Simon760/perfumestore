import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, appliedRate, normalizeSettings } from './fx';
import {
  aedToEur,
  eurToAed,
  formatDeltaEur,
  formatDeltaPct,
  formatEur,
  formatPct,
  formatRate,
  gap,
  margin,
  ownerFigures,
  priceCart,
  priceLadder,
} from './pricing';

describe('aedToEur', () => {
  it("arrondit toujours à l'euro supérieur", () => {
    expect(aedToEur(350, 3.9336)).toBe(89); // 88,98
    expect(aedToEur(348, 3.9336)).toBe(89); // 88,47 : au plus proche, ce serait 88
    expect(aedToEur(420, 3.9336)).toBe(107); // 106,77
    expect(aedToEur(100, 3)).toBe(34); // 33,33
    expect(aedToEur(393.37, 3.9336)).toBe(101); // 100,0025
  });
  it('laisse tel quel un montant déjà rond', () => {
    expect(aedToEur(393.36, 3.9336)).toBe(100);
    expect(aedToEur(400, 4)).toBe(100);
    expect(aedToEur(0.3, 0.1)).toBe(3); // 0,3 / 0,1 vaut 2,9999999999999996 en nombres flottants
    expect(aedToEur(0, 3.9336)).toBe(0);
  });
  it('rend null sans taux ou sans montant exploitable', () => {
    expect(aedToEur(100, 0)).toBeNull();
    expect(aedToEur(100, NaN)).toBeNull();
    expect(aedToEur(NaN, 3.9)).toBeNull();
    expect(aedToEur(-5, 3.9)).toBeNull();
  });
  it('suit le taux : un euro plus fort baisse le prix en euros', () => {
    expect(aedToEur(400, 4.05)!).toBeLessThan(aedToEur(400, 3.9)!);
  });
});

describe('eurToAed', () => {
  it("donne le montant en AED qui s'affiche au prix voulu", () => {
    expect(eurToAed(220, 3.892838)).toBe(854); // 219,5 × 3,892838 = 854,48
    expect(aedToEur(854, 3.892838)).toBe(220);
  });
  it('retombe sur le prix voulu, quel que soit le taux ou le prix', () => {
    for (const rate of [1.02, 3.2, 3.6725, 3.854928, 3.892838, 3.9336, 4.05, 4.4]) {
      for (let eur = 1; eur <= 2500; eur++) {
        expect(aedToEur(eurToAed(eur, rate)!, rate)).toBe(eur);
      }
    }
  });
  it('tient le prix quand le taux bouge un peu, dans un sens ou dans l\'autre', () => {
    const aed = eurToAed(220, 3.892838)!;
    expect(aedToEur(aed, 3.892838 * 1.001)).toBe(220);
    expect(aedToEur(aed, 3.892838 * 0.999)).toBe(220);
  });
  it('rend null sans prix entier ou sans taux', () => {
    expect(eurToAed(219.5, 3.9)).toBeNull();
    expect(eurToAed(0, 3.9)).toBeNull();
    expect(eurToAed(220, 0)).toBeNull();
    expect(eurToAed(NaN, 3.9)).toBeNull();
  });
});

describe('appliedRate', () => {
  it('ne change rien à 0 %', () => {
    expect(appliedRate(3.9336, 0)).toBe(3.9336);
  });
  it('une marge de sécurité renchérit le prix en euros', () => {
    expect(appliedRate(3.9336, 2)).toBe(3.854928);
    expect(aedToEur(1000, 3.9336)).toBe(255); // 254,22
    expect(aedToEur(1000, appliedRate(3.9336, 2))).toBe(260); // 259,41
  });
});

describe('normalizeSettings', () => {
  it('donne les valeurs par défaut sur un document vide', () => {
    expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS).toEqual({ marginPct: 0, fxIntervalMinutes: 2, whatsappNumber: '' });
  });
  it('borne les valeurs hors limites', () => {
    const s = normalizeSettings({ marginPct: 80, fxIntervalMinutes: 3, whatsappNumber: 5 });
    expect(s).toEqual({ marginPct: 20, fxIntervalMinutes: 2, whatsappNumber: '' });
    expect(normalizeSettings({ marginPct: -1 }).marginPct).toBe(0);
  });
  it('garde les valeurs valides', () => {
    const s = { marginPct: 1.5, fxIntervalMinutes: 1, whatsappNumber: '+971500000000' };
    expect(normalizeSettings(s)).toEqual(s);
  });
});

describe('mise en forme', () => {
  const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');
  it('écrit les euros à la française, sans décimales pour un montant rond', () => {
    expect(plain(formatEur(8900))).toBe('89 €');
    expect(plain(formatEur(123400))).toBe('1 234 €');
    expect(plain(formatEur(123450))).toBe('1 234,50 €');
    expect(plain(formatEur(-1200))).toBe('−12 €');
    expect(formatEur(null)).toBe('—');
  });
  it('écrit le taux et les pourcentages', () => {
    expect(formatRate(3.93361)).toBe('3,9336');
    expect(plain(formatPct(0.2347))).toBe('23,5 %');
  });
});

describe('margin', () => {
  it('calcule le montant et la part du prix de vente', () => {
    expect(margin(350, 250)).toEqual({ amount: 100, ratio: 100 / 350 });
    expect(margin(0, 10).ratio).toBeNull();
  });
});

describe('priceCart', () => {
  const items = [
    { id: 'a', name: 'Oud Royal 100 ml', qty: 2, unitCents: 8900, resaleCents: 11900 },
    { id: 'b', name: 'Fleur de Minuit 50 ml', qty: 1, unitCents: 5400, resaleCents: 7500 },
  ];
  it('le total est la somme des prix unitaires affichés', () => {
    const cart = priceCart(items);
    expect(cart.lines.map((l) => l.totalCents)).toEqual([17800, 5400]);
    expect(cart.totalCents).toBe(23200);
  });
  it('donne la marge du revendeur sur la revente conseillée', () => {
    const cart = priceCart(items);
    expect(cart.resaleTotalCents).toBe(31300);
    expect(cart.marginTotalCents).toBe(8100);
    expect(cart.lines[0].marginCents).toBe((11900 - 8900) * 2);
    expect(cart.marginRatio).toBeCloseTo(8100 / 31300, 10);
  });
  it('sans prix de revente (particulier), pas de marge', () => {
    const cart = priceCart([{ id: 'a', name: 'x', qty: 1, unitCents: 10700 }]);
    expect(cart.totalCents).toBe(10700);
    expect(cart.marginTotalCents).toBeNull();
    expect(cart.resaleTotalCents).toBeNull();
  });
  it('ignore une ligne sans prix publié', () => {
    const cart = priceCart([...items, { id: 'c', name: 'Sans prix', qty: 3, unitCents: null }]);
    expect(cart.lines.map((l) => l.id)).toEqual(['a', 'b']);
    expect(cart.totalCents).toBe(23200);
  });
});

describe('ownerFigures', () => {
  it('donne tout en euros entiers, la marge étant la différence des montants affichés', () => {
    expect(ownerFigures(350, 250, 3.9336)).toEqual({
      priceEurCents: 8900, // 88,98 → 89
      costEurCents: 6400, // 63,56 → 64
      marginEurCents: 2500,
      marginRatio: 2500 / 8900,
    });
  });
  it('suit le taux', () => {
    const f = ownerFigures(350, 250, 4.05);
    expect([f.priceEurCents, f.costEurCents, f.marginEurCents]).toEqual([8700, 6200, 2500]);
  });
  it('reste vide sans taux ou si un prix manque', () => {
    expect(ownerFigures(350, 250, null)).toEqual({
      priceEurCents: null,
      costEurCents: null,
      marginEurCents: null,
      marginRatio: null,
    });
    const f = ownerFigures(350, null, 3.9336);
    expect(f.priceEurCents).toBe(8900);
    expect(f.marginEurCents).toBeNull();
  });
});

describe('gap', () => {
  it("mesure l'écart avec un prix de repère", () => {
    expect(gap(31500, 36500)).toEqual({ amount: -5000, ratio: -5000 / 36500 });
    expect(gap(25200, 31500).ratio).toBeCloseTo(-0.2, 10);
    expect(gap(100, 0)).toEqual({ amount: 100, ratio: null });
  });
  it("s'écrit toujours avec son signe", () => {
    expect(formatDeltaPct(-5000 / 36500)).toBe('−14\u00a0%');
    expect(formatDeltaPct(-0.2)).toBe('−20\u00a0%');
    expect(formatDeltaPct(0.034)).toBe('+3\u00a0%');
    expect(formatDeltaPct(0.001)).toBe('0\u00a0%');
    expect(formatDeltaPct(null)).toBe('—');
    expect(formatDeltaEur(-5000)).toBe('−50\u00a0€');
    expect(formatDeltaEur(500)).toBe('+5\u00a0€');
    expect(formatDeltaEur(0)).toBe('0\u00a0€');
    expect(formatDeltaEur(null)).toBe('—');
  });
});

describe('priceLadder', () => {
  const prices = { supplierAed: 250, wholesalerAed: 300, resellerAed: 350, individualAed: 420, officialEur: 129 };
  it('donne tous les prix affichés et qui gagne quoi entre deux', () => {
    const l = priceLadder(prices, 3.9336);
    // 250 → 64 € ; 300 → 77 € ; 350 → 89 € ; 420 → 107 €
    expect([l.costCents, l.wholesalerCents, l.resellerCents, l.resaleCents, l.officialCents]).toEqual([
      6400, 7700, 8900, 10700, 12900,
    ]);
    expect(l.hasWholesalerPrice).toBe(true);
    // L'admin : sur un grossiste, sur un revendeur, en vente directe.
    expect(l.ownerOnWholesaler).toEqual({ amount: 1300, ratio: 1300 / 7700 });
    expect(l.ownerOnReseller).toEqual({ amount: 2500, ratio: 2500 / 8900 });
    expect(l.ownerDirect).toEqual({ amount: 4300, ratio: 4300 / 10700 });
    // Ses clients : le grossiste revend au prix revendeur, le revendeur au prix conseillé.
    expect(l.wholesalerMargin).toEqual({ amount: 1200, ratio: 1200 / 8900 });
    expect(l.resellerMargin).toEqual({ amount: 1800, ratio: 1800 / 10700 });
    // Par rapport au prix officiel.
    expect(l.resaleGap).toEqual({ amount: -2200, ratio: -2200 / 12900 });
    expect(l.resellerGap).toEqual({ amount: -4000, ratio: -4000 / 12900 });
  });
  it('sans prix grossiste, le grossiste paie le prix revendeur et ne gagne rien à lui revendre', () => {
    const l = priceLadder({ ...prices, wholesalerAed: null }, 3.9336);
    expect(l.hasWholesalerPrice).toBe(false);
    expect(l.wholesalerCents).toBe(8900);
    expect(l.ownerOnWholesaler).toEqual(l.ownerOnReseller);
    expect(l.wholesalerMargin).toBeNull();
  });
  it('sans prix officiel, pas d\'écart ; sans taux, rien', () => {
    const l = priceLadder({ ...prices, officialEur: null }, 3.9336);
    expect([l.officialCents, l.resaleGap, l.resellerGap]).toEqual([null, null, null]);
    expect(l.ownerDirect).not.toBeNull();
    const none = priceLadder(prices, null);
    expect([none.costCents, none.resaleCents, none.ownerDirect, none.resellerMargin, none.resaleGap]).toEqual([
      null,
      null,
      null,
      null,
      null,
    ]);
    expect(none.officialCents).toBe(12900);
  });
  it('suit le taux', () => {
    const l = priceLadder(prices, 4.05);
    // 420 / 4,05 = 103,70 → 104 € ; 350 / 4,05 = 86,42 → 87 €
    expect([l.resaleCents, l.resellerCents, l.resellerMargin?.amount]).toEqual([10400, 8700, 1700]);
  });
});
