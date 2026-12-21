import { eurToCents, formatEur, formatPct, margin } from '@shared/pricing';
import { useRef } from 'react';
import { AudienceTag } from '../components/AudienceTag';
import { RateMention } from '../components/RateMention';
import { useCart } from '../data/cart';
import type { Product } from '../data/products';
import { useStorefront } from '../data/storefront';
import { useCatalogue } from '../data/useCatalogue';
import type { Audience } from '@shared/storefront';

export default function Catalogue() {
  const { products, failed } = useCatalogue();
  const { storefront } = useStorefront();
  // Quand les prix sont publiés, un produit qui n'en a pas encore n'est pas proposé.
  const shown = products?.filter((p) => !storefront || p.id in storefront.prices);
  return (
    <>
      <div className="page-head">
        <h1>Catalogue</h1>
        <AudienceTag />
      </div>
      <RateMention />
      {failed && <p role="alert">Le catalogue n'a pas pu être chargé. Rechargez la page dans un instant.</p>}
      {shown?.length === 0 && <p>Aucun parfum au catalogue pour le moment.</p>}
      <ul className="grid">
        {shown?.map((p) => (
          <li key={p.id}>
            <ProductCard product={p} />
          </li>
        ))}
      </ul>
    </>
  );
}

const PRICE_LABELS: Record<Audience, string> = {
  public: 'Notre prix',
  reseller: 'Votre prix revendeur',
  wholesaler: 'Votre prix grossiste',
};

/** Un prix auquel le client peut revendre, avec la marge qu'il y gagne. */
interface Outlet {
  id: 'reseller' | 'resale';
  label: string;
  cents: number;
}

function ProductCard({ product }: { product: Product }) {
  const { storefront, audience } = useStorefront();
  const { add, setQty, quantities } = useCart();
  const addButton = useRef<HTMLButtonElement>(null);
  const entry = storefront?.prices[product.id];
  const price = entry ? entry.priceEur * 100 : null;
  // Ce que le client peut en tirer : un grossiste revend à ses revendeurs, tous deux au client final.
  const outlets: Outlet[] = [];
  if (entry?.resellerEur) outlets.push({ id: 'reseller', label: 'Prix revendeur', cents: entry.resellerEur * 100 });
  if (entry?.resaleEur) outlets.push({ id: 'resale', label: 'Revente conseillée', cents: eurToCents(entry.resaleEur) });
  const inCart = quantities[product.id] ?? 0;

  const removeOne = () => {
    // Au dernier exemplaire le bouton « − » disparaît : le clavier reste sur la fiche.
    if (inCart === 1) addButton.current?.focus();
    setQty(product.id, inCart - 1);
  };

  return (
    <article className="card" data-testid="product">
      <p className="card-brand">{product.brand}</p>
      <h2>
        {product.name}
        {product.sizeMl ? <span className="size"> {product.sizeMl} ml</span> : null}
      </h2>

      <dl className="price-block">
        <div className="price-main">
          <dt>{PRICE_LABELS[audience]}</dt>
          <dd className="price" data-testid="price">
            {formatEur(price)}
          </dd>
        </div>
        {product.retailEur !== null && (
          <div className="price-ref">
            <dt>Prix boutique officiel</dt>
            <dd>{formatEur(eurToCents(product.retailEur))}</dd>
          </div>
        )}
      </dl>

      {price !== null &&
        outlets.map((outlet) => {
          const gain = margin(outlet.cents, price);
          return (
            <dl className="resale" data-testid={outlet.id === 'resale' ? 'resale' : 'resale-reseller'} key={outlet.id}>
              <div>
                <dt>{outlet.label}</dt>
                <dd>{formatEur(outlet.cents)}</dd>
              </div>
              <div className="gain">
                <dt>Votre marge</dt>
                <dd data-testid={outlet.id === 'resale' ? 'margin' : 'margin-reseller'}>
                  {formatEur(gain.amount)} <span>({formatPct(gain.ratio)})</span>
                </dd>
              </div>
            </dl>
          );
        })}

      <div className="buy">
        {inCart > 0 && (
          <button type="button" className="step" aria-label={`Retirer un ${product.name} du panier`} onClick={removeOne}>
            −
          </button>
        )}
        {inCart > 0 && (
          <p className="in-cart-count" role="status">
            <strong>{inCart}</strong> dans le panier
          </p>
        )}
        {/* Toujours le même bouton : il devient « + » une fois le parfum au panier, sans perdre le focus. */}
        <button
          ref={addButton}
          type="button"
          className={inCart > 0 ? 'step' : undefined}
          aria-label={inCart > 0 ? `Ajouter un ${product.name} au panier` : undefined}
          onClick={() => add(product.id)}
          disabled={price === null}
        >
          {inCart > 0 ? '+' : 'Ajouter au panier'}
        </button>
      </div>
    </article>
  );
}
