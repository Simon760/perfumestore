import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, appliedRate, normalizeSettings } from './fx';
import { aedToEurCents, formatAed, formatEur, formatPct, formatRate, margin, ownerFigures, priceCart } from './pricing';

describe('aedToEurCents', () => {
  it('convertit au centime', () => {
    expect(aedToEurCents(393.36, 3.9336)).toBe(10000);
    expect(aedToEurCents(350, 3.9336)).toBe(8898); // 88,977…
    expect(aedToEurCents(100, 3)).toBe(3333);
  });
  it("arrondit à l'euro le plus proche", () => {
    expect(aedToEurCents(350, 3.9336, 'euro')).toBe(8900);
    expect(aedToEurCents(348, 3.9336, 'euro')).toBe(8800); // 88,47
    expect(aedToEurCents(100, 8, 'euro')).toBe(1300); // 12,5 arrondi vers le haut
  });
  it('rend null sans taux exploitable', () => {
    expect(aedToEurCents(100, 0)).toBeNull();
    expect(aedToEurCents(100, NaN)).toBeNull();
    expect(aedToEurCents(NaN, 3.9)).toBeNull();
  });
  it('suit le taux : un euro plus fort baisse le prix en euros', () => {
    expect(aedToEurCents(400, 4)!).toBeLessThan(aedToEurCents(400, 3.9)!);
  });
});

describe('appliedRate', () => {
  it('ne change rien à 0 %', () => {
    expect(appliedRate(3.9336, 0)).toBe(3.9336);
  });
  it('une marge de sécurité renchérit le prix en euros', () => {
    const market = aedToEurCents(1000, 3.9336)!;
    const withMargin = aedToEurCents(1000, appliedRate(3.9336, 2))!;
    expect(withMargin).toBeGreaterThan(market);
    expect(withMargin).toBe(25941); // 1000 / (3,9336 × 0,98)
  });
});

describe('normalizeSettings', () => {
  it('donne les valeurs par défaut sur un document vide', () => {
    expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS).toMatchObject({ marginPct: 0, rounding: 'cent', fxIntervalMinutes: 2 });
  });
  it('borne les valeurs hors limites', () => {
    const s = normalizeSettings({ marginPct: 80, rounding: 'x', fxIntervalMinutes: 3, whatsappNumber: 5 });
    expect(s).toEqual({ marginPct: 20, rounding: 'cent', fxIntervalMinutes: 2, whatsappNumber: '' });
    expect(normalizeSettings({ marginPct: -1 }).marginPct).toBe(0);
  });
  it('garde les valeurs valides', () => {
    const s = { marginPct: 1.5, rounding: 'euro', fxIntervalMinutes: 1, whatsappNumber: '+971500000000' };
    expect(normalizeSettings(s)).toEqual(s);
  });
});

describe('mise en forme', () => {
  const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');
  it('écrit les euros à la française', () => {
    expect(plain(formatEur(123450))).toBe('1 234,50 €');
    expect(plain(formatEur(8900))).toBe('89,00 €');
    expect(plain(formatEur(8900, true))).toBe('89 €');
    expect(plain(formatEur(8990, true))).toBe('89,90 €');
    expect(plain(formatEur(-1250))).toBe('−12,50 €');
    expect(formatEur(null)).toBe('—');
  });
  it('écrit les AED, le taux et les pourcentages', () => {
    expect(plain(formatAed(1250))).toBe('1 250,00 AED');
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
    { id: 'a', name: 'Oud Royal 100 ml', qty: 2, unitAed: 350, resaleEur: 119 },
    { id: 'b', name: 'Fleur de Minuit 50 ml', qty: 1, unitAed: 210, resaleEur: 75 },
  ];
  it('le total est la somme des prix unitaires affichés', () => {
    const cart = priceCart(items, 3.9336, 'cent');
    expect(cart.lines.map((l) => l.unitCents)).toEqual([8898, 5339]);
    expect(cart.lines.map((l) => l.totalCents)).toEqual([17796, 5339]);
    expect(cart.totalCents).toBe(23135);
  });
  it('donne la marge du revendeur sur la revente conseillée', () => {
    const cart = priceCart(items, 3.9336, 'cent');
    expect(cart.resaleTotalCents).toBe(31300);
    expect(cart.marginTotalCents).toBe(31300 - 23135);
    expect(cart.lines[0].marginCents).toBe((11900 - 8898) * 2);
    expect(cart.marginRatio).toBeCloseTo((31300 - 23135) / 31300, 10);
  });
  it('se recalcule quand le taux change', () => {
    const before = priceCart(items, 3.9336, 'cent');
    const after = priceCart(items, 4.05, 'cent');
    expect(after.totalCents).toBeLessThan(before.totalCents);
    expect(after.marginTotalCents!).toBeGreaterThan(before.marginTotalCents!);
  });
  it("sans prix de revente (particulier), pas de marge", () => {
    const cart = priceCart([{ id: 'a', name: 'x', qty: 1, unitAed: 420 }], 3.9336, 'euro');
    expect(cart.totalCents).toBe(10700);
    expect(cart.marginTotalCents).toBeNull();
    expect(cart.resaleTotalCents).toBeNull();
  });
});

describe('ownerFigures', () => {
  it('donne la marge en AED et en EUR, cohérente avec les prix affichés', () => {
    const f = ownerFigures(350, 250, 3.9336, 'cent');
    expect(f).toEqual({
      priceEurCents: 8898,
      costEurCents: 6356, // 250 / 3,9336 = 63,555…
      marginAed: 100,
      marginEurCents: 8898 - 6356,
      marginRatio: 100 / 350,
    });
  });
  it("suit l'arrondi à l'euro du site pour le prix de vente", () => {
    const f = ownerFigures(350, 250, 3.9336, 'euro');
    expect(f.priceEurCents).toBe(8900);
    expect(f.marginEurCents).toBe(8900 - 6356);
  });
  it('garde la marge en AED même sans taux', () => {
    const f = ownerFigures(350, 250, null, 'cent');
    expect(f.marginAed).toBe(100);
    expect(f.priceEurCents).toBeNull();
    expect(f.marginEurCents).toBeNull();
  });
  it('reste vide si un prix manque', () => {
    expect(ownerFigures(350, null, 3.9336, 'cent').marginAed).toBeNull();
  });
});
