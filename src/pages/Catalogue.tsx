import {
  eurToCents,
  formatDeltaEur,
  formatDeltaPct,
  formatEur,
  formatPct,
  gap,
  margin,
  type Margin,
} from '@shared/pricing';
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

function Amount({ margin: m }: { margin: Margin }) {
  return (
    <>
      {formatEur(m.amount)} <span>({formatPct(m.ratio)})</span>
    </>
  );
}

/** Écart avec le prix officiel : « −50 € (−14 %) ». */
function GapAmount({ price, official }: { price: number; official: number }) {
  const g = gap(price, official);
  return (
    <>
      {formatDeltaEur(g.amount)} <span>({formatDeltaPct(g.ratio)})</span>
    </>
  );
}

function ProductCard({ product }: { product: Product }) {
  const { storefront, audience } = useStorefront();
  const { add, setQty, quantities } = useCart();
  const addButton = useRef<HTMLButtonElement>(null);
  const entry = storefront?.prices[product.id];
  const price = entry ? entry.priceEur * 100 : null;
  // Chacun sa vue : un revendeur voit le prix auquel revendre, un grossiste voit aussi le prix de ses revendeurs.
  const resellerPrice = entry?.resellerEur ? entry.resellerEur * 100 : null;
  const resale = entry?.resaleEur ? entry.resaleEur * 100 : null;
  const official = product.retailEur !== null && product.retailEur > 0 ? eurToCents(product.retailEur) : null;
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
      </dl>

      {/* Grossiste avec son propre prix : deux façons de vendre, une case chacune. */}
      {price !== null && resellerPrice !== null && (
        <div className="resale" data-testid="resale-reseller">
          <p className="resale-title">Si vous vendez à un revendeur</p>
          <dl>
            <div>
              <dt>Prix revendeur</dt>
              <dd>{formatEur(resellerPrice)}</dd>
            </div>
            <div className="gain">
              <dt>Votre marge</dt>
              <dd data-testid="margin-reseller">
                <Amount margin={margin(resellerPrice, price)} />
              </dd>
            </div>
            {resale !== null && (
              <div className="theirs">
                <dt>Marge du revendeur</dt>
                <dd data-testid="margin-theirs">
                  <Amount margin={margin(resale, resellerPrice)} />
                </dd>
              </div>
            )}
          </dl>
        </div>
      )}

      {price !== null && resale !== null && (
        <div className="resale" data-testid="resale">
          {resellerPrice !== null && <p className="resale-title">Si vous vendez en direct</p>}
          <dl>
            <div>
              <dt>Prix de revente conseillé</dt>
              <dd>{formatEur(resale)}</dd>
            </div>
            <div className="gain">
              <dt>Votre marge</dt>
              <dd data-testid="margin">
                <Amount margin={margin(resale, price)} />
              </dd>
            </div>
          </dl>
        </div>
      )}

      {official !== null && (
        <div className="official" data-testid="official">
          <dl>
            <div className="official-price">
              <dt>Prix officiel</dt>
              <dd>{formatEur(official)}</dd>
            </div>
            {price !== null && audience === 'public' && price < official && (
              <div className="saving">
                <dt>Vous économisez</dt>
                <dd data-testid="saving">
                  {formatEur(official - price)} <span>({formatDeltaPct(gap(price, official).ratio)})</span>
                </dd>
              </div>
            )}
          </dl>
          {audience !== 'public' && price !== null && (
            <>
              <p className="official-title">Par rapport au prix officiel</p>
              <dl>
                {resale !== null && (
                  <div>
                    <dt>Prix de revente conseillé</dt>
                    <dd data-testid="gap-resale">
                      <GapAmount price={resale} official={official} />
                    </dd>
                  </div>
                )}
                {resellerPrice !== null && (
                  <div>
                    <dt>Prix revendeur</dt>
                    <dd data-testid="gap-reseller">
                      <GapAmount price={resellerPrice} official={official} />
                    </dd>
                  </div>
                )}
                <div>
                  <dt>Votre prix</dt>
                  <dd data-testid="gap-price">
                    <GapAmount price={price} official={official} />
                  </dd>
                </div>
              </dl>
            </>
          )}
        </div>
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
