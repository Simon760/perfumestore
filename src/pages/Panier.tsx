import { formatEur, formatPct, priceCart, type CartItemInput } from '@shared/pricing';
import { ORDER_DISCLAIMER, buildOrderMessage, whatsappUrl } from '@shared/whatsapp';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { RateMention } from '../components/RateMention';
import { useAuth } from '../data/auth';
import { useCart } from '../data/cart';
import { usePricing } from '../data/pricing';
import { productLabel } from '../data/products';
import { clientUnitAed, useCatalogue } from '../data/useCatalogue';

export default function Panier() {
  const { products, isReseller } = useCatalogue();
  const { quantities, setQty, clear } = useCart();
  const { fx, rate, settings, ready } = usePricing();
  const { name } = useAuth();
  const whole = settings.rounding === 'euro';

  const items = useMemo<CartItemInput[]>(
    () =>
      (products ?? [])
        .filter((p) => quantities[p.id] > 0)
        .map((p) => ({
          id: p.id,
          name: productLabel(p),
          qty: quantities[p.id],
          unitAed: clientUnitAed(p, isReseller),
          resaleEur: isReseller && p.priceResellerAed !== null ? p.suggestedResaleEur : null,
        })),
    [products, quantities, isReseller],
  );
  // Recalculé à chaque changement de taux, de marge de sécurité ou d'arrondi.
  const cart = useMemo(() => (rate === null ? null : priceCart(items, rate, settings.rounding)), [items, rate, settings.rounding]);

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
    cart && fx && rate !== null && cart.lines.length > 0
      ? buildOrderMessage({
          cart,
          rounding: settings.rounding,
          rate,
          asOfMs: fx.asOfMs,
          buyer: isReseller ? 'reseller' : 'individual',
          buyerName: name,
        })
      : null;

  return (
    <>
      <h1>Panier</h1>
      <RateMention />
      {ready && !fx && <p role="alert">Le total ne peut pas être calculé sans taux de change. Réessayez dans un instant.</p>}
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
                  <td className="num">{formatEur(line?.unitCents ?? null, whole)}</td>
                  <td className="num" data-testid="line-total">{formatEur(line?.totalCents ?? null, whole)}</td>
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
        <dd className="price" data-testid="cart-total">{formatEur(cart?.totalCents ?? null, whole)}</dd>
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
            href={whatsappUrl(settings.whatsappNumber, message)}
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
