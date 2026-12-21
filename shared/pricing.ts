/**
 * Conversion des prix saisis en AED vers l'euro, marges et panier.
 * Un prix converti est toujours arrondi à l'euro supérieur.
 * Tous les montants en euros sont manipulés en centimes entiers.
 */

/** Prix en euros entiers d'un montant en AED, à l'euro supérieur ; null si le calcul est impossible. */
export function aedToEur(aed: number, rate: number): number | null {
  if (!Number.isFinite(aed) || aed < 0 || !Number.isFinite(rate) || rate <= 0) return null;
  // Le millionième d'euro absorbe le bruit des nombres flottants : 393,36 / 3,9336 vaut 100, pas 101.
  return Math.ceil(Math.round((aed / rate) * 1e6) / 1e6);
}

/**
 * Montant en AED à saisir pour qu'un prix s'affiche à `eur` euros au taux donné ; null si impossible.
 * Il vise le milieu de l'euro : le prix affiché tient quand le taux bouge un peu, dans un sens comme dans l'autre.
 */
export function eurToAed(eur: number, rate: number): number | null {
  if (!Number.isInteger(eur) || eur <= 0 || !Number.isFinite(rate) || rate <= 0) return null;
  const aed = Math.round((eur - 0.5) * rate);
  // Avec un taux proche de 1 l'arrondi peut manquer la cible : on garde alors deux décimales.
  return aedToEur(aed, rate) === eur ? aed : Math.round((eur - 0.5) * rate * 100) / 100;
}

export function eurToCents(eur: number): number {
  return Math.round(eur * 100 + 1e-7);
}

const NBSP = '\u00a0';
const THIN = '\u202f';

function group(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, THIN);
}

/** « 1 234 € » pour un montant rond, « 1 234,50 € » sinon. */
export function formatEur(cents: number | null): string {
  if (cents === null || !Number.isFinite(cents)) return '—';
  const sign = cents < 0 ? '−' : '';
  const abs = Math.abs(Math.round(cents));
  const rest = abs % 100;
  const decimals = rest === 0 ? '' : ',' + String(rest).padStart(2, '0');
  return sign + group(Math.floor(abs / 100)) + decimals + NBSP + '€';
}

/** Taux à quatre décimales : « 3,9336 ». */
export function formatRate(rate: number): string {
  return Number.isFinite(rate) ? rate.toFixed(4).replace('.', ',') : '—';
}

export function formatPct(ratio: number | null): string {
  if (ratio === null || !Number.isFinite(ratio)) return '—';
  return (ratio * 100).toFixed(1).replace('.', ',').replace('-', '−') + NBSP + '%';
}

export interface Margin {
  /** Prix de vente moins coût. */
  amount: number;
  /** Part de la marge dans le prix de vente ; null si le prix est nul. */
  ratio: number | null;
}

export function margin(price: number, cost: number): Margin {
  const amount = price - cost;
  return { amount, ratio: price > 0 ? amount / price : null };
}

export interface CartItemInput {
  id: string;
  name: string;
  qty: number;
  /** Prix unitaire du client en centimes d'euro ; null si le produit n'a pas de prix publié. */
  unitCents: number | null;
  /** Prix de revente conseillé en centimes, pour les revendeurs. */
  resaleCents?: number | null;
}

export interface PricedLine {
  id: string;
  name: string;
  qty: number;
  unitCents: number;
  totalCents: number;
  /** Marge du revendeur sur la ligne : revente conseillée moins prix d'achat. */
  marginCents: number | null;
}

export interface PricedCart {
  lines: PricedLine[];
  totalCents: number;
  resaleTotalCents: number | null;
  marginTotalCents: number | null;
  marginRatio: number | null;
}

/** Chiffre un panier. Une ligne sans prix publié est ignorée. */
export function priceCart(items: CartItemInput[]): PricedCart {
  const lines: PricedLine[] = [];
  let totalCents = 0;
  let resaleTotal = 0;
  let allHaveResale = true;
  for (const item of items) {
    if (item.unitCents === null || item.qty <= 0) continue;
    const lineTotal = item.unitCents * item.qty;
    const resale = item.resaleCents != null && item.resaleCents > 0 ? item.resaleCents : null;
    if (resale === null) allHaveResale = false;
    else resaleTotal += resale * item.qty;
    lines.push({
      id: item.id,
      name: item.name,
      qty: item.qty,
      unitCents: item.unitCents,
      totalCents: lineTotal,
      marginCents: resale === null ? null : (resale - item.unitCents) * item.qty,
    });
    totalCents += lineTotal;
  }
  const withResale = allHaveResale && lines.length > 0;
  const marginTotalCents = withResale ? resaleTotal - totalCents : null;
  return {
    lines,
    totalCents,
    resaleTotalCents: withResale ? resaleTotal : null,
    marginTotalCents,
    marginRatio: marginTotalCents !== null && resaleTotal > 0 ? marginTotalCents / resaleTotal : null,
  };
}

export interface OwnerFigures {
  /** Prix de vente en euros, tel que le client le voit. */
  priceEurCents: number | null;
  /** Prix fournisseur en euros. */
  costEurCents: number | null;
  /** Marge en euros : prix de vente affiché moins prix fournisseur affiché. */
  marginEurCents: number | null;
  /** Part de la marge dans le prix de vente. */
  marginRatio: number | null;
}

/** Chiffres en euros d'un prix de vente (grossiste, revendeur ou retail) dans l'admin. */
export function ownerFigures(priceAed: number | null, costAed: number | null, rate: number | null): OwnerFigures {
  const convert = (aed: number | null) => {
    const eur = aed === null || rate === null ? null : aedToEur(aed, rate);
    return eur === null ? null : eur * 100;
  };
  const priceEurCents = convert(priceAed);
  const costEurCents = convert(costAed);
  const m = priceEurCents !== null && costEurCents !== null ? margin(priceEurCents, costEurCents) : null;
  return { priceEurCents, costEurCents, marginEurCents: m?.amount ?? null, marginRatio: m?.ratio ?? null };
}
