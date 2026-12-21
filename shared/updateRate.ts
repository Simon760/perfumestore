/**
 * Une passe de mise à jour du taux : décide s'il faut interroger, interroge, enregistre.
 * Elle tourne dans le navigateur de l'admin, tant que son tableau de bord est ouvert.
 */
import { FX_PAIR, type FxRate, type FxSourceId, type ShopSettings } from './fx';
import { isForexMarketOpen } from './market';
import {
  FRANKFURTER_URL,
  TWELVE_DATA_URL,
  fetchFrankfurterPeg,
  fetchTwelveData,
  httpGet,
  type HttpGet,
  type Quote,
} from './providers';

export interface FxStore {
  loadRate(): Promise<FxRate | null>;
  loadSettings(): Promise<ShopSettings>;
  /** Enregistre un nouveau taux. */
  saveRate(rate: FxRate): Promise<void>;
  /** Note un échec sans toucher au dernier taux connu. */
  saveFailure(failure: { lastAttemptMs: number; lastError: string; consecutiveFailures: number }): Promise<void>;
}

export interface Provider {
  id: FxSourceId;
  fetch(nowMs: number): Promise<Quote>;
  /**
   * Pour une source qui ne publie qu'un taux par jour : durée pendant laquelle
   * sa dernière valeur enregistrée est reprise sans la réinterroger.
   */
  reuseForMs?: number;
}

export type UpdateResult =
  | { outcome: 'skipped' }
  | { outcome: 'updated'; rate: FxRate }
  | { outcome: 'failed'; error: string };

const MINUTE = 60_000;
/** Marché fermé : le taux ne bouge pas, une vérification par heure suffit. */
export const CLOSED_MARKET_INTERVAL_MIN = 60;
/** Le tableau de bord repasse chaque minute, à quelques secondes près. */
const SCHEDULER_TOLERANCE_MS = 20_000;
/** Un écart plus grand que 5 % avec le dernier taux doit être confirmé par une autre source. */
export const MAX_UNCONFIRMED_JUMP = 0.05;
const CONFIRMATION_TOLERANCE = 0.01;
const JUMP_CHECK_WINDOW_MS = 7 * 24 * 60 * MINUTE;

function gap(a: number, b: number): number {
  return Math.abs(a / b - 1);
}

/**
 * Les deux sources, dans l'ordre : Twelve Data quand une clé est renseignée,
 * puis le secours sans clé.
 */
export function standardProviders(options: {
  apiKey: string;
  get?: HttpGet;
  twelveDataUrl?: string;
  frankfurterUrl?: string;
}): Provider[] {
  const get = options.get ?? httpGet();
  const apiKey = options.apiKey.trim();
  const configured = apiKey !== '' && apiKey.toLowerCase() !== 'none';
  return [
    {
      id: 'twelvedata',
      fetch: (nowMs) =>
        configured
          ? fetchTwelveData(get, apiKey, nowMs, options.twelveDataUrl ?? TWELVE_DATA_URL)
          : Promise.reject(new Error('clé Twelve Data non renseignée')),
    },
    {
      id: 'frankfurter-peg',
      fetch: (nowMs) => fetchFrankfurterPeg(get, nowMs, options.frankfurterUrl ?? FRANKFURTER_URL),
      // Un taux par jour ouvré : inutile de solliciter ce service gratuit plus de deux fois par heure.
      reuseForMs: 30 * 60_000,
    },
  ];
}

export async function runFxUpdate(deps: {
  nowMs: number;
  store: FxStore;
  providers: Provider[];
  /** Demande expresse (bouton « Actualiser ») : interroge sans attendre l'intervalle. */
  force?: boolean;
  log?: (message: string) => void;
}): Promise<UpdateResult> {
  const { nowMs, store, providers } = deps;
  const force = deps.force === true;
  const log = deps.log ?? (() => {});
  const [previous, settings] = await Promise.all([store.loadRate(), store.loadSettings()]);

  const intervalMin = isForexMarketOpen(nowMs)
    ? settings.fxIntervalMinutes
    : Math.max(settings.fxIntervalMinutes, CLOSED_MARKET_INTERVAL_MIN);
  const lastSucceeded = previous !== null && previous.lastError === null;
  if (!force && lastSucceeded && nowMs - previous.lastAttemptMs < intervalMin * MINUTE - SCHEDULER_TOLERANCE_MS) {
    return { outcome: 'skipped' };
  }

  const checkJump = previous !== null && nowMs - previous.asOfMs < JUMP_CHECK_WINDOW_MS;
  const errors: string[] = [];
  let unconfirmed: Quote | null = null;
  let accepted: Quote | null = null;
  let reused = false;

  for (const provider of providers) {
    if (
      !force &&
      previous?.source === provider.id &&
      provider.reuseForMs !== undefined &&
      nowMs - previous.fetchedAtMs < provider.reuseForMs
    ) {
      accepted = {
        rate: previous.rate,
        asOfMs: previous.asOfMs,
        source: provider.id,
        eurUsd: previous.derivedFromEurUsd,
      };
      reused = true;
      break;
    }
    let quote: Quote;
    try {
      quote = await provider.fetch(nowMs);
    } catch (err) {
      errors.push((err as Error).message);
      log(`Source ${provider.id} en échec : ${(err as Error).message}`);
      continue;
    }
    if (unconfirmed && gap(quote.rate, unconfirmed.rate) <= CONFIRMATION_TOLERANCE) {
      accepted = unconfirmed;
      break;
    }
    if (checkJump && gap(quote.rate, previous!.rate) > MAX_UNCONFIRMED_JUMP) {
      const pct = (gap(quote.rate, previous!.rate) * 100).toFixed(1);
      errors.push(`${provider.id} : écart de ${pct} % avec le dernier taux, non confirmé`);
      log(`Source ${provider.id} : ${quote.rate} s'écarte de ${pct} % du dernier taux ${previous!.rate}`);
      unconfirmed ??= quote;
      continue;
    }
    accepted = quote;
    break;
  }

  if (!accepted) {
    const error = errors.join(' | ') || 'aucune source configurée';
    await store.saveFailure({
      lastAttemptMs: nowMs,
      lastError: error,
      consecutiveFailures: (previous?.consecutiveFailures ?? 0) + 1,
    });
    return { outcome: 'failed', error };
  }

  const rate: FxRate = {
    pair: FX_PAIR,
    rate: accepted.rate,
    asOfMs: accepted.asOfMs,
    fetchedAtMs: reused ? previous!.fetchedAtMs : nowMs,
    source: accepted.source,
    derivedFromEurUsd: accepted.eurUsd,
    lastAttemptMs: nowMs,
    lastError: null,
    // Renseigné quand la source principale n'a pas servi.
    primaryError: accepted.source === providers[0].id ? null : (errors[0] ?? null),
    consecutiveFailures: 0,
  };
  await store.saveRate(rate);
  return { outcome: 'updated', rate };
}
