import { formatEur, formatPct, priceCart, type CartItemInput } from '@shared/pricing';
import { DEFAULT_COUNTRY, SHIPPING_COUNTRIES, parcelWeightKg, quoteShipping, zoneIndexOf } from '@shared/shipping';
import { ORDER_DISCLAIMER, buildOrderMessage, whatsappUrl, type OrderShipping } from '@shared/whatsapp';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AudienceTag } from '../components/AudienceTag';
import { QtyStepper } from '../components/QtyStepper';
import { RateMention } from '../components/RateMention';
import { ShippingTable } from '../components/ShippingTable';
import { useAuth } from '../data/auth';
import { useCart } from '../data/cart';
import { productLabel } from '../data/products';
import { useStorefront } from '../data/storefront';
import { useCatalogue } from '../data/useCatalogue';

const COUNTRY_KEY = 'perfumestore.country';

function savedCountry(): string {
  try {
    const saved = localStorage.getItem(COUNTRY_KEY);
    return saved && SHIPPING_COUNTRIES.includes(saved) ? saved : DEFAULT_COUNTRY;
  } catch {
    return DEFAULT_COUNTRY;
  }
}

export default function Panier() {
  const { products, failed } = useCatalogue();
  const { quantities, setQty, clear } = useCart();
  const { storefront, ready, audience } = useStorefront();
  const { name } = useAuth();
  const [country, setCountry] = useState(savedCountry);

  useEffect(() => {
    try {
      localStorage.setItem(COUNTRY_KEY, country);
    } catch {
      // Stockage indisponible : le pays choisi vaut pour cette visite.
    }
  }, [country]);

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
            ? entry.resaleEur * 100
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
  // Livraison : estimée sur le poids des parfums chiffrés, au tarif publié pour le pays choisi.
  const shipping = useMemo<OrderShipping | null>(() => {
    const rates = storefront?.shipping;
    if (!rates || !cart || cart.lines.length === 0) return null;
    const priced = new Set(cart.lines.map((line) => line.id));
    const weightKg = parcelWeightKg(
      chosen.filter((p) => priced.has(p.id)).map((p) => ({ sizeMl: p.sizeMl, qty: quantities[p.id] })),
    );
    return { country, weightKg, cents: quoteShipping(rates, zoneIndexOf(country), weightKg) };
  }, [storefront, cart, chosen, quantities, country]);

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
          shipping,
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
          {storefront?.shipping && shipping && (
            <label className="shipping-country">
              Pays de livraison
              <select value={country} onChange={(e) => setCountry(e.target.value)} data-testid="shipping-country">
                {SHIPPING_COUNTRIES.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <dl>
            <div>
              <dt>Parfums</dt>
              <dd data-testid="cart-units">{units}</dd>
            </div>
            {shipping ? (
              <>
                <div>
                  <dt>Total des parfums</dt>
                  <dd data-testid="cart-total">{formatEur(cart?.totalCents ?? null)}</dd>
                </div>
                <div>
                  <dt>
                    Livraison estimée
                    <small data-testid="cart-parcel">
                      {' '}
                      {shipping.country}, colis d'environ {shipping.weightKg} kg
                    </small>
                  </dt>
                  <dd data-testid="cart-shipping">{shipping.cents === null ? 'sur devis' : formatEur(shipping.cents)}</dd>
                </div>
                <div className="recap-total">
                  <dt>{shipping.cents === null ? 'Total hors livraison' : 'Total avec livraison'}</dt>
                  <dd className="price" data-testid="cart-grand-total">
                    {formatEur(cart ? cart.totalCents + (shipping.cents ?? 0) : null)}
                  </dd>
                </div>
              </>
            ) : (
              <div className="recap-total">
                <dt>Total</dt>
                <dd className="price" data-testid="cart-total">
                  {formatEur(cart?.totalCents ?? null)}
                </dd>
              </div>
            )}
            {cart?.resaleTotalCents != null && (
              <>
                <div>
                  <dt>{viaResellers ? 'Revente au prix revendeur' : 'Revente au prix conseillé'}</dt>
                  <dd>{formatEur(cart.resaleTotalCents)}</dd>
                </div>
                <div className="gain">
                  <dt>
                    Votre marge
                    {shipping && <small> hors livraison</small>}
                  </dt>
                  <dd data-testid="cart-margin">
                    {formatEur(cart.marginTotalCents)} <span>({formatPct(cart.marginRatio)})</span>
                  </dd>
                </div>
              </>
            )}
          </dl>

          {storefront?.shipping && shipping && (
            <div className="shipping" data-testid="shipping">
              {shipping.cents === null && (
                <p className="muted">Ce colis dépasse notre grille : le prix de la livraison vous est donné à la commande.</p>
              )}
              {storefront.shipping.note && <p className="muted" data-testid="shipping-note">{storefront.shipping.note}</p>}
              <details className="shipping-details">
                <summary>Voir les tarifs de livraison</summary>
                <ShippingTable rates={storefront.shipping} country={country} />
                <p className="muted">
                  Le poids du colis est estimé d'après les contenances, emballage compris. Pour un autre pays, changez le pays
                  de livraison.
                </p>
              </details>
            </div>
          )}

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
