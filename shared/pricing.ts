/**
 * Conversion des prix saisis en AED vers l'euro, marges et panier.
 * Tous les montants en euros sont manipulés en centimes entiers.
 */
import type { Rounding } from './fx';

/** Prix en centimes d'euro d'un montant en AED ; null si le calcul est impossible. */
export function aedToEurCents(aed: number, rate: number, rounding: Rounding = 'cent'): number | null {
  if (!Number.isFinite(aed) || !Number.isFinite(rate) || rate <= 0) return null;
  const eur = aed / rate;
  return rounding === 'euro' ? Math.round(eur + 1e-9) * 100 : Math.round(eur * 100 + 1e-7);
}

export function eurToCents(eur: number): number {
  return Math.round(eur * 100 + 1e-7);
}

const NBSP = '\u00a0';
const THIN = '\u202f';

function group(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, THIN);
}

function formatAmount(hundredths: number, whole: boolean): string {
  const sign = hundredths < 0 ? '−' : '';
  const abs = Math.abs(Math.round(hundredths));
  const units = Math.floor(abs / 100);
  const rest = abs % 100;
  const decimals = whole && rest === 0 ? '' : ',' + String(rest).padStart(2, '0');
  return sign + group(units) + decimals;
}

/** « 1 234,50 € ». Avec `whole`, un montant rond s'écrit sans décimales : « 1 234 € ». */
export function formatEur(cents: number | null, whole = false): string {
  if (cents === null || !Number.isFinite(cents)) return '—';
  return formatAmount(cents, whole) + NBSP + '€';
}

export function formatAed(aed: number | null): string {
  if (aed === null || !Number.isFinite(aed)) return '—';
  return formatAmount(Math.round(aed * 100), false) + NBSP + 'AED';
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
  /** Prix unitaire en AED du client (revendeur ou particulier). */
  unitAed: number;
  /** Prix de revente conseillé en EUR, pour les revendeurs. */
  resaleEur?: number | null;
}

export interface PricedLine extends CartItemInput {
  unitCents: number;
  totalCents: number;
  resaleUnitCents: number | null;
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

/** Chiffre un panier au taux donné. Une ligne dont le prix est incalculable est ignorée. */
export function priceCart(items: CartItemInput[], rate: number, rounding: Rounding): PricedCart {
  const lines: PricedLine[] = [];
  let totalCents = 0;
  let resaleTotal = 0;
  let allHaveResale = items.length > 0;
  for (const item of items) {
    const unitCents = aedToEurCents(item.unitAed, rate, rounding);
    if (unitCents === null || item.qty <= 0) continue;
    const lineTotal = unitCents * item.qty;
    const resaleUnitCents =
      item.resaleEur != null && Number.isFinite(item.resaleEur) && item.resaleEur > 0
        ? eurToCents(item.resaleEur)
        : null;
    if (resaleUnitCents === null) allHaveResale = false;
    else resaleTotal += resaleUnitCents * item.qty;
    lines.push({
      ...item,
      unitCents,
      totalCents: lineTotal,
      resaleUnitCents,
      marginCents: resaleUnitCents === null ? null : (resaleUnitCents - unitCents) * item.qty,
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
  /** Prix de vente en euros, tel que le client le voit (arrondi du site). */
  priceEurCents: number | null;
  /** Prix fournisseur en euros, au centime. */
  costEurCents: number | null;
  /** Marge en AED : prix de vente saisi moins prix fournisseur saisi. */
  marginAed: number | null;
  /** Marge en euros : prix de vente affiché moins prix fournisseur converti. */
  marginEurCents: number | null;
  /** Part de la marge dans le prix de vente, calculée sur les AED saisis. */
  marginRatio: number | null;
}

/** Chiffres d'un prix de vente (revendeur ou particulier) dans l'admin. */
export function ownerFigures(
  priceAed: number | null,
  costAed: number | null,
  rate: number | null,
  rounding: Rounding,
): OwnerFigures {
  const convert = (aed: number | null, r: Rounding) => (aed === null || rate === null ? null : aedToEurCents(aed, rate, r));
  const priceEurCents = convert(priceAed, rounding);
  const costEurCents = convert(costAed, 'cent');
  const m = priceAed !== null && costAed !== null ? margin(priceAed, costAed) : null;
  return {
    priceEurCents,
    costEurCents,
    marginAed: m ? Math.round(m.amount * 100) / 100 : null,
    marginEurCents: priceEurCents !== null && costEurCents !== null ? priceEurCents - costEurCents : null,
    marginRatio: m?.ratio ?? null,
  };
}
