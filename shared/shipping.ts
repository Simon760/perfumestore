/**
 * Livraison : la grille du transporteur, saisie par l'admin, et les tarifs
 * publiés pour la boutique, marge de l'admin comprise.
 *
 * La grille et la marge restent dans `private/shipping`, que seul l'admin peut
 * lire. La boutique ne reçoit que les tarifs finaux, dans la liste de prix.
 *
 * Texte de la grille, une ligne par règle, les colonnes séparées par un
 * point-virgule (ou une tabulation) dans l'ordre des zones :
 *
 *   marge ; 10                     marge de l'admin, en %
 *   1 ; 20 ; 23 ; 26 ; 28          colis jusqu'à 1 kg : prix par zone, en euros
 *   6-30 ; 6 ; 6,5 ; 6,5 ; 6,5     de 6 à 30 kg : prix au kilo par zone
 *   carton ; 8                     supplément par envoi facturé au kilo
 *   info ; Livraison à domicile…   phrase affichée dans le panier
 */

export const SHIPPING_DOC_PATH = 'private/shipping';
/** Champ du document qui porte le texte de la grille. */
export const SHIPPING_GRID_FIELD = 'grid';

export interface ShippingZone {
  id: string;
  label: string;
  countries: readonly string[];
}

/** Zones de livraison, dans l'ordre des colonnes de la grille. */
export const SHIPPING_ZONES: readonly ShippingZone[] = [
  { id: 'france', label: 'France', countries: ['France'] },
  { id: 'zone1', label: 'Zone 1', countries: ['Allemagne', 'Belgique', 'Luxembourg', 'Pays-Bas'] },
  { id: 'zone2', label: 'Zone 2', countries: ['Autriche', 'Liechtenstein', 'Royaume-Uni', 'Suisse'] },
  {
    id: 'zone3',
    label: 'Zone 3',
    countries: [
      'Danemark',
      'Espagne',
      'Hongrie',
      'Italie',
      'Pologne',
      'Portugal',
      'République tchèque',
      'Saint-Marin',
      'Slovaquie',
    ],
  },
];

export const DEFAULT_COUNTRY = 'France';

/** Tous les pays livrés, par ordre alphabétique, la France en tête. */
export const SHIPPING_COUNTRIES: readonly string[] = [
  DEFAULT_COUNTRY,
  ...SHIPPING_ZONES.flatMap((zone) => zone.countries)
    .filter((country) => country !== DEFAULT_COUNTRY)
    .sort((a, b) => a.localeCompare(b, 'fr')),
];

/** Rang de la zone d'un pays dans `SHIPPING_ZONES` ; -1 si le pays n'est pas livré. */
export function zoneIndexOf(country: string): number {
  return SHIPPING_ZONES.findIndex((zone) => zone.countries.includes(country));
}

/** Un prix au colis : valable jusqu'à `kg` kilos, un montant par zone. */
export interface FlatRow {
  kg: number;
  byZone: number[];
}

/** Un prix au kilo, de `fromKg` à `toKg` kilos compris, un montant par zone. */
export interface PerKgRow {
  fromKg: number;
  toKg: number;
  centsByZone: number[];
}

/** Ce que le transporteur facture à l'admin. Montants en centimes d'euro. */
export interface ShippingCost {
  /** Marge de l'admin sur la livraison, en %. */
  marginPct: number;
  /** Prix au colis, en centimes. */
  flat: FlatRow[];
  perKg: PerKgRow[];
  /** Supplément par envoi facturé au kilo. */
  cartonCents: number;
  note: string;
}

export interface GridIssue {
  line: number;
  message: string;
}

export interface GridResult {
  /** La grille lue ; null si elle est vide ou si une ligne est à corriger. */
  cost: ShippingCost | null;
  issues: GridIssue[];
}

export const MAX_SHIPPING_MARGIN_PCT = 100;

