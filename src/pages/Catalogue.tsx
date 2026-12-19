import { eurToCents, formatEur, formatPct, margin } from '@shared/pricing';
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
  const { add, quantities } = useCart();
  const entry = storefront?.prices[product.id];
  const price = entry ? entry.priceEur * 100 : null;
  const resale = entry?.resaleEur ? eurToCents(entry.resaleEur) : null;
  const gain = price !== null && resale !== null ? margin(resale, price) : null;
  const inCart = quantities[product.id] ?? 0;

  return (
    <article className="card" data-testid="product">
      <p className="card-brand">{product.brand}</p>
      <h2>
        {product.name}
        {product.sizeMl ? <span className="size"> {product.sizeMl} ml</span> : null}
      </h2>
      <p className="price" data-testid="price">
        {formatEur(price)}
      </p>
      <dl className="facts">
        {isReseller && <dt className="sr-only">Type de prix</dt>}
        {isReseller && <dd className="muted">Votre prix revendeur</dd>}
        {product.retailEur !== null && (
          <>
            <dt>Prix boutique officiel</dt>
            <dd>{formatEur(eurToCents(product.retailEur))}</dd>
          </>
        )}
        {resale !== null && (
          <>
            <dt>Revente conseillée</dt>
            <dd>{formatEur(resale)}</dd>
          </>
        )}
        {gain && (
          <>
            <dt>Votre marge</dt>
            <dd data-testid="margin">
              {formatEur(gain.amount)} <span className="muted">({formatPct(gain.ratio)})</span>
            </dd>
          </>
        )}
      </dl>
      <button type="button" onClick={() => add(product.id)} disabled={price === null}>
        {inCart > 0 ? `Dans le panier (${inCart}) · ajouter` : 'Ajouter au panier'}
      </button>
    </article>
  );
}
