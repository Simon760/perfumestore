import { describe, expect, it } from 'vitest';
import { appliedRate } from './fx';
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
  const rate = appliedRate(3.9336, 0);
  const cart = priceCart(
    [
      { id: 'a', name: 'Oud Royal 100 ml', qty: 2, unitAed: 350 },
      { id: 'b', name: 'Fleur de Minuit 50 ml', qty: 1, unitAed: 210 },
    ],
    rate,
    'cent',
  );
  const message = buildOrderMessage({
    cart,
    rounding: 'cent',
    rate,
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
        '• 2 × Oud Royal 100 ml : 2 × 88,98 € = 177,96 €',
        '• 1 × Fleur de Minuit 50 ml : 53,39 €',
        '',
        'Total : 231,35 €',
        '',
        'Taux EUR/AED utilisé : 3,9336, relevé le 16/12/2026 à 14:32 (UTC+1).',
        'Prix indicatifs, confirmés à la commande.',
      ].join('\n'),
    );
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
