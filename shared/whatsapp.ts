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
}

export function buildOrderMessage(input: OrderMessageInput): string {
  const who = { wholesaler: 'grossiste', reseller: 'revendeur', individual: 'particulier' }[input.buyer];
  const name = input.buyerName?.trim();
  const lines = input.cart.lines.map((l) =>
    l.qty === 1
      ? `• 1 × ${l.name} : ${formatEur(l.totalCents)}`
      : `• ${l.qty} × ${l.name} : ${l.qty} × ${formatEur(l.unitCents)} = ${formatEur(l.totalCents)}`,
  );
  const text = [
    `Bonjour, je souhaite passer commande (${who}${name ? `, ${name}` : ''}).`,
    '',
    ...lines,
    '',
    `Total : ${formatEur(input.cart.totalCents)}`,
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
