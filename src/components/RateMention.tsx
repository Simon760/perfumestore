import { rateMention } from '@shared/time';
import { useStorefront } from '../data/storefront';

/** Mention discrète du taux, sur le catalogue et le panier. */
export function RateMention() {
  const { storefront, ready, nowMs } = useStorefront();
  // La ligne garde sa hauteur pendant le chargement : rien ne saute à l'affichage.
  if (!ready) return <p className="rate-mention" aria-hidden="true">&nbsp;</p>;
  if (!storefront) {
    return (
      <p className="rate-mention" role="status">
        Prix momentanément indisponibles : le taux de change n'a pas pu être lu.
      </p>
    );
  }
  return (
    <details className="rate-mention">
      <summary data-testid="rate-mention">{rateMention(storefront.asOfMs, nowMs)}</summary>
      <p>
        Nos prix suivent le cours de l'euro face au dirham des Émirats (AED). Ils se mettent à jour tout seuls,
        sans recharger la page, et peuvent donc varier légèrement d'une minute à l'autre. Prix indicatifs,
        confirmés à la commande.{storefront.sourceLabel ? ` Source du taux : ${storefront.sourceLabel}.` : ''}
      </p>
    </details>
  );
}
