import { FX_SOURCE_LABELS } from '@shared/fx';
import { rateMention } from '@shared/time';
import { usePricing } from '../data/pricing';

/** Mention discrète du taux, sur le catalogue et le panier. */
export function RateMention() {
  const { fx, ready, nowMs } = usePricing();
  // La ligne garde sa hauteur pendant le chargement : rien ne saute à l'affichage.
  if (!ready) return <p className="rate-mention" aria-hidden="true">&nbsp;</p>;
  if (!fx) {
    return (
      <p className="rate-mention" role="status">
        Prix momentanément indisponibles : le taux de change n'a pas pu être lu.
      </p>
    );
  }
  return (
    <details className="rate-mention">
      <summary data-testid="rate-mention">{rateMention(fx.asOfMs, nowMs)}</summary>
      <p>
        Nos prix suivent le cours de l'euro face au dirham des Émirats (AED). Ils se mettent à jour tout seuls,
        sans recharger la page, et peuvent donc varier légèrement d'une minute à l'autre. Prix indicatifs,
        confirmés à la commande. Source du taux : {FX_SOURCE_LABELS[fx.source]}.
      </p>
    </details>
  );
}
