/**
 * Vérifie les deux sources depuis votre poste, sans rien écrire :
 *   TWELVE_DATA_API_KEY=ma_cle npm --prefix functions run fx:check
 */
import { fetchFrankfurterPeg, fetchTwelveData, httpGet } from './providers';

async function main() {
  const get = httpGet();
  const now = Date.now();
  const key = (process.env.TWELVE_DATA_API_KEY ?? '').trim();
  const checks: [string, () => Promise<{ rate: number; asOfMs: number }>][] = [
    ['Twelve Data EUR/AED', () => (key ? fetchTwelveData(get, key, now) : Promise.reject(new Error('TWELVE_DATA_API_KEY absente')))],
    ['Frankfurter EUR/USD × 3,6725', () => fetchFrankfurterPeg(get, now)],
  ];
  let failed = false;
  for (const [label, run] of checks) {
    try {
      const quote = await run();
      console.log(`OK    ${label} : ${quote.rate} (cotation du ${new Date(quote.asOfMs).toISOString()})`);
    } catch (err) {
      failed = true;
      console.log(`ÉCHEC ${label} : ${(err as Error).message}`);
    }
  }
  process.exit(failed ? 1 : 0);
}

void main();
