import { eurToCents, formatEur, formatPct, margin } from '@shared/pricing';
import { useRef } from 'react';
import { RateMention } from '../components/RateMention';
import { useCart } from '../data/cart';
import type { Product } from '../data/products';
import { useStorefront } from '../data/storefront';
import { useCatalogue } from '../data/useCatalogue';

export default function Catalogue() {
  const { products, failed } = useCatalogue();
  const { storefront, isReseller } = useStorefront();
  // Quand les prix sont publiés, un produit qui n'en a pas encore n'est pas proposé.
  const shown = products?.filter((p) => !storefront || p.id in storefront.prices);
  return (
    <>
      <div className="page-head">
        <h1>Catalogue</h1>
        {isReseller && <p className="tag">Tarifs revendeur</p>}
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

function ProductCard({ product }: { product: Product }) {
  const { storefront, isReseller } = useStorefront();
  const { add, setQty, quantities } = useCart();
  const addButton = useRef<HTMLButtonElement>(null);
  const entry = storefront?.prices[product.id];
  const price = entry ? entry.priceEur * 100 : null;
  const resale = entry?.resaleEur ? eurToCents(entry.resaleEur) : null;
  const gain = price !== null && resale !== null ? margin(resale, price) : null;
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
          <dt>{isReseller ? 'Votre prix revendeur' : 'Notre prix'}</dt>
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

      {resale !== null && (
        <dl className="resale" data-testid="resale">
          <div>
            <dt>Revente conseillée</dt>
            <dd>{formatEur(resale)}</dd>
          </div>
          {gain && (
            <div className="gain">
              <dt>Votre marge</dt>
              <dd data-testid="margin">
                {formatEur(gain.amount)} <span>({formatPct(gain.ratio)})</span>
              </dd>
            </div>
          )}
        </dl>
      )}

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
