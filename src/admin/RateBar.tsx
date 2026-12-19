import { AED_PER_USD_PEG, DAILY_SOURCES, FX_SOURCE_LABELS } from '@shared/fx';
import { freshness } from '@shared/market';
import { formatRate } from '@shared/pricing';
import { formatAge, formatClock, formatRateTime } from '@shared/time';
import { usePricing } from '../data/pricing';

/** Bandeau du taux courant, toujours visible en haut de l'admin. */
export function RateBar() {
  const { fx, settings, rate, ready, nowMs } = usePricing();

  if (!ready) return <div className="ratebar" aria-busy="true">Lecture du taux…</div>;
  if (!fx || rate === null) {
    return (
      <div className="ratebar">
        <p className="alert" role="alert">
          Aucun taux enregistré. La tâche serveur n'a pas encore tourné : les prix en euros ne peuvent pas s'afficher.
        </p>
      </div>
    );
  }

  const fresh = freshness(fx.asOfMs, nowMs);
  const onFallback = DAILY_SOURCES.includes(fx.source);
  const number = (n: number) => String(n).replace('.', ',');

  return (
    <div className="ratebar" data-testid="ratebar">
      <dl className="ratebar-main">
        <div className="rate-stat">
          <dt>Taux du marché</dt>
          <dd>
            1 € = <strong data-testid="market-rate">{formatRate(fx.rate)}</strong> AED
          </dd>
        </div>
        <div className="rate-stat applied">
          <dt>Taux appliqué aux prix</dt>
          <dd>
            1 € = <strong data-testid="applied-rate">{formatRate(rate)}</strong> AED{' '}
            <span className="muted rate-margin">
              {settings.marginPct > 0 ? `marge de sécurité ${number(settings.marginPct)} % comprise` : 'sans marge de sécurité'}
            </span>
          </dd>
        </div>
        <div className="rate-stat rate-source">
          <dt>Dernier relevé</dt>
          <dd>
            {formatRateTime(fx.asOfMs, nowMs)} <span className="muted rate-age">({formatAge(fresh.ageMs)})</span>
            <span className="muted"> · {FX_SOURCE_LABELS[fx.source]}</span>
          </dd>
        </div>
        <div className="rate-state">
          <dt className="sr-only">État du taux</dt>
          <dd className={`pill ${fresh.state}`} data-testid="rate-status">
            {fresh.state === 'fresh' && 'À jour'}
            {fresh.state === 'stale' && 'Plus de 30 min'}
            {fresh.state === 'market-closed' && 'Marché fermé'}
          </dd>
        </div>
      </dl>

      {fresh.state === 'stale' && (
        <p className="alert" role="alert" data-testid="stale-alert">
          Le taux a plus de 30 minutes ({formatAge(fresh.ageMs)}). Le site continue d'afficher les prix avec ce
          dernier taux connu.
        </p>
      )}
      {fresh.state === 'market-closed' && (
        <p className="note closed-note">Le marché des changes est fermé : le taux ne bouge pas, c'est normal.</p>
      )}
      {fx.lastError && (
        <p className={fresh.state === 'stale' ? 'alert' : 'note'}>
          Dernière tentative à {formatClock(fx.lastAttemptMs)} en échec
          {fx.consecutiveFailures > 1 ? ` (${fx.consecutiveFailures} de suite)` : ''} : {fx.lastError}
        </p>
      )}
      {onFallback && (
        <p className="note" data-testid="fallback-note">
          Taux de secours : EUR/USD {fx.derivedFromEurUsd ? number(fx.derivedFromEurUsd) : ''} ×{' '}
          {number(AED_PER_USD_PEG)}, le taux de référence de la BCE, publié une fois par jour ouvré.
          {fx.primaryError ? ` Twelve Data n'a pas servi : ${fx.primaryError.replace(/\.$/, '')}.` : ''}
        </p>
      )}
    </div>
  );
}