function amount(text: string): number | null {
  const cleaned = text.replace(/[\s\u00a0\u202f]/g, '').replace(/(€|eur|%)$/i, '').replace(',', '.');
  if (cleaned === '' || !/^\d*\.?\d*$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

const cents = (eur: number) => Math.round(eur * 100 + 1e-7);

/** Lit le texte de la grille collé dans l'admin. */
export function parseShippingGrid(text: string): GridResult {
  const issues: GridIssue[] = [];
  const cost: ShippingCost = { marginPct: 0, flat: [], perKg: [], cartonCents: 0, note: '' };
  const zones = SHIPPING_ZONES.length;
  let rules = 0;

  text.split(/\r?\n/).forEach((content, index) => {
    const line = index + 1;
    const trimmed = content.trim();
    if (trimmed === '' || trimmed.startsWith('#')) return;
    const cells = trimmed.split(trimmed.includes('\t') ? '\t' : ';').map((cell) => cell.trim());
    const head = cells[0].toLowerCase();
    const fail = (message: string) => issues.push({ line, message });

    // La ligne de titres, si elle est collée avec le reste.
    if (/^poids/.test(head)) return;
    if (/^info/.test(head)) {
      cost.note = cells.slice(1).join(' ; ').trim();
      return;
    }
    if (/^marge/.test(head) || /^carton/.test(head)) {
      const value = cells.length === 2 ? amount(cells[1]) : null;
      if (value === null) return fail(`« ${trimmed} » : il faut un seul nombre après le point-virgule`);
      if (/^marge/.test(head)) {
        if (value > MAX_SHIPPING_MARGIN_PCT) return fail(`la marge ne peut pas dépasser ${MAX_SHIPPING_MARGIN_PCT} %`);
        cost.marginPct = value;
      } else cost.cartonCents = cents(value);
      return;
    }

    const range = /^(\d+)\s*(?:-|à)\s*(\d+)(?:\s*kg)?$/i.exec(cells[0]);
    const single = /^(\d+)(?:\s*kg)?$/i.exec(cells[0]);
    if (!range && !single) return fail(`« ${cells[0]} » n'est pas un poids : écrivez 3, ou 11-50 pour un prix au kilo`);
    if (cells.length !== zones + 1) {
      return fail(`${cells.length - 1} prix au lieu de ${zones} (${SHIPPING_ZONES.map((z) => z.label).join(', ')})`);
    }
    const prices = cells.slice(1).map(amount);
    const bad = prices.findIndex((price) => price === null);
    if (bad >= 0) return fail(`« ${cells[bad + 1]} » n'est pas un montant`);
    const byZone = (prices as number[]).map(cents);
    if (range) {
      const fromKg = Number(range[1]);
      const toKg = Number(range[2]);
      if (fromKg < 1 || toKg < fromKg) return fail(`« ${cells[0]} » : le premier poids doit être le plus petit`);
      cost.perKg.push({ fromKg, toKg, centsByZone: byZone });
    } else {
      const kg = Number(single![1]);
      if (kg < 1) return fail('le poids doit être de 1 kg au moins');
      if (cost.flat.some((row) => row.kg === kg)) return fail(`le poids ${kg} kg figure déjà plus haut`);
      cost.flat.push({ kg, byZone });
    }
    rules++;
  });

  cost.flat.sort((a, b) => a.kg - b.kg);
  cost.perKg.sort((a, b) => a.fromKg - b.fromKg);
  if (issues.length > 0 || rules === 0) return { cost: null, issues };
  return { cost, issues };
}

/** Tarifs que lit la boutique, marge comprise. Rien n'y dit ce que le transporteur facture. */
export interface ShippingRates {
  /** Prix au colis, en euros entiers. */
  flat: FlatRow[];
  /** Prix au kilo, en centimes. */
  perKg: PerKgRow[];
  /** Supplément par envoi facturé au kilo, en centimes. */
  cartonCents: number;
  note: string;
}

/** Applique la marge de l'admin. Un prix au colis est arrondi à l'euro supérieur, comme tous les prix du site. */
export function buildShippingRates(cost: ShippingCost): ShippingRates {
  // Centimes entiers d'un bout à l'autre : 30 € + 10 % font 33 €, pas 34.
  const withMargin = (costCents: number) => Math.round((costCents * (100 + cost.marginPct)) / 100);
  return {
    flat: cost.flat.map((row) => ({ kg: row.kg, byZone: row.byZone.map((c) => Math.ceil(withMargin(c) / 100)) })),
    perKg: cost.perKg.map((row) => ({ ...row, centsByZone: row.centsByZone.map(withMargin) })),
    cartonCents: withMargin(cost.cartonCents),
    note: cost.note,
  };
}

const TARE_GRAMS = 150;

/** Poids estimé d'un flacon emballé, en grammes : la boîte et le verre, plus le parfum. */
export function estimateWeightGrams(sizeMl: number | null): number {
  const ml = sizeMl !== null && Number.isFinite(sizeMl) && sizeMl > 0 ? sizeMl : 100;
  return Math.round(200 + 3 * ml);
}

/** Poids facturé d'un colis : les flacons et le carton, au kilo supérieur. 0 pour un colis vide. */
export function parcelWeightKg(items: { sizeMl: number | null; qty: number }[]): number {
  const grams = items.reduce((sum, item) => sum + (item.qty > 0 ? estimateWeightGrams(item.sizeMl) * item.qty : 0), 0);
  return grams === 0 ? 0 : Math.ceil((grams + TARE_GRAMS) / 1000);
}

/** Prix de la livraison en centimes ; null quand ce poids ou cette zone n'est pas au tarif (sur devis). */
export function quoteShipping(rates: ShippingRates, zoneIndex: number, kg: number): number | null {
  if (zoneIndex < 0 || !Number.isInteger(kg) || kg < 1) return null;
  const flat = rates.flat.find((row) => row.kg >= kg);
  if (flat) {
    const eur = flat.byZone[zoneIndex];
    return eur === undefined ? null : eur * 100;
  }
  const range = rates.perKg.find((row) => kg >= row.fromKg && kg <= row.toKg);
  const perKg = range?.centsByZone[zoneIndex];
  if (perKg === undefined) return null;
  return Math.ceil((kg * perKg + rates.cartonCents) / 100) * 100;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const numbers = (v: unknown): number[] | null =>
  Array.isArray(v) && v.every((n) => num(n) !== null) ? (v as number[]) : null;

/** Lit les tarifs d'un document `storefront/…` ; null s'ils sont absents ou inutilisables. */
export function shippingRatesFromDoc(data: unknown): ShippingRates | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  const rows = (value: unknown) => (Array.isArray(value) ? (value as Record<string, unknown>[]) : []);
  const flat: FlatRow[] = [];
  for (const row of rows(d.flat)) {
    const kg = num(row?.kg);
    const byZone = numbers(row?.eur);
    if (kg !== null && byZone) flat.push({ kg, byZone });
  }
  const perKg: PerKgRow[] = [];
  for (const row of rows(d.perKg)) {
    const fromKg = num(row?.fromKg);
    const toKg = num(row?.toKg);
    const centsByZone = numbers(row?.cents);
    if (fromKg !== null && toKg !== null && centsByZone) perKg.push({ fromKg, toKg, centsByZone });
  }
  if (flat.length === 0 && perKg.length === 0) return null;
  return { flat, perKg, cartonCents: num(d.cartonCents) ?? 0, note: typeof d.note === 'string' ? d.note : '' };
}

/** Champs à écrire dans un document `storefront/…`. */
export function shippingRatesToDoc(rates: ShippingRates): Record<string, unknown> {
  return {
    flat: rates.flat.map((row) => ({ kg: row.kg, eur: row.byZone })),
    perKg: rates.perKg.map((row) => ({ fromKg: row.fromKg, toKg: row.toKg, cents: row.centsByZone })),
    cartonCents: rates.cartonCents,
    note: rates.note,
  };
}
