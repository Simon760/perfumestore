/**
 * Horaires du marché des changes et fraîcheur du taux.
 * Le marché ouvre le dimanche à 17 h (New York) et ferme le vendredi à 17 h.
 * Il est aussi fermé le 25 décembre et le 1er janvier.
 */

const NY = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  weekday: 'short',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  hourCycle: 'h23',
});

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const CLOSE_HOUR = 17;

function newYorkParts(ms: number) {
  const parts: Record<string, string> = {};
  for (const p of NY.formatToParts(new Date(ms))) parts[p.type] = p.value;
  return {
    weekday: WEEKDAYS.indexOf(parts.weekday),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
  };
}

export function isForexMarketOpen(at: Date | number): boolean {
  const { weekday, month, day, hour } = newYorkParts(typeof at === 'number' ? at : at.getTime());
  if (weekday === 6) return false;
  if (weekday === 0) return hour >= CLOSE_HOUR;
  if (weekday === 5 && hour >= CLOSE_HOUR) return false;
  if ((month === 12 && day === 25) || (month === 1 && day === 1)) return false;
  return true;
}

const MINUTE = 60_000;
const STEP = 15 * MINUTE;

/** Début de la séance en cours (le marché doit être ouvert à `nowMs`). */
export function sessionStartMs(nowMs: number): number {
  let open = nowMs;
  // Recule par pas de 15 min jusqu'à trouver le marché fermé, puis affine à la minute.
  for (let i = 0; i < 7 * 24 * 4; i++) {
    const before = open - STEP;
    if (!isForexMarketOpen(before)) {
      let t = open;
      while (t - MINUTE > before && isForexMarketOpen(t - MINUTE)) t -= MINUTE;
      return t - (t % MINUTE);
    }
    open = before;
  }
  return open;
}

/** Au-delà, en semaine, le taux est considéré comme trop ancien. */
export const STALE_AFTER_MS = 30 * MINUTE;

export type Freshness =
  | { state: 'market-closed'; ageMs: number }
  | { state: 'fresh' | 'stale'; ageMs: number; openAgeMs: number };

/**
 * Fraîcheur d'un taux daté de `asOfMs`.
 * Marché fermé : pas d'alerte, le taux ne bouge pas.
 * Marché ouvert : on compte le temps écoulé depuis la cotation, sans compter
 * la fermeture (un taux du vendredi soir n'est pas « vieux » le dimanche à l'ouverture).
 */
export function freshness(asOfMs: number, now: Date | number): Freshness {
  const nowMs = typeof now === 'number' ? now : now.getTime();
  const ageMs = Math.max(0, nowMs - asOfMs);
  if (!isForexMarketOpen(nowMs)) return { state: 'market-closed', ageMs };
  const openAgeMs = Math.max(0, nowMs - Math.max(asOfMs, sessionStartMs(nowMs)));
  return { state: openAgeMs > STALE_AFTER_MS ? 'stale' : 'fresh', ageMs, openAgeMs };
}
