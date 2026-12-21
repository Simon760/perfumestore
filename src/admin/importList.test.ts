import { describe, expect, it } from 'vitest';
import { aedToEur } from '@shared/pricing';
import { IMPORT_COLUMNS, parseImport, planImport, productKey } from './importList';

const RATE = 3.892838;

// Marques et prix inventés pour les essais.
describe('parseImport', () => {
  it('lit une ligne complète', () => {
    const { rows, issues } = parseImport('Maison Lune ; Oud Royal ; 100 ; 260 ; 310 ; 350 ; 430 ; 135', RATE);
    expect(issues).toEqual([]);
    expect(rows).toEqual([
      {
        line: 1,
        brand: 'Maison Lune',
        name: 'Oud Royal',
        sizeMl: 100,
        active: true,
        supplierAed: 260,
        wholesalerAed: 310,
        resellerAed: 350,
        individualAed: 430,
        retailEur: 135,
      },
    ]);
  });

  it("convertit un prix écrit en euros pour qu'il s'affiche exactement à ce prix", () => {
    const { rows } = parseImport('Maison Lune ; Oud Royal ; 100 ml ; 260 ;  ; 90€ ; 110 € ; 135€', RATE);
    const [row] = rows;
    expect(row.supplierAed).toBe(260);
    expect(row.wholesalerAed).toBeNull();
    expect(aedToEur(row.resellerAed!, RATE)).toBe(90);
    expect(aedToEur(row.individualAed!, RATE)).toBe(110);
    // Le prix officiel reste en euros.
    expect(row.retailEur).toBe(135);
  });

  it('accepte les décimales à virgule, les lignes vides, les commentaires et la ligne de titres', () => {
    const text = [
      IMPORT_COLUMNS.join(' ; '),
      '',
      '# liste du jour',
      'Atelier Sillage ; Ambre Doré ; 75 ; 310,5 ; ; 110€ ; 133€ ; 170',
      "Atelier Sillage ; Rose, l'Aube ; 50 ; 190 ; ; 68€ ; 82€ ; 105",
    ].join('\n');
    const { rows, issues } = parseImport(text, RATE);
    expect(issues).toEqual([]);
    expect(rows.map((r) => [r.line, r.name, r.supplierAed])).toEqual([
      [4, 'Ambre Doré', 310.5],
      [5, "Rose, l'Aube", 190],
    ]);
  });

  it("lit aussi des colonnes séparées par des tabulations, comme en venant d'un tableur", () => {
    const { rows, issues } = parseImport('Maison Lune\tFleur de Minuit\t50\t150\t\t210\t260\t85', RATE);
    expect(issues).toEqual([]);
    expect(rows[0]).toMatchObject({ brand: 'Maison Lune', name: 'Fleur de Minuit', wholesalerAed: null, individualAed: 260 });
  });

  it('signale chaque ligne fautive avec son numéro, sans bloquer les autres', () => {
    const text = [
      'Maison Lune ; Oud Royal ; 100 ; 260 ; ; 350 ; 430 ; 135',
      'Maison Lune ; Nuit Ambrée ; 100 ; 275',
      ' ; Sans marque ; 100 ; 400 ; ; 500 ; 600 ; ',
      'Atelier Sillage ; Cèdre Blanc ; 75 ; ; ; 265 ; 320 ; 105',
      'Atelier Sillage ; Iris Poudré ; 75 ; 210 ; ; cinq cents ; 320 ; 105',
      'MAISON LUNE ; oud  royal ; 100 ; 260 ; ; 350 ; 430 ; 135',
      'Atelier Sillage ; Vétiver Gris ; 100 ; 183,25 ; ; 60,5€ ; 80€ ; 100',
      'Atelier Sillage ; Musc Blanc ; 100 ; 180 ; ; 240 ; ; 100',
    ].join('\n');
    const { rows, issues } = parseImport(text, RATE);
    expect(rows.map((r) => r.name)).toEqual(['Oud Royal']);
    expect(issues).toEqual([
      { line: 2, message: '4 colonnes au lieu de 8' },
      { line: 3, message: 'la marque manque' },
      { line: 4, message: "le prix d'achat manque" },
      { line: 5, message: "prix revendeur : « cinq cents » n'est pas un montant" },
      { line: 6, message: "même parfum qu'à la ligne 1" },
      { line: 7, message: 'prix revendeur : un prix en euros doit être un nombre entier, sans centimes' },
      { line: 8, message: 'le prix de revente conseillé manque' },
    ]);
  });

  it('sans taux connu, refuse les prix en euros mais lit ceux en AED', () => {
    const text = ['A ; Un ; 100 ; 400 ; ; 500 ; 600 ; ', 'A ; Deux ; 100 ; 400 ; ; 140€ ; 600 ; '].join('\n');
    const { rows, issues } = parseImport(text, null);
    expect(rows.map((r) => r.name)).toEqual(['Un']);
    expect(issues[0].line).toBe(2);
    expect(issues[0].message).toContain("le taux n'est pas encore connu");
  });
});

describe('planImport', () => {
  const existing = [
    { id: 'p1', brand: 'Maison Lune', name: 'Oud Royal', sizeMl: 100, active: false },
    { id: 'p2', brand: 'Atelier Sillage', name: 'Cèdre Blanc', sizeMl: 75, active: true },
  ];

  it('met à jour un produit déjà en base et crée les autres', () => {
    const { rows } = parseImport(
      ['maison lune ; Oud  Royal ; 100 ; 260 ; ; 350 ; 430 ; 135', 'Maison Lune ; Nuit Ambrée ; 100 ; 275 ; ; 364 ; 459 ; 145'].join('\n'),
      RATE,
    );
    const plan = planImport(rows, existing);
    expect(plan.created).toBe(1);
    expect(plan.updated).toBe(1);
    // Le produit masqué le reste, et garde son identifiant : les paniers en cours ne le perdent pas.
    expect(plan.drafts[0]).toMatchObject({ id: 'p1', active: false, supplierAed: 260 });
    expect(plan.drafts[1]).not.toHaveProperty('id');
    expect(plan.drafts[1]).not.toHaveProperty('line');
  });

  it('distingue deux contenances du même parfum', () => {
    expect(productKey({ brand: 'Atelier Sillage', name: 'Cèdre Blanc', sizeMl: 75 })).not.toBe(
      productKey({ brand: 'Atelier Sillage', name: 'Cèdre Blanc', sizeMl: 200 }),
    );
    expect(productKey({ brand: 'Maison Lune', name: 'Ambre Doré', sizeMl: 50 })).toBe(
      productKey({ brand: 'MAISON LUNE', name: 'ambre dore', sizeMl: 50 }),
    );
  });
});
