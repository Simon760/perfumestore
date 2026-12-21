import { describe, expect, it } from 'vitest';
import {
  SHIPPING_COUNTRIES,
  SHIPPING_ZONES,
  buildShippingRates,
  estimateWeightGrams,
  parcelWeightKg,
  parseShippingGrid,
  quoteShipping,
  shippingRatesFromDoc,
  shippingRatesToDoc,
  zoneIndexOf,
} from './shipping';

// Une grille inventée pour les essais, au format collé dans l'admin.
const GRID = `
# transporteur d'essai
marge ; 10
Poids ; France ; Zone 1 ; Zone 2 ; Zone 3
1 ; 20 ; 23 ; 26 ; 28
2 ; 30 ; 33 ; 36 ; 38
10 ; 80 ; 83 ; 86 ; 88
11-50 ; 6 ; 6,5 ; 6,5 ; 6,5
51-100 ; 5,5 ; 6 ; 6 ; 6
carton ; 10
info ; Livraison à domicile sous 7 jours ; douane comprise
`;

const read = (text = GRID) => {
  const result = parseShippingGrid(text);
  if (!result.cost) throw new Error(`grille refusée : ${JSON.stringify(result.issues)}`);
  return result.cost;
};

describe('zones', () => {
  it('rangent chaque pays livré dans une zone, la France en tête de liste', () => {
    expect(SHIPPING_ZONES.map((zone) => zone.label)).toEqual(['France', 'Zone 1', 'Zone 2', 'Zone 3']);
    expect(SHIPPING_COUNTRIES[0]).toBe('France');
    expect(SHIPPING_COUNTRIES).toHaveLength(18);
    expect(new Set(SHIPPING_COUNTRIES).size).toBe(18);
    expect(zoneIndexOf('France')).toBe(0);
    expect(zoneIndexOf('Belgique')).toBe(1);
    expect(zoneIndexOf('Suisse')).toBe(2);
    expect(zoneIndexOf('Portugal')).toBe(3);
    expect(zoneIndexOf('Japon')).toBe(-1);
  });
});

describe('parseShippingGrid', () => {
  it('lit les prix au colis, les prix au kilo, le supplément, la marge et la phrase du panier', () => {
    expect(read()).toEqual({
      marginPct: 10,
      flat: [
        { kg: 1, byZone: [2000, 2300, 2600, 2800] },
        { kg: 2, byZone: [3000, 3300, 3600, 3800] },
        { kg: 10, byZone: [8000, 8300, 8600, 8800] },
      ],
      perKg: [
        { fromKg: 11, toKg: 50, centsByZone: [600, 650, 650, 650] },
        { fromKg: 51, toKg: 100, centsByZone: [550, 600, 600, 600] },
      ],
      cartonCents: 1000,
      note: 'Livraison à domicile sous 7 jours ; douane comprise',
    });
  });
  it('accepte les tabulations, les unités et les lignes dans le désordre', () => {
    const cost = read('2 kg\t30 €\t33\t36\t38\n1\t20\t23\t26\t28\nmarge\t12,5 %');
    expect(cost.marginPct).toBe(12.5);
    expect(cost.flat.map((row) => row.kg)).toEqual([1, 2]);
  });
  it('sans ligne de marge, les prix sont ceux du transporteur', () => {
    expect(read('1 ; 20 ; 23 ; 26 ; 28').marginPct).toBe(0);
  });
  it('signale chaque ligne à corriger avec son numéro, et ne rend alors aucune grille', () => {
    const result = parseShippingGrid(
      ['1 ; 20 ; 23 ; 26', '2 ; 30 ; trente ; 36 ; 38', 'lourd ; 1 ; 2 ; 3 ; 4', '1 ; 20 ; 23 ; 26 ; 28', '1 ; 21 ; 24 ; 27 ; 29', 'marge ; beaucoup', '50-11 ; 6 ; 6 ; 6 ; 6', 'marge ; 150'].join('\n'),
    );
    expect(result.cost).toBeNull();
    expect(result.issues).toEqual([
      { line: 1, message: '3 prix au lieu de 4 (France, Zone 1, Zone 2, Zone 3)' },
      { line: 2, message: "« trente » n'est pas un montant" },
      { line: 3, message: "« lourd » n'est pas un poids : écrivez 3, ou 11-50 pour un prix au kilo" },
      { line: 5, message: 'le poids 1 kg figure déjà plus haut' },
      { line: 6, message: '« marge ; beaucoup » : il faut un seul nombre après le point-virgule' },
      { line: 7, message: '« 50-11 » : le premier poids doit être le plus petit' },
      { line: 8, message: 'la marge ne peut pas dépasser 100 %' },
    ]);
  });
  it("un texte vide, ou sans aucun prix, n'est pas une grille", () => {
    expect(parseShippingGrid('')).toEqual({ cost: null, issues: [] });
    expect(parseShippingGrid('marge ; 10\n# rien')).toEqual({ cost: null, issues: [] });
  });
});

