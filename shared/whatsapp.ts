/** Message de commande envoyé par WhatsApp. */
import { formatEur, formatRate, type PricedCart } from './pricing';
import { formatFullTimestamp } from './time';

export const ORDER_DISCLAIMER = 'Prix indicatifs, confirmés à la commande.';

export interface OrderMessageInput {
  cart: PricedCart;
  /** Taux réellement utilisé pour les prix (marge de sécurité comprise). */
  rate: number;
  asOfMs: number;
  buyer: 'wholesaler' | 'reseller' | 'individual';
  buyerName?: string;
  timeZone?: string;
  /** Livraison estimée, si un tarif est publié pour ce colis. */
  shipping?: OrderShipping | null;
}

export interface OrderShipping {
  country: string;
  /** Poids estimé du colis, au kilo supérieur. */
  weightKg: number;
  /** Prix en centimes ; null quand ce colis est sur devis. */
  cents: number | null;
}

export function buildOrderMessage(input: OrderMessageInput): string {
  const who = { wholesaler: 'grossiste', reseller: 'revendeur', individual: 'particulier' }[input.buyer];
  const name = input.buyerName?.trim();
  const lines = input.cart.lines.map((l) =>
    l.qty === 1
      ? `• 1 × ${l.name} : ${formatEur(l.totalCents)}`
      : `• ${l.qty} × ${l.name} : ${l.qty} × ${formatEur(l.unitCents)} = ${formatEur(l.totalCents)}`,
  );
  const shipping = input.shipping ?? null;
  const parcel = shipping ? `${shipping.country}, colis d'environ ${shipping.weightKg} kg` : '';
  const totals = !shipping
    ? [`Total : ${formatEur(input.cart.totalCents)}`]
    : shipping.cents === null
      ? [`Total des parfums : ${formatEur(input.cart.totalCents)}`, `Livraison (${parcel}) : sur devis`]
      : [
          `Total des parfums : ${formatEur(input.cart.totalCents)}`,
          `Livraison estimée (${parcel}) : ${formatEur(shipping.cents)}`,
          `Total avec livraison : ${formatEur(input.cart.totalCents + shipping.cents)}`,
        ];
  const text = [
    `Bonjour, je souhaite passer commande (${who}${name ? `, ${name}` : ''}).`,
    '',
    ...lines,
    '',
    ...totals,
    '',
    `Taux EUR/AED utilisé : ${formatRate(input.rate)}, relevé le ${formatFullTimestamp(input.asOfMs, input.timeZone)}.`,
    ORDER_DISCLAIMER,
  ].join('\n');
  // Espaces ordinaires : certaines applications affichent mal les espaces insécables.
  return text.replace(/[\u00a0\u202f]/g, ' ');
}

export function whatsappUrl(number: string, message: string): string {
  return `https://wa.me/${number.replace(/\D/g, '')}?text=${encodeURIComponent(message)}`;
}
