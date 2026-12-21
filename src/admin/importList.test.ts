import { describe, expect, it } from 'vitest';
import { aedToEur } from '@shared/pricing';
import { parseImport, planImport, productKey } from './importList';

const RATE = 3.892838;

describe('parseImport', () => {
  it('lit une ligne complète', () => {
    const { rows, issues } = parseImport('Xerjoff ; Erba Pura ; 100 ; 440 ; 500 ; 544 ; 759 ; 245 ; 195', RATE);
    expect(issues).toEqual([]);
    expect(rows).toEqual([
      {
        line: 1,
        brand: 'Xerjoff',
        name: 'Erba Pura',
        sizeMl: 100,
        active: true,
        supplierAed: 440,
        wholesalerAed: 500,
        resellerAed: 544,
        individualAed: 759,
        retailEur: 245,
        resaleEur: 195,
      },
    ]);
  });

  it("convertit un prix écrit en euros pour qu'il s'affiche exactement à ce prix", () => {
    const { rows } = parseImport('Xerjoff ; Erba Pura ; 100 ml ; 440 ;  ; 140€ ; 195 € ; 245€ ; 195', RATE);
    const [row] = rows;
    expect(row.supplierAed).toBe(440);
    expect(row.wholesalerAed).toBeNull();
    expect(aedToEur(row.resellerAed!, RATE)).toBe(140);
    expect(aedToEur(row.individualAed!, RATE)).toBe(195);
    // Les deux dernières colonnes restent en euros.
    expect(row.retailEur).toBe(245);
    expect(row.resaleEur).toBe(195);
  });

  it('accepte les décimales à virgule, les lignes vides, les commentaires et la ligne de titres', () => {
    const text = [
      'Marque ; Nom ; Contenance ; Achat ; Grossiste ; Revendeur ; Retail ; Boutique officielle ; Revente conseillée',
      '',
      '# liste du 21/12',
      "Armani Privé ; Oud Royal ; 100 ; 619,5 ; ; 200€ ; 275€ ; 350 ; 275",
      "Kilian ; Love, Don't Be Shy ; 50 ; 590 ; ; 175€ ; 215€ ; 260 ; 215",
    ].join('\n');
    const { rows, issues } = parseImport(text, RATE);
    expect(issues).toEqual([]);
    expect(rows.map((r) => [r.line, r.name, r.supplierAed])).toEqual([
      [4, 'Oud Royal', 619.5],
      [5, "Love, Don't Be Shy", 590],
    ]);
  });

  it("lit aussi des colonnes séparées par des tabulations, comme en venant d'un tableur", () => {
    const { rows, issues } = parseImport('Byredo\tMojave Ghost\t100\t635\t\t762\t836\t245\t215', RATE);
    expect(issues).toEqual([]);
    expect(rows[0]).toMatchObject({ brand: 'Byredo', name: 'Mojave Ghost', wholesalerAed: null, individualAed: 836 });
  });

  it('signale chaque ligne fautive avec son numéro, sans bloquer les autres', () => {
    const text = [
      'Xerjoff ; Erba Pura ; 100 ; 440 ; ; 544 ; 759 ; 245 ; 195',
      'Xerjoff ; Naxos ; 100 ; 475',
      ' ; Sans marque ; 100 ; 400 ; ; 500 ; 600 ; ; ',
      'Memo ; Marfa ; 75 ; ; ; 525 ; 759 ; 255 ; 195',
      'Memo ; African Leather ; 75 ; 410 ; ; cinq cents ; 759 ; 255 ; 195',
      'XERJOFF ; erba  pura ; 100 ; 440 ; ; 544 ; 759 ; 245 ; 195',
      'Ojar ; Encens Cuivré ; 100 ; 383,25 ; ; 120,5€ ; 160€ ; 200 ; 160',
    ].join('\n');
    const { rows, issues } = parseImport(text, RATE);
    expect(rows.map((r) => r.name)).toEqual(['Erba Pura']);
    expect(issues).toEqual([
      { line: 2, message: '4 colonnes au lieu de 9' },
      { line: 3, message: 'la marque manque' },
      { line: 4, message: "le prix d'achat manque" },
      { line: 5, message: "prix revendeur : « cinq cents » n'est pas un montant" },
      { line: 6, message: "même parfum qu'à la ligne 1" },
      { line: 7, message: 'prix revendeur : un prix en euros doit être un nombre entier, sans centimes' },
    ]);
  });

  it('sans taux connu, refuse les prix en euros mais lit ceux en AED', () => {
    const text = ['A ; Un ; 100 ; 400 ; ; 500 ; 600 ; ; ', 'A ; Deux ; 100 ; 400 ; ; 140€ ; 600 ; ; '].join('\n');
    const { rows, issues } = parseImport(text, null);
    expect(rows.map((r) => r.name)).toEqual(['Un']);
    expect(issues[0].line).toBe(2);
    expect(issues[0].message).toContain("le taux n'est pas encore connu");
  });
});

describe('planImport', () => {
  const existing = [
    { id: 'p1', brand: 'Xerjoff', name: 'Erba Pura', sizeMl: 100, active: false },
    { id: 'p2', brand: 'Memo', name: 'Marfa', sizeMl: 75, active: true },
  ];

  it('met à jour un produit déjà en base et crée les autres', () => {
    const { rows } = parseImport(
      ['xerjoff ; Erba  Pura ; 100 ; 440 ; ; 544 ; 759 ; 245 ; 195', 'Xerjoff ; Naxos ; 100 ; 475 ; ; 564 ; 759 ; 245 ; 195'].join('\n'),
      RATE,
    );
    const plan = planImport(rows, existing);
    expect(plan.created).toBe(1);
    expect(plan.updated).toBe(1);
    // Le produit masqué le reste, et garde son identifiant : les paniers en cours ne le perdent pas.
    expect(plan.drafts[0]).toMatchObject({ id: 'p1', active: false, supplierAed: 440 });
    expect(plan.drafts[1]).not.toHaveProperty('id');
    expect(plan.drafts[1]).not.toHaveProperty('line');
  });

  it('distingue deux contenances du même parfum', () => {
    expect(productKey({ brand: 'Memo', name: 'Marfa', sizeMl: 75 })).not.toBe(
      productKey({ brand: 'Memo', name: 'Marfa', sizeMl: 200 }),
    );
    expect(productKey({ brand: 'Maison Crivelli', name: 'Oud Maracujá', sizeMl: 50 })).toBe(
      productKey({ brand: 'MAISON CRIVELLI', name: 'oud maracuja', sizeMl: 50 }),
    );
  });
});
