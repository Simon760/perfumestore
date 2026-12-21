import { AED_PER_USD_PEG, DAILY_SOURCES, FX_SOURCE_LABELS } from '@shared/fx';
import { freshness } from '@shared/market';
import { formatRate } from '@shared/pricing';
import { formatAge, formatClock, formatRateTime } from '@shared/time';
import { usePricing } from '../data/pricing';

/** Bandeau du taux courant, toujours visible en haut de l'admin. */
export function RateBar() {
  const { fx, settings, rate, ready, nowMs, sync, publishFailed, accessRefused, refreshNow } = usePricing();

  if (!ready) return <div className="ratebar" aria-busy="true">Lecture du taux…</div>;
  // État du relevé en cours, pour les essais automatiques.
  const syncState = sync.running ? 'running' : sync.ranOnce ? 'done' : 'waiting';

  const refreshButton = (label: string) => (
    <button
      type="button"
      className="link refresh"
      onClick={refreshNow}
      disabled={sync.running}
      aria-label={`${label} le taux`}
      data-testid="refresh-rate"
    >
      {label}
    </button>
  );

  if (!fx || rate === null) {
    return (
      <div className="ratebar" data-testid="ratebar" data-sync={syncState}>
        {sync.ranOnce && !sync.running && sync.error ? (
          <p className="alert" role="alert" data-testid="no-rate">
            Le taux n'a pas pu être récupéré, les prix en euros ne peuvent pas s'afficher. Détail : {sync.error}.
            Nouvel essai dans une minute. {refreshButton('Réessayer')}
          </p>
        ) : (
          <p aria-busy="true" data-testid="no-rate">
            Récupération du taux EUR/AED…
          </p>
        )}
      </div>
    );
  }

  const fresh = freshness(fx.asOfMs, nowMs);
  // À l'ouverture, un taux ancien est d'abord relevé : pas d'alerte tant que ce premier relevé n'a pas répondu.
  const pending = fresh.state === 'stale' && (!sync.ranOnce || sync.running);
  const stale = fresh.state === 'stale' && !pending;
  const onFallback = DAILY_SOURCES.includes(fx.source);
  const number = (n: number) => String(n).replace('.', ',');

  return (
    <div className="ratebar" data-testid="ratebar" data-sync={syncState}>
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
          <dd>
            <span className={`pill ${pending ? 'pending' : fresh.state}`} data-testid="rate-status">
              {pending && 'Actualisation…'}
              {fresh.state === 'fresh' && 'À jour'}
              {stale && 'Plus de 30 min'}
              {fresh.state === 'market-closed' && 'Marché fermé'}
            </span>
            {refreshButton('Actualiser')}
          </dd>
        </div>
      </dl>

      {stale && (
        <p className="alert" role="alert" data-testid="stale-alert">
          Le taux a plus de 30 minutes ({formatAge(fresh.ageMs)}). Le site continue d'afficher les prix avec ce
          dernier taux connu.
        </p>
      )}
      {fresh.state === 'market-closed' && (
        <p className="note closed-note">Le marché des changes est fermé : le taux ne bouge pas, c'est normal.</p>
      )}
      {fx.lastError && !pending && (
        <p className={stale ? 'alert' : 'note'} data-testid="rate-error">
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
      {publishFailed && !accessRefused && (
        <p className="alert" role="alert" data-testid="publish-error">
          Les prix en euros n'ont pas pu être publiés sur la boutique. Vérifiez la connexion de cet appareil.
        </p>
      )}
      {accessRefused && (
        <p className="alert" role="alert" data-testid="rules-error">
          La base de données refuse une partie des prix : ses règles de sécurité ne sont pas à jour. Collez les
          nouvelles règles Firestore sur le site Firebase, puis rechargez cette page.
        </p>
      )}
    </div>
  );
}
