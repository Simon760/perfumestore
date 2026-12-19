import { eurToCents, formatEur, formatPct, margin } from '@shared/pricing';
import { RateMention } from '../components/RateMention';
import { useCart } from '../data/cart';
import { usePricing } from '../data/pricing';
import type { Product } from '../data/products';
import { clientUnitAed, useCatalogue } from '../data/useCatalogue';

export default function Catalogue() {
  const { products, failed, isReseller } = useCatalogue();
  return (
    <>
      <div className="page-head">
        <h1>Catalogue</h1>
        {isReseller && <p className="tag">Tarifs revendeur</p>}
      </div>
      <RateMention />
      {failed && <p role="alert">Le catalogue n'a pas pu être chargé. Rechargez la page dans un instant.</p>}
      {products?.length === 0 && <p>Aucun parfum au catalogue pour le moment.</p>}
      <ul className="grid">
        {products?.map((p) => (
          <li key={p.id}>
            <ProductCard product={p} isReseller={isReseller} />
          </li>
        ))}
      </ul>
    </>
  );
}

function ProductCard({ product, isReseller }: { product: Product; isReseller: boolean }) {
  const { toEurCents, settings } = usePricing();
  const { add, quantities } = useCart();
  const whole = settings.rounding === 'euro';
  const price = toEurCents(clientUnitAed(product, isReseller));
  const resellerPrice = isReseller && product.priceResellerAed !== null;
  const resale = resellerPrice && product.suggestedResaleEur ? eurToCents(product.suggestedResaleEur) : null;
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
        {formatEur(price, whole)}
      </p>
      <dl className="facts">
        {resellerPrice && <dt className="sr-only">Type de prix</dt>}
        {resellerPrice && <dd className="muted">Votre prix revendeur</dd>}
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
