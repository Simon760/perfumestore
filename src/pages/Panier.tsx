import { eurToCents, formatEur, formatPct, priceCart, type CartItemInput } from '@shared/pricing';
import { ORDER_DISCLAIMER, buildOrderMessage, whatsappUrl } from '@shared/whatsapp';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { RateMention } from '../components/RateMention';
import { useAuth } from '../data/auth';
import { useCart } from '../data/cart';
import { productLabel } from '../data/products';
import { useStorefront } from '../data/storefront';
import { useCatalogue } from '../data/useCatalogue';

export default function Panier() {
  const { products } = useCatalogue();
  const { quantities, setQty, clear } = useCart();
  const { storefront, ready, isReseller } = useStorefront();
  const { name } = useAuth();

  // Recalculé dès que le serveur publie de nouveaux prix : nouveau taux, prix ou marge de sécurité.
  const items = useMemo<CartItemInput[]>(
    () =>
      (products ?? [])
        .filter((p) => quantities[p.id] > 0)
        .map((p) => {
          const entry = storefront?.prices[p.id];
          return {
            id: p.id,
            name: productLabel(p),
            qty: quantities[p.id],
            unitCents: entry ? entry.priceEur * 100 : null,
            resaleCents: entry?.resaleEur ? eurToCents(entry.resaleEur) : null,
          };
        }),
    [products, quantities, storefront],
  );
  const cart = useMemo(() => (storefront ? priceCart(items) : null), [items, storefront]);

  if (Object.keys(quantities).length === 0) {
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

  const message =
    cart && storefront && cart.lines.length > 0
      ? buildOrderMessage({
          cart,
          rate: storefront.rate,
          asOfMs: storefront.asOfMs,
          buyer: isReseller ? 'reseller' : 'individual',
          buyerName: name,
        })
      : null;

  return (
    <>
      <h1>Panier</h1>
      <RateMention />
      {ready && !storefront && <p role="alert">Le total ne peut pas être calculé pour le moment. Réessayez dans un instant.</p>}
      <div className="table-wrap">
        <table className="cart">
          <thead>
            <tr>
              <th scope="col">Parfum</th>
              <th scope="col">Quantité</th>
              <th scope="col" className="num">Prix unitaire</th>
              <th scope="col" className="num">Total</th>
              {isReseller && <th scope="col" className="num">Votre marge</th>}
              <th scope="col"><span className="sr-only">Retirer</span></th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const line = cart?.lines.find((l) => l.id === item.id);
              return (
                <tr key={item.id} data-testid="cart-line">
                  <th scope="row">{item.name}</th>
                  <td>
                    <input
                      type="number"
                      min={1}
                      max={999}
                      value={item.qty}
                      aria-label={`Quantité de ${item.name}`}
                      onChange={(e) => setQty(item.id, Math.max(1, Number(e.target.value) || 1))}
                    />
                  </td>
                  <td className="num">{formatEur(line?.unitCents ?? null)}</td>
                  <td className="num" data-testid="line-total">{formatEur(line?.totalCents ?? null)}</td>
                  {isReseller && <td className="num">{formatEur(line?.marginCents ?? null)}</td>}
                  <td>
                    <button type="button" className="link" onClick={() => setQty(item.id, 0)}>
                      Retirer
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <dl className="totals">
        <dt>Total</dt>
        <dd className="price" data-testid="cart-total">{formatEur(cart?.totalCents ?? null)}</dd>
        {isReseller && cart?.resaleTotalCents != null && (
          <>
            <dt>Revente conseillée</dt>
            <dd>{formatEur(cart.resaleTotalCents)}</dd>
            <dt>Votre marge</dt>
            <dd data-testid="cart-margin">
              {formatEur(cart.marginTotalCents)} <span className="muted">({formatPct(cart.marginRatio)})</span>
            </dd>
          </>
        )}
      </dl>

      <div className="order">
        {message ? (
          <a
            className="button"
            data-testid="whatsapp"
            href={whatsappUrl(storefront?.whatsappNumber ?? '', message)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Commander sur WhatsApp
          </a>
        ) : (
          <button type="button" disabled>
            Commander sur WhatsApp
          </button>
        )}
        <button type="button" className="link" onClick={clear}>
          Vider le panier
        </button>
        <p className="muted">{ORDER_DISCLAIMER}</p>
      </div>
      {message && (
        <details className="message-preview">
          <summary>Voir le message qui sera envoyé</summary>
          <pre data-testid="whatsapp-message">{message}</pre>
        </details>
      )}
    </>
  );
}
