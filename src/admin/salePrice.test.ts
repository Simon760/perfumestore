import { describe, expect, it } from 'vitest';
import { aedToEur } from '@shared/pricing';
import { salePriceAed, salePriceText } from './salePrice';

const RATE = 3.969;

describe('salePriceText', () => {
  it('montre le prix enregistré en euros, à l’euro supérieur', () => {
    // 350 ÷ 3,969 = 88,18 → 89
    expect(salePriceText(350, RATE)).toBe('89');
  });

  it('reste vide sans prix ou sans taux', () => {
    expect(salePriceText(null, RATE)).toBe('');
    expect(salePriceText(350, null)).toBe('');
  });
});

describe('salePriceAed', () => {
  it('ne touche pas au montant enregistré tant que le champ n’est pas modifié', () => {
    expect(salePriceAed(undefined, 350, RATE)).toEqual({ ok: true, aed: 350 });
    expect(salePriceAed(undefined, 350, null)).toEqual({ ok: true, aed: 350 });
    expect(salePriceAed(undefined, null, RATE)).toEqual({ ok: true, aed: null });
  });

  it('convertit un prix en euros pour qu’il s’affiche exactement à ce prix', () => {
    const result = salePriceAed('95', 350, RATE);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // (95 − 0,5) × 3,969 = 375,07 → 375
    expect(result.aed).toBe(375);
    expect(aedToEur(result.aed!, RATE)).toBe(95);
  });

  it('s’affiche au prix saisi pour tous les prix courants', () => {
    for (let eur = 1; eur <= 2000; eur += 1) {
      const result = salePriceAed(String(eur), null, RATE);
      expect(result.ok && result.aed !== null && aedToEur(result.aed, RATE)).toBe(eur);
    }
  });

  it('garde le montant enregistré quand on retape le prix déjà affiché', () => {
    // 350 AED s'affiche 89 € ; une conversion de 89 € donnerait 351 AED.
    expect(salePriceAed('89', 350, RATE)).toEqual({ ok: true, aed: 350 });
    expect(salePriceAed(' 89 € ', 350, RATE)).toEqual({ ok: true, aed: 350 });
  });

  it('retire le prix quand le champ est vidé', () => {
    expect(salePriceAed('', 300, RATE)).toEqual({ ok: true, aed: null });
    expect(salePriceAed('  ', 300, RATE)).toEqual({ ok: true, aed: null });
  });

  it('refuse les centimes, zéro et ce qui n’est pas un nombre', () => {
    for (const text of ['89,5', '89.50', '0', '-5', 'abc', '12 34 x']) {
      expect(salePriceAed(text, 350, RATE)).toEqual({ ok: false, reason: 'invalid' });
    }
  });

  it('accepte les espaces et un montant écrit avec des zéros après la virgule', () => {
    expect(salePriceAed('1 250', null, RATE)).toMatchObject({ ok: true });
    expect(salePriceAed('95,00', 350, RATE)).toEqual({ ok: true, aed: 375 });
  });

  it('signale l’absence de taux pour un prix modifié', () => {
    expect(salePriceAed('95', 350, null)).toEqual({ ok: false, reason: 'no-rate' });
  });
});
