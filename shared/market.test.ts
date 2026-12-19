import { describe, expect, it } from 'vitest';
import { STALE_AFTER_MS, freshness, isForexMarketOpen, sessionStartMs } from './market';

const at = (iso: string) => new Date(iso).getTime();

describe('isForexMarketOpen', () => {
  // Décembre : New York est à UTC−5, la fermeture de 17 h tombe à 22 h UTC.
  it('est ouvert en semaine', () => {
    expect(isForexMarketOpen(at('2026-12-16T10:00:00Z'))).toBe(true);
    expect(isForexMarketOpen(at('2026-12-14T00:30:00Z'))).toBe(true);
  });
  it('ferme le vendredi à 17 h, heure de New York', () => {
    expect(isForexMarketOpen(at('2026-12-18T21:59:00Z'))).toBe(true);
    expect(isForexMarketOpen(at('2026-12-18T22:00:00Z'))).toBe(false);
  });
  it('reste fermé le samedi et le dimanche avant 17 h', () => {
    expect(isForexMarketOpen(at('2026-12-19T12:00:00Z'))).toBe(false);
    expect(isForexMarketOpen(at('2026-12-20T21:59:00Z'))).toBe(false);
  });
  it('rouvre le dimanche à 17 h, heure de New York', () => {
    expect(isForexMarketOpen(at('2026-12-20T22:00:00Z'))).toBe(true);
  });
  it("suit l'heure d'été américaine", () => {
    // Juillet : New York est à UTC−4, la fermeture tombe à 21 h UTC.
    expect(isForexMarketOpen(at('2026-07-17T20:59:00Z'))).toBe(true);
    expect(isForexMarketOpen(at('2026-07-17T21:00:00Z'))).toBe(false);
    expect(isForexMarketOpen(at('2026-07-19T21:00:00Z'))).toBe(true);
  });
  it('est fermé à Noël et au jour de l’an', () => {
    expect(isForexMarketOpen(at('2026-12-25T15:00:00Z'))).toBe(false);
    expect(isForexMarketOpen(at('2027-01-01T15:00:00Z'))).toBe(false);
  });
});

describe('sessionStartMs', () => {
  it("remonte à l'ouverture du dimanche", () => {
    expect(sessionStartMs(at('2026-12-16T10:07:31Z'))).toBe(at('2026-12-13T22:00:00Z'));
    expect(sessionStartMs(at('2026-12-20T22:03:00Z'))).toBe(at('2026-12-20T22:00:00Z'));
  });
  it('repart du lendemain de Noël', () => {
    // 25 décembre fermé (jour de New York) : réouverture le 26 à 0 h, soit 5 h UTC… un samedi en 2026.
    // En 2025, le 26 est un vendredi : la séance reprend à 0 h, heure de New York.
    expect(sessionStartMs(at('2025-12-26T12:00:00Z'))).toBe(at('2025-12-26T05:00:00Z'));
  });
});

describe('freshness', () => {
  const now = at('2026-12-16T10:00:00Z');
  it('est frais sous 30 minutes en semaine', () => {
    expect(freshness(now - 2 * 60_000, now).state).toBe('fresh');
    expect(freshness(now - STALE_AFTER_MS, now).state).toBe('fresh');
  });
  it('alerte au-delà de 30 minutes en semaine', () => {
    expect(freshness(now - STALE_AFTER_MS - 1, now).state).toBe('stale');
  });
  it("n'alerte jamais le week-end, même avec un taux de vendredi", () => {
    const saturday = at('2026-12-19T12:00:00Z');
    expect(freshness(at('2026-12-18T21:59:00Z'), saturday).state).toBe('market-closed');
  });
  it("ne compte pas le week-end dans l'âge à la réouverture", () => {
    const fridayClose = at('2026-12-18T21:59:00Z');
    expect(freshness(fridayClose, at('2026-12-20T22:20:00Z')).state).toBe('fresh');
    expect(freshness(fridayClose, at('2026-12-20T22:31:00Z')).state).toBe('stale');
  });
});
