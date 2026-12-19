/** Types et constantes du taux EUR/AED, partagés entre le site et la tâche serveur. */

export const FX_PAIR = 'EUR/AED' as const;

/** L'AED est arrimé au dollar : 1 USD = 3,6725 AED. */
export const AED_PER_USD_PEG = 3.6725;

export type FxSourceId = 'twelvedata' | 'frankfurter-peg';

export const FX_SOURCE_LABELS: Record<FxSourceId, string> = {
  twelvedata: 'Twelve Data',
  'frankfurter-peg': 'taux de référence BCE (EUR/USD × 3,6725)',
};

/** Les sources qui ne publient qu'un taux de référence par jour ouvré. */
export const DAILY_SOURCES: readonly FxSourceId[] = ['frankfurter-peg'];

export interface FxRate {
  pair: typeof FX_PAIR;
  /** AED pour 1 EUR, taux de marché brut (sans marge de sécurité). */
  rate: number;
  /** Horodatage de la cotation, tel que donné par la source. */
  asOfMs: number;
  /** Dernière récupération réussie par le serveur. */
  fetchedAtMs: number;
  source: FxSourceId;
  /** EUR/USD utilisé quand le taux vient du calcul de secours, sinon null. */
  derivedFromEurUsd: number | null;
  /** Dernière tentative, réussie ou non. */
  lastAttemptMs: number;
  /** Renseigné quand la dernière tentative a échoué sur toutes les sources. */
  lastError: string | null;
  /** Erreur de la source principale quand c'est le secours qui a servi. */
  primaryError: string | null;
  consecutiveFailures: number;
}

export type Rounding = 'cent' | 'euro';

export interface ShopSettings {
  /** Marge de sécurité sur le taux, en %. */
  marginPct: number;
  rounding: Rounding;
  /** Intervalle de mise à jour du taux, en minutes. */
  fxIntervalMinutes: number;
  /** Numéro WhatsApp qui reçoit les commandes, au format international. */
  whatsappNumber: string;
}

export const FX_INTERVAL_CHOICES = [1, 2, 5, 10, 15, 30, 60] as const;
export const MAX_MARGIN_PCT = 20;

export const DEFAULT_SETTINGS: ShopSettings = {
  marginPct: 0,
  rounding: 'cent',
  fxIntervalMinutes: 2,
  whatsappNumber: '',
};

/** Remet des réglages lus en base dans les bornes admises. */
export function normalizeSettings(raw: unknown): ShopSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const margin = Number(r.marginPct);
  const interval = Number(r.fxIntervalMinutes);
  return {
    marginPct: Number.isFinite(margin) ? Math.min(MAX_MARGIN_PCT, Math.max(0, margin)) : DEFAULT_SETTINGS.marginPct,
    rounding: r.rounding === 'euro' ? 'euro' : 'cent',
    fxIntervalMinutes: (FX_INTERVAL_CHOICES as readonly number[]).includes(interval)
      ? interval
      : DEFAULT_SETTINGS.fxIntervalMinutes,
    whatsappNumber: typeof r.whatsappNumber === 'string' ? r.whatsappNumber : '',
  };
}

/**
 * Taux appliqué aux prix : le taux de marché diminué de la marge de sécurité.
 * Moins d'AED par euro, donc des prix en euros un peu plus hauts, ce qui couvre
 * les frais de conversion.
 */
export function appliedRate(marketRate: number, marginPct: number): number {
  return marketRate * (1 - marginPct / 100);
}
