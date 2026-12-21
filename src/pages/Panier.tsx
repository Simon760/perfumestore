import { eurToCents, formatEur, formatPct, priceCart, type CartItemInput } from '@shared/pricing';
import { ORDER_DISCLAIMER, buildOrderMessage, whatsappUrl } from '@shared/whatsapp';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { AudienceTag } from '../components/AudienceTag';
import { QtyStepper } from '../components/QtyStepper';
import { RateMention } from '../components/RateMention';
import { useAuth } from '../data/auth';
import { useCart } from '../data/cart';
import { productLabel } from '../data/products';
import { useStorefront } from '../data/storefront';
import { useCatalogue } from '../data/useCatalogue';

export default function Panier() {
  const { products, failed } = useCatalogue();
  const { quantities, setQty, clear } = useCart();
  const { storefront, ready, audience } = useStorefront();
  const { name } = useAuth();

  const chosen = useMemo(() => (products ?? []).filter((p) => quantities[p.id] > 0), [products, quantities]);
  // Un grossiste qui a ses propres prix sur tout son panier revend à ses revendeurs :
  // sa marge se compte alors sur le prix revendeur. Sinon, sur la revente conseillée.
  const viaResellers = useMemo(() => {
    const priced = chosen.map((p) => storefront?.prices[p.id]).filter((entry) => entry !== undefined);
    return priced.length > 0 && priced.every((entry) => entry.resellerEur !== null);
  }, [chosen, storefront]);
  // Recalculé dès que de nouveaux prix sont publiés : nouveau taux, prix ou marge de sécurité.
  const items = useMemo<CartItemInput[]>(
    () =>
      chosen.map((p) => {
        const entry = storefront?.prices[p.id];
        const resaleCents = viaResellers
          ? entry?.resellerEur != null
            ? entry.resellerEur * 100
            : null
          : entry?.resaleEur
            ? eurToCents(entry.resaleEur)
            : null;
        return {
          id: p.id,
          name: productLabel(p),
          qty: quantities[p.id],
          unitCents: entry ? entry.priceEur * 100 : null,
          resaleCents,
        };
      }),
    [chosen, quantities, storefront, viaResellers],
  );
  const cart = useMemo(() => (storefront ? priceCart(items) : null), [items, storefront]);

  // Vide aussi quand les parfums choisis ne sont plus au catalogue.
  if (Object.keys(quantities).length === 0 || (products && chosen.length === 0)) {
    return (
      <>
        <h1>Panier</h1>
        <p>Votre panier est vide.</p>
        <p>
          <Link to="/">Voir le catalogue</Link>
        </p>
      </>
    );
  }
  // Tant que le catalogue et les prix ne sont pas lus, rien n'est affiché à moitié.
  if (!products || !ready) {
    return (
      <>
        <h1>Panier</h1>
        {failed ? (
          <p role="alert">Le panier n'a pas pu être chargé. Rechargez la page dans un instant.</p>
        ) : (
          <p aria-busy="true" className="muted">Chargement de votre panier…</p>
        )}
      </>
    );
  }

  const message =
    cart && storefront && cart.lines.length > 0
      ? buildOrderMessage({
          cart,
          rate: storefront.rate,
          asOfMs: storefront.asOfMs,
          buyer: audience === 'public' ? 'individual' : audience,
          buyerName: name,
        })
      : null;
  const units = cart?.lines.reduce((sum, line) => sum + line.qty, 0) ?? 0;

  return (
    <>
      <div className="page-head">
        <h1>Panier</h1>
        <AudienceTag />
      </div>
      {!storefront && <p role="alert">Le total ne peut pas être calculé pour le moment. Réessayez dans un instant.</p>}

      <div className="cart-layout">
        <ul className="cart-lines">
          {chosen.map((product) => {
            const label = productLabel(product);
            const line = cart?.lines.find((l) => l.id === product.id);
            return (
              <li key={product.id} className="cart-line" data-testid="cart-line">
                <div className="cart-line-name">
                  <p className="card-brand">{product.brand}</p>
                  <h2>
                    {product.name}
                    {product.sizeMl ? <span className="size"> {product.sizeMl} ml</span> : null}
                  </h2>
                  <p className="unit-price">
                    {line ? (
                      <>
                        <span data-testid="unit-price">{formatEur(line.unitCents)}</span> l'unité
                      </>
                    ) : (
                      storefront && 'Prix indisponible pour le moment : non compté dans le total.'
                    )}
                  </p>
                </div>
                <div className="cart-line-qty">
                  <QtyStepper qty={quantities[product.id]} label={label} onChange={(qty) => setQty(product.id, qty)} />
                  <button type="button" className="link" aria-label={`Retirer ${label} du panier`} onClick={() => setQty(product.id, 0)}>
                    Retirer
                  </button>
                </div>
                <div className="cart-line-total">
                  <p className="line-total" data-testid="line-total">
                    {formatEur(line?.totalCents ?? null)}
                  </p>
                  {line?.marginCents != null && (
                    <p className="line-gain">
                      Votre marge <span data-testid="line-margin">{formatEur(line.marginCents)}</span>
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        <section className="recap" aria-labelledby="recap">
          <h2 id="recap">Récapitulatif</h2>
          <dl>
            <div>
              <dt>Parfums</dt>
              <dd data-testid="cart-units">{units}</dd>
            </div>
            <div className="recap-total">
              <dt>Total</dt>
              <dd className="price" data-testid="cart-total">
                {formatEur(cart?.totalCents ?? null)}
              </dd>
            </div>
            {cart?.resaleTotalCents != null && (
              <>
                <div>
                  <dt>{viaResellers ? 'Revente au prix revendeur' : 'Revente conseillée'}</dt>
                  <dd>{formatEur(cart.resaleTotalCents)}</dd>
                </div>
                <div className="gain">
                  <dt>Votre marge</dt>
                  <dd data-testid="cart-margin">
                    {formatEur(cart.marginTotalCents)} <span>({formatPct(cart.marginRatio)})</span>
                  </dd>
                </div>
              </>
            )}
          </dl>

          <div className="order">
            {message ? (
              <a
                className="button whatsapp"
                data-testid="whatsapp"
                href={whatsappUrl(storefront?.whatsappNumber ?? '', message)}
                target="_blank"
                rel="noopener noreferrer"
              >
                Commander sur WhatsApp
              </a>
            ) : (
              <button type="button" className="whatsapp" disabled>
                Commander sur WhatsApp
              </button>
            )}
            <p className="disclaimer">{ORDER_DISCLAIMER}</p>
            <RateMention />
          </div>

          {message && (
            <details className="message-preview">
              <summary>Voir le message qui sera envoyé</summary>
              <pre data-testid="whatsapp-message">{message}</pre>
            </details>
          )}
          <button type="button" className="link" onClick={clear}>
            Vider le panier
          </button>
        </section>
      </div>
    </>
  );
}
