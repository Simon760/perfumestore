import { aedToEur, eurToAed } from '@shared/pricing';
import { parseAmount } from './amounts';

/**
 * Prix de vente d'une fiche produit, tel que l'admin le saisit : en euros entiers.
 * Il reste enregistré en AED, pour suivre le taux comme le reste de la boutique.
 */
export type SalePrice = { ok: true; aed: number | null } | { ok: false; reason: 'invalid' | 'no-rate' };

/** Contenu du champ pour un prix déjà enregistré : son montant en euros au taux appliqué. */
export function salePriceText(aed: number | null, rate: number | null): string {
  if (aed === null || rate === null) return '';
  const eur = aedToEur(aed, rate);
  return eur === null ? '' : String(eur);
}

/**
 * Montant en AED à enregistrer pour un prix de vente saisi en euros.
 * `typed` vaut undefined tant que le champ n'a pas été touché : le montant enregistré ne bouge pas.
 * Retaper le prix déjà affiché ne le change pas non plus ; un champ vidé retire le prix.
 */
export function salePriceAed(typed: string | undefined, storedAed: number | null, rate: number | null): SalePrice {
  if (typed === undefined) return { ok: true, aed: storedAed };
  const text = typed.replace(/€/g, '').trim();
  if (text === '') return { ok: true, aed: null };
  const eur = parseAmount(text);
  if (eur === null || !Number.isInteger(eur) || eur <= 0) return { ok: false, reason: 'invalid' };
  if (rate === null) return { ok: false, reason: 'no-rate' };
  if (storedAed !== null && aedToEur(storedAed, rate) === eur) return { ok: true, aed: storedAed };
  const aed = eurToAed(eur, rate);
  return aed === null ? { ok: false, reason: 'invalid' } : { ok: true, aed };
}
