/**
 * Forme du document Firestore `fx/current` et conversions.
 * Les dates y sont stockées en Timestamp Firestore, lisibles dans la console.
 */
import { FX_PAIR, FX_SOURCE_LABELS, type FxRate, type FxSourceId } from './fx';

export const FX_DOC_PATH = 'fx/current';
export const SETTINGS_DOC_PATH = 'settings/shop';
/** Clé Twelve Data : dans un document que seul l'admin peut lire, jamais dans le code du site. */
export const KEYS_DOC_PATH = 'private/keys';
export const TWELVE_DATA_KEY_FIELD = 'twelveData';

export function twelveDataKeyFromDoc(data: unknown): string {
  const value = (data as Record<string, unknown> | undefined)?.[TWELVE_DATA_KEY_FIELD];
  return typeof value === 'string' ? value.trim() : '';
}

function millis(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value && typeof (value as { toMillis?: unknown }).toMillis === 'function') {
    return (value as { toMillis(): number }).toMillis();
  }
  return null;
}

/** Lit un document `fx/current` ; null s'il est absent ou inutilisable. */
export function fxFromDoc(data: unknown): FxRate | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  const rate = Number(d.rate);
  const asOfMs = millis(d.asOf);
  if (!Number.isFinite(rate) || rate <= 0 || asOfMs === null) return null;
  const source = (d.source as FxSourceId) in FX_SOURCE_LABELS ? (d.source as FxSourceId) : 'twelvedata';
  return {
    pair: FX_PAIR,
    rate,
    asOfMs,
    fetchedAtMs: millis(d.fetchedAt) ?? asOfMs,
    source,
    derivedFromEurUsd: typeof d.derivedFromEurUsd === 'number' ? d.derivedFromEurUsd : null,
    lastAttemptMs: millis(d.lastAttemptAt) ?? asOfMs,
    lastError: typeof d.lastError === 'string' ? d.lastError : null,
    primaryError: typeof d.primaryError === 'string' ? d.primaryError : null,
    consecutiveFailures: Number(d.consecutiveFailures) || 0,
  };
}

/** Champs à écrire dans `fx/current`. `ts` fabrique un Timestamp du SDK utilisé. */
export function fxToDoc(rate: FxRate, ts: (ms: number) => unknown): Record<string, unknown> {
  return {
    pair: rate.pair,
    rate: rate.rate,
    asOf: ts(rate.asOfMs),
    fetchedAt: ts(rate.fetchedAtMs),
    source: rate.source,
    sourceLabel: FX_SOURCE_LABELS[rate.source],
    derivedFromEurUsd: rate.derivedFromEurUsd,
    lastAttemptAt: ts(rate.lastAttemptMs),
    lastError: rate.lastError,
    primaryError: rate.primaryError,
    consecutiveFailures: rate.consecutiveFailures,
  };
}
