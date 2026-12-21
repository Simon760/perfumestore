/** Sources du taux. Chacune rend une cotation EUR/AED ou lève une erreur lisible. */
import { AED_PER_USD_PEG, type FxSourceId } from './fx';

export interface Quote {
  /** AED pour 1 EUR. */
  rate: number;
  asOfMs: number;
  source: FxSourceId;
  /** EUR/USD d'origine quand le taux est calculé par l'arrimage au dollar. */
  eurUsd: number | null;
}

export interface HttpResult {
  status: number;
  /** Corps JSON décodé, ou null s'il n'est pas du JSON. */
  body: unknown;
}

export type HttpGet = (url: string) => Promise<HttpResult>;

export const TWELVE_DATA_URL = 'https://api.twelvedata.com';
export const FRANKFURTER_URL = 'https://api.frankfurter.dev';

/** EUR/USD a évolué entre 0,82 et 1,60 depuis 1999 ; hors de ces bornes larges, la donnée est fausse. */
export function isPlausibleEurAed(rate: number): boolean {
  return Number.isFinite(rate) && rate > 0.5 * AED_PER_USD_PEG && rate < 2.5 * AED_PER_USD_PEG;
}

/**
 * GET avec délai maximal. Ne met jamais l'URL (donc la clé) dans un message d'erreur.
 * Marche dans le navigateur comme sous Node.
 */
export function httpGet(timeoutMs = 8000): HttpGet {
  return async (url) => {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), timeoutMs);
    try {
      let response: Response;
      let text: string;
      try {
        response = await fetch(url, { headers: { accept: 'application/json' }, signal: abort.signal });
        text = await response.text();
      } catch (err) {
        const e = err as { name?: string; cause?: { code?: string } };
        if (abort.signal.aborted || e.name === 'TimeoutError' || e.name === 'AbortError') {
          throw new Error(`pas de réponse en ${Math.round(timeoutMs / 1000)} s`);
        }
        throw new Error(`service injoignable${e.cause?.code ? ` (${e.cause.code})` : ''}`);
      }
      let body: unknown = null;
      try {
        body = JSON.parse(text);
      } catch {
        // corps non JSON : body reste null
      }
      return { status: response.status, body };
    } finally {
      clearTimeout(timer);
    }
  };
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function clean(message: unknown, secret?: string): string {
  let text = typeof message === 'string' ? message : '';
  if (secret) text = text.split(secret).join('***');
  return text.replace(/\s+/g, ' ').trim().slice(0, 200);
}

/**
 * Twelve Data, paire EUR/AED, point d'accès `exchange_rate` (1 crédit par appel).
 * Réponse attendue : { symbol, rate, timestamp } avec timestamp en secondes Unix.
 * En erreur : { code, message, status: "error" }, parfois avec un statut HTTP 200.
 */
export async function fetchTwelveData(
  get: HttpGet,
  apiKey: string,
  nowMs: number,
  baseUrl = TWELVE_DATA_URL,
): Promise<Quote> {
  const { status, body } = await get(
    `${baseUrl}/exchange_rate?symbol=EUR/AED&apikey=${encodeURIComponent(apiKey)}`,
  );
  const b = record(body);
  const code = typeof b.code === 'number' ? b.code : status;
  if (b.status === 'error' || code >= 400) {
    const detail = clean(b.message, apiKey);
    throw new Error(`Twelve Data a répondu ${code}${detail ? ` : ${detail}` : ''}`);
  }
  const rate = Number(b.rate);
  if (!isPlausibleEurAed(rate)) {
    throw new Error(`Twelve Data : taux absent ou incohérent (${clean(String(b.rate))})`);
  }
  const ts = Number(b.timestamp);
  const quoted = Number.isFinite(ts) && ts > 0 ? (ts < 1e12 ? ts * 1000 : ts) : nowMs;
  return { rate, asOfMs: Math.min(quoted, nowMs), source: 'twelvedata', eurUsd: null };
}

/** Instant UTC d'une heure pleine à Paris, à une date donnée (AAAA-MM-JJ). */
function parisHourToUtcMs(date: string, hour: number): number {
  const guess = Date.parse(`${date}T${String(hour).padStart(2, '0')}:00:00Z`);
  if (!Number.isFinite(guess)) return NaN;
  const parisHour = Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: 'numeric', hourCycle: 'h23' })
      .formatToParts(guess)
      .find((part) => part.type === 'hour')?.value,
  );
  return guess - (parisHour - hour) * 3_600_000;
}

/**
 * Secours : taux de référence EUR/USD de la Banque centrale européenne, lu chez
 * Frankfurter (sans clé), multiplié par 3,6725. Un taux par jour ouvré, publié
 * vers 16 h, heure de Paris.
 * Réponse de l'API v2 : { date, base, quote, rate }. En erreur : { status, message }.
 * L'ancienne API v1 ({ date, rates: { USD } }) sert de deuxième essai.
 */
export async function fetchFrankfurterPeg(
  get: HttpGet,
  nowMs: number,
  baseUrl = FRANKFURTER_URL,
): Promise<Quote> {
  const errors: string[] = [];
  for (const path of ['/v2/rate/EUR/USD?providers=ecb', '/v1/latest?base=EUR&symbols=USD']) {
    let result: HttpResult;
    try {
      result = await get(baseUrl + path);
    } catch (err) {
      errors.push((err as Error).message);
      continue;
    }
    const b = record(result.body);
    const eurUsd = Number(b.rate ?? record(b.rates).USD);
    if (result.status >= 400 || !Number.isFinite(eurUsd) || eurUsd <= 0) {
      errors.push(`réponse ${result.status}${b.message ? ` : ${clean(b.message)}` : ''}`);
      continue;
    }
    const rate = eurUsd * AED_PER_USD_PEG;
    if (!isPlausibleEurAed(rate)) {
      errors.push(`EUR/USD incohérent (${eurUsd})`);
      continue;
    }
    const published = typeof b.date === 'string' ? parisHourToUtcMs(b.date, 16) : NaN;
    return {
      rate: Math.round(rate * 1e6) / 1e6,
      asOfMs: Number.isFinite(published) ? Math.min(published, nowMs) : nowMs,
      source: 'frankfurter-peg',
      eurUsd,
    };
  }
  // L'erreur de la v2, l'API actuelle, est la plus parlante.
  throw new Error(`Frankfurter : ${errors[0]}`);
}
