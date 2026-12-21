import { describe, expect, it } from 'vitest';
import { priceCart } from './pricing';
import { formatFullTimestamp, rateMention } from './time';
import { buildOrderMessage, whatsappUrl } from './whatsapp';

const asOf = new Date('2026-12-16T13:32:00Z').getTime();

describe('rateMention', () => {
  it("donne l'heure seule le jour même", () => {
    const now = new Date('2026-12-16T13:33:10Z').getTime();
    expect(rateMention(asOf, now, 'Europe/Paris')).toBe(
      'Prix indexés sur le taux EUR/AED, mis à jour à 14:32',
    );
  });
  it('donne aussi le jour quand le taux date de la veille ou du vendredi', () => {
    const friday = new Date('2026-12-18T21:59:00Z').getTime();
    const sunday = new Date('2026-12-20T10:00:00Z').getTime();
    expect(rateMention(friday, sunday, 'Europe/Paris')).toBe(
      'Prix indexés sur le taux EUR/AED, mis à jour ven. 18/12 à 22:59',
    );
  });
});

describe('formatFullTimestamp', () => {
  it('précise le décalage horaire', () => {
    expect(formatFullTimestamp(asOf, 'Europe/Paris')).toBe('16/12/2026 à 14:32 (UTC+1)');
    expect(formatFullTimestamp(asOf, 'Asia/Dubai')).toBe('16/12/2026 à 17:32 (UTC+4)');
    expect(formatFullTimestamp(asOf, 'UTC')).toBe('16/12/2026 à 13:32 (UTC)');
  });
});

describe('buildOrderMessage', () => {
  const cart = priceCart([
    { id: 'a', name: 'Oud Royal 100 ml', qty: 2, unitCents: 8900 },
    { id: 'b', name: 'Fleur de Minuit 50 ml', qty: 1, unitCents: 5400 },
  ]);
  const message = buildOrderMessage({
    cart,
    rate: 3.9336,
    asOfMs: asOf,
    buyer: 'reseller',
    buyerName: 'Boutique Lina',
    timeZone: 'Europe/Paris',
  });

  it('contient le détail, le total, le taux, son heure et la phrase convenue', () => {
    expect(message).toBe(
      [
        'Bonjour, je souhaite passer commande (revendeur, Boutique Lina).',
        '',
        '• 2 × Oud Royal 100 ml : 2 × 89 € = 178 €',
        '• 1 × Fleur de Minuit 50 ml : 54 €',
        '',
        'Total : 232 €',
        '',
        'Taux EUR/AED utilisé : 3,9336, relevé le 16/12/2026 à 14:32 (UTC+1).',
        'Prix indicatifs, confirmés à la commande.',
      ].join('\n'),
    );
  });
  it('dit qui commande : grossiste, revendeur ou particulier', () => {
    const first = (buyer: 'wholesaler' | 'reseller' | 'individual', buyerName?: string) =>
      buildOrderMessage({ cart, rate: 3.9336, asOfMs: asOf, buyer, buyerName, timeZone: 'Europe/Paris' }).split('\n')[0];
    expect(first('wholesaler', 'Karim')).toBe('Bonjour, je souhaite passer commande (grossiste, Karim).');
    expect(first('individual')).toBe('Bonjour, je souhaite passer commande (particulier).');
  });
  it('ajoute la livraison estimée et le total avec livraison', () => {
    const withShipping = buildOrderMessage({
      cart,
      rate: 3.9336,
      asOfMs: asOf,
      buyer: 'individual',
      timeZone: 'Europe/Paris',
      shipping: { country: 'Belgique', weightKg: 2, cents: 3700 },
    });
    expect(withShipping.split('\n').slice(4, 9)).toEqual([
      '',
      'Total des parfums : 232 €',
      "Livraison estimée (Belgique, colis d'environ 2 kg) : 37 €",
      'Total avec livraison : 269 €',
      '',
    ]);
    expect(withShipping).toContain('Prix indicatifs, confirmés à la commande.');
  });
  it("annonce une livraison sur devis quand le colis sort de la grille, sans inventer de total", () => {
    const quote = buildOrderMessage({
      cart,
      rate: 3.9336,
      asOfMs: asOf,
      buyer: 'reseller',
      timeZone: 'Europe/Paris',
      shipping: { country: 'France', weightKg: 120, cents: null },
    });
    expect(quote).toContain('Total des parfums : 232 €');
    expect(quote).toContain("Livraison (France, colis d'environ 120 kg) : sur devis");
    expect(quote).not.toContain('Total avec livraison');
  });
  it('ne mentionne ni dollar ni AED en montant', () => {
    expect(message).not.toMatch(/USD|\$/);
    expect(message.replace('Taux EUR/AED', '')).not.toMatch(/AED/);
  });
  it('fabrique un lien wa.me encodé', () => {
    const url = whatsappUrl('+971 50 000 0000', message);
    expect(url.startsWith('https://wa.me/971500000000?text=')).toBe(true);
    expect(decodeURIComponent(url.split('?text=')[1])).toBe(message);
  });
});
