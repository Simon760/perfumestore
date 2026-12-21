/** Mise en forme de l'heure du taux. `timeZone` vide = fuseau du navigateur. */

function fmt(options: Intl.DateTimeFormatOptions, timeZone?: string) {
  return new Intl.DateTimeFormat('fr-FR', { ...options, timeZone });
}

function dayKey(ms: number, timeZone?: string): string {
  return fmt({ year: 'numeric', month: '2-digit', day: '2-digit' }, timeZone).format(ms);
}

export function formatClock(ms: number, timeZone?: string): string {
  return fmt({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, timeZone).format(ms);
}

/** « à 14:32 » le jour même, sinon « ven. 18/12 à 22:59 ». */
export function formatRateTime(asOfMs: number, nowMs: number, timeZone?: string): string {
  const clock = formatClock(asOfMs, timeZone);
  if (dayKey(asOfMs, timeZone) === dayKey(nowMs, timeZone)) return `à ${clock}`;
  const day = fmt({ weekday: 'short', day: '2-digit', month: '2-digit' }, timeZone).format(asOfMs);
  return `${day} à ${clock}`;
}

/** La mention affichée sur le catalogue et le panier. */
export function rateMention(asOfMs: number, nowMs: number, timeZone?: string): string {
  return `Prix indexés sur le taux EUR/AED, mis à jour ${formatRateTime(asOfMs, nowMs, timeZone)}`;
}

/** « 19/12/2026 à 14:32 (UTC+1) », sans ambiguïté entre deux fuseaux. */
export function formatFullTimestamp(ms: number, timeZone?: string): string {
  const date = fmt({ day: '2-digit', month: '2-digit', year: 'numeric' }, timeZone).format(ms);
  const offset =
    new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'shortOffset' })
      .formatToParts(ms)
      .find((p) => p.type === 'timeZoneName')
      ?.value.replace('GMT', 'UTC')
      .replace(/^UTC[+-]0$/, 'UTC') ?? 'UTC';
  return `${date} à ${formatClock(ms, timeZone)} (${offset})`;
}

/** « il y a 12 min », « il y a 3 h », « il y a 2 j ». */
export function formatAge(ageMs: number): string {
  const minutes = Math.floor(ageMs / 60_000);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `il y a ${hours} h`;
  return `il y a ${Math.floor(hours / 24)} j`;
}