describe('buildShippingRates', () => {
  it("ajoute la marge partout ; un prix au colis monte à l'euro supérieur", () => {
    expect(buildShippingRates(read())).toEqual({
      // 20 → 22 ; 23 → 25,30 → 26 ; 26 → 28,60 → 29 ; 28 → 30,80 → 31
      flat: [
        { kg: 1, byZone: [22, 26, 29, 31] },
        { kg: 2, byZone: [33, 37, 40, 42] },
        { kg: 10, byZone: [88, 92, 95, 97] },
      ],
      perKg: [
        { fromKg: 11, toKg: 50, centsByZone: [660, 715, 715, 715] },
        { fromKg: 51, toKg: 100, centsByZone: [605, 660, 660, 660] },
      ],
      cartonCents: 1100,
      note: 'Livraison à domicile sous 7 jours ; douane comprise',
    });
  });
  it('un prix rond reste rond : 30 € + 10 % font 33 €, pas 34', () => {
    for (let eur = 1; eur <= 200; eur++) {
      const [price] = buildShippingRates(read(`marge ; 10\n1 ; ${eur} ; 1 ; 1 ; 1`)).flat[0].byZone;
      expect(price).toBe(Math.ceil((eur * 11) / 10));
    }
  });
  it('sans marge, rien ne change', () => {
    const cost = read('1 ; 20 ; 23 ; 26 ; 28\n11-50 ; 6 ; 6,5 ; 6,5 ; 6,5\ncarton ; 10');
    const rates = buildShippingRates(cost);
    expect(rates.flat[0].byZone).toEqual([20, 23, 26, 28]);
    expect(rates.perKg[0].centsByZone).toEqual([600, 650, 650, 650]);
    expect(rates.cartonCents).toBe(1000);
  });
});

describe('poids du colis', () => {
  it('estime un flacon emballé à partir de sa contenance', () => {
    expect(estimateWeightGrams(50)).toBe(350);
    expect(estimateWeightGrams(100)).toBe(500);
    expect(estimateWeightGrams(200)).toBe(800);
    // Contenance inconnue : compté comme un 100 ml.
    expect(estimateWeightGrams(null)).toBe(500);
  });
  it("compte le carton et arrondit au kilo supérieur", () => {
    expect(parcelWeightKg([])).toBe(0);
    expect(parcelWeightKg([{ sizeMl: 100, qty: 0 }])).toBe(0);
    expect(parcelWeightKg([{ sizeMl: 100, qty: 1 }])).toBe(1); // 650 g
    expect(parcelWeightKg([{ sizeMl: 100, qty: 2 }])).toBe(2); // 1 150 g
    expect(parcelWeightKg([{ sizeMl: 100, qty: 3 }])).toBe(2); // 1 650 g
    expect(parcelWeightKg([{ sizeMl: 100, qty: 2 }, { sizeMl: 50, qty: 3 }])).toBe(3); // 2 200 g
    expect(parcelWeightKg([{ sizeMl: 100, qty: 24 }])).toBe(13); // 12 150 g
  });
});

describe('quoteShipping', () => {
  const rates = buildShippingRates(read());
  it('prend le prix au colis du premier poids suffisant', () => {
    expect(quoteShipping(rates, 0, 1)).toBe(2200);
    expect(quoteShipping(rates, 3, 2)).toBe(4200);
    // Pas de ligne pour 3 kg dans cette grille : celle de 10 kg s'applique.
    expect(quoteShipping(rates, 0, 3)).toBe(8800);
    expect(quoteShipping(rates, 1, 10)).toBe(9200);
  });
  it("au-delà, compte au kilo, ajoute le supplément et arrondit à l'euro supérieur", () => {
    expect(quoteShipping(rates, 0, 11)).toBe(8400); // 11 × 6,60 + 11 = 83,60
    expect(quoteShipping(rates, 2, 20)).toBe(15400); // 20 × 7,15 + 11 = 154
    expect(quoteShipping(rates, 0, 51)).toBe(32000); // 51 × 6,05 + 11 = 319,55
    expect(quoteShipping(rates, 0, 100)).toBe(61600); // 605 + 11
  });
  it('rend null quand le colis sort de la grille : sur devis', () => {
    expect(quoteShipping(rates, 0, 101)).toBeNull();
    expect(quoteShipping(rates, -1, 2)).toBeNull();
    expect(quoteShipping(rates, 0, 0)).toBeNull();
    expect(quoteShipping(rates, 9, 2)).toBeNull();
    expect(quoteShipping(buildShippingRates(read('1 ; 20 ; 23 ; 26 ; 28')), 0, 2)).toBeNull();
  });
});

describe('document Firestore', () => {
  it("se relit à l'identique", () => {
    const rates = buildShippingRates(read());
    expect(shippingRatesFromDoc(shippingRatesToDoc(rates))).toEqual(rates);
  });
  it('un champ absent ou vide ne donne aucun tarif', () => {
    expect(shippingRatesFromDoc(undefined)).toBeNull();
    expect(shippingRatesFromDoc({})).toBeNull();
    expect(shippingRatesFromDoc({ flat: 'x', perKg: [] })).toBeNull();
    expect(shippingRatesFromDoc({ flat: [{ kg: 1, eur: ['a'] }] })).toBeNull();
  });
});
