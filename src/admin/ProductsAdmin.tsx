import { useEffect, useState, type FormEvent } from 'react';
import { eurToCents, formatEur, formatPct, formatRate, ownerFigures, type OwnerFigures } from '@shared/pricing';
import { usePricing } from '../data/pricing';
import { deleteProduct, productLabel, saveProduct, watchAdminProducts, type AdminProduct } from '../data/products';
import { amountText, parseAmount } from './amounts';
import { ImportList } from './ImportList';

interface Draft {
  id?: string;
  brand: string;
  name: string;
  sizeMl: string;
  active: boolean;
  supplierAed: string;
  wholesalerAed: string;
  resellerAed: string;
  individualAed: string;
  retailEur: string;
  resaleEur: string;
}

const EMPTY: Draft = {
  brand: '',
  name: '',
  sizeMl: '',
  active: true,
  supplierAed: '',
  wholesalerAed: '',
  resellerAed: '',
  individualAed: '',
  retailEur: '',
  resaleEur: '',
};

function toDraft(p: AdminProduct): Draft {
  return {
    id: p.id,
    brand: p.brand,
    name: p.name,
    sizeMl: amountText(p.sizeMl),
    active: p.active,
    supplierAed: amountText(p.supplierAed),
    wholesalerAed: amountText(p.wholesalerAed),
    resellerAed: amountText(p.resellerAed),
    individualAed: amountText(p.individualAed),
    retailEur: amountText(p.retailEur),
    resaleEur: amountText(p.resaleEur),
  };
}

export function ProductsAdmin() {
  const { rate } = usePricing();
  const [products, setProducts] = useState<AdminProduct[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [importing, setImporting] = useState(false);

  useEffect(() => watchAdminProducts(setProducts, () => setLoadError(true)), []);

  return (
    <section aria-labelledby="produits">
      <div className="section-head">
        <h2 id="produits">Produits et prix</h2>
        <div className="actions">
          <button type="button" className="secondary" onClick={() => setImporting(true)} disabled={products === null}>
            Importer une liste
          </button>
          <button type="button" onClick={() => setDraft(EMPTY)}>
            Ajouter un produit
          </button>
        </div>
      </div>
      {importing && products && <ImportList existing={products} onClose={() => setImporting(false)} />}
      {draft && <ProductForm key={draft.id ?? 'new'} initial={draft} onClose={() => setDraft(null)} />}
      {loadError && <p role="alert">Les produits n'ont pas pu être chargés.</p>}
      {products?.length === 0 && <p>Aucun produit. Ajoutez le premier.</p>}
      {products && products.length > 0 && (
        <>
          <div className="table-wrap">
            <table className="admin-prices">
              <caption>
                Tous les montants sont en euros : convertis en direct au taux appliqué
                {rate !== null ? ` (${formatRate(rate)})` : ''} et arrondis à l'euro supérieur.
              </caption>
              <thead>
                <tr className="groups">
                  <td />
                  <th scope="colgroup" className="group">Achat</th>
                  <th scope="colgroup" colSpan={2} className="group">Vente aux grossistes</th>
                  <th scope="colgroup" colSpan={2} className="group">Vente aux revendeurs</th>
                  <th scope="colgroup" colSpan={2} className="group">Vente retail</th>
                  <th scope="colgroup" colSpan={2} className="group">Repères, fixés en euros</th>
                  <td />
                </tr>
                <tr>
                  <th scope="col">Produit</th>
                  <th scope="col" className="num group">Coût fournisseur</th>
                  <th scope="col" className="num group">Prix</th>
                  <th scope="col" className="num">Votre marge</th>
                  <th scope="col" className="num group">Prix</th>
                  <th scope="col" className="num">Votre marge</th>
                  <th scope="col" className="num group">Prix</th>
                  <th scope="col" className="num">Votre marge</th>
                  <th scope="col" className="num group">Boutique officielle</th>
                  <th scope="col" className="num">Revente conseillée</th>
                  <th scope="col"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => {
                  const reseller = ownerFigures(p.resellerAed, p.supplierAed, rate);
                  const individual = ownerFigures(p.individualAed, p.supplierAed, rate);
                  // Sans prix grossiste, un grossiste paie le prix revendeur.
                  const ownTier = p.wholesalerAed !== null;
                  const wholesaler = ownTier ? ownerFigures(p.wholesalerAed, p.supplierAed, rate) : reseller;
                  return (
                    <tr key={p.id} data-testid="admin-row" className={p.active ? undefined : 'inactive'}>
                      <th scope="row">
                        <span className="card-brand">{p.brand}</span>
                        <span className="product-name">
                          {p.name}
                          {p.sizeMl ? <span className="size"> {p.sizeMl} ml</span> : null}
                        </span>
                        {!p.active && <span className="hidden-badge">masqué sur le site</span>}
                      </th>
                      <td className="num group cost" data-label="Coût fournisseur">
                        {formatEur(individual.costEurCents)}
                      </td>
                      <td
                        className={ownTier ? 'num group sale' : 'num group sale same'}
                        data-label="Prix grossiste"
                        title={ownTier ? undefined : 'Pas de prix grossiste : le prix revendeur s’applique'}
                      >
                        {formatEur(wholesaler.priceEurCents)}
                        {!ownTier && wholesaler.priceEurCents !== null && <small> prix revendeur</small>}
                      </td>
                      <MarginCell figures={wholesaler} label="Marge grossiste" />
                      <td className="num group sale" data-label="Prix revendeur">
                        {formatEur(reseller.priceEurCents)}
                      </td>
                      <MarginCell figures={reseller} label="Marge revendeur" />
                      <td className="num group sale" data-label="Prix retail">
                        {formatEur(individual.priceEurCents)}
                      </td>
                      <MarginCell figures={individual} label="Marge retail" />
                      <td className="num group" data-label="Boutique officielle">
                        {p.retailEur === null ? '—' : formatEur(eurToCents(p.retailEur))}
                      </td>
                      <td className="num" data-label="Revente conseillée">
                        {p.resaleEur === null ? '—' : formatEur(eurToCents(p.resaleEur))}
                      </td>
                      <td className="row-action">
                        <button
                          type="button"
                          className="link"
                          aria-label={`Modifier ${productLabel(p)}`}
                          onClick={() => setDraft(toDraft(p))}
                        >
                          Modifier
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <ul className="legend">
            <li>
              <strong>Votre marge</strong> = prix de vente − coût fournisseur. Le pourcentage est sa part dans le
              prix de vente.
            </li>
            <li>
              Les prix de vente sont exactement ceux que voit le client : le prix retail sans compte, le prix
              revendeur et le prix grossiste avec un compte de ce statut.
            </li>
            <li>
              Les montants en AED ne servent qu'à la saisie : ouvrez « Modifier » pour les retrouver. Une
              modification arrive sur la boutique dans la minute.
            </li>
          </ul>
        </>
      )}
    </section>
  );
}

function MarginCell({ figures, label }: { figures: OwnerFigures; label: string }) {
  const negative = figures.marginEurCents !== null && figures.marginEurCents < 0;
  return (
    <td className="num" data-label={label}>
      {figures.marginEurCents === null ? (
        '—'
      ) : (
        <span className={negative ? 'margin-pill negative' : 'margin-pill'}>
          {formatEur(figures.marginEurCents)} <small>{formatPct(figures.marginRatio)}</small>
        </span>
      )}
    </td>
  );
}

function ProductForm({ initial, onClose }: { initial: Draft; onClose: () => void }) {
  const { rate } = usePricing();
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  const supplier = parseAmount(draft.supplierAed);
  const wholesalerPrice = parseAmount(draft.wholesalerAed);
  const resellerPrice = parseAmount(draft.resellerAed);
  const individualPrice = parseAmount(draft.individualAed);
  const wholesaler = ownerFigures(wholesalerPrice, supplier, rate);
  const reseller = ownerFigures(resellerPrice, supplier, rate);
  const individual = ownerFigures(individualPrice, supplier, rate);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (supplier === null || resellerPrice === null || individualPrice === null) {
      setError('Renseignez les trois prix en AED : fournisseur, revendeur et retail.');
      return;
    }
    const optional = [draft.sizeMl, draft.wholesalerAed, draft.retailEur, draft.resaleEur];
    if (optional.some((text) => text.trim() !== '' && parseAmount(text) === null)) {
      setError('Un montant est mal saisi. Utilisez des chiffres, avec une virgule pour les décimales.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await saveProduct({
        id: draft.id,
        brand: draft.brand,
        name: draft.name,
        sizeMl: parseAmount(draft.sizeMl),
        active: draft.active,
        supplierAed: supplier,
        wholesalerAed: wholesalerPrice,
        resellerAed: resellerPrice,
        individualAed: individualPrice,
        retailEur: parseAmount(draft.retailEur),
        resaleEur: parseAmount(draft.resaleEur),
      });
      onClose();
    } catch {
      setError("L'enregistrement a échoué. Réessayez.");
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!draft.id || !window.confirm(`Supprimer « ${draft.name} » ?`)) return;
    setBusy(true);
    try {
      await deleteProduct(draft.id);
      onClose();
    } catch {
      setError('La suppression a échoué. Réessayez.');
      setBusy(false);
    }
  };

  const aedField = (
    label: string,
    key: 'supplierAed' | 'wholesalerAed' | 'resellerAed' | 'individualAed',
    eurCents: number | null,
    shownTo: string,
    required = true,
  ) => (
    <div className="price-row">
      <label>
        <span>
          {label}
          <span className="sr-only">, saisi en AED</span>
        </span>
        <span className="with-unit">
          <input inputMode="decimal" value={draft[key]} onChange={(e) => set({ [key]: e.target.value })} required={required} />
          <span className="unit" aria-hidden="true">AED</span>
        </span>
      </label>
      <p className="converted">
        <span data-testid={`preview-${key}`}>
          soit <strong>{formatEur(eurCents)}</strong>
        </span>
        <span className="muted">{shownTo}</span>
      </p>
    </div>
  );

  const eurField = (label: string, key: 'retailEur' | 'resaleEur', help: string) => (
    <label>
      {label}
      <span className="with-unit">
        <input inputMode="decimal" value={draft[key]} onChange={(e) => set({ [key]: e.target.value })} />
        <span className="unit" aria-hidden="true">€</span>
      </span>
      <span className="muted">{help}</span>
    </label>
  );

  const marginTile = (label: string, figures: OwnerFigures) => {
    const negative = figures.marginEurCents !== null && figures.marginEurCents < 0;
    return (
      <p className={negative ? 'margin-tile negative' : 'margin-tile'}>
        <span className="tile-label">{label}</span>{' '}
        <strong>{formatEur(figures.marginEurCents)}</strong> <span>({formatPct(figures.marginRatio)})</span>
      </p>
    );
  };

  return (
    <form className="form product-form" onSubmit={submit} aria-label={draft.id ? 'Modifier le produit' : 'Nouveau produit'}>
      <h3>{initial.id ? `Modifier ${initial.name}` : 'Nouveau produit'}</h3>

      <fieldset>
        <legend>Le parfum</legend>
        <div className="fields">
          <label>
            Marque
            <input value={draft.brand} onChange={(e) => set({ brand: e.target.value })} required />
          </label>
          <label>
            Nom
            <input value={draft.name} onChange={(e) => set({ name: e.target.value })} required />
          </label>
          <label>
            Contenance (ml)
            <input inputMode="decimal" value={draft.sizeMl} onChange={(e) => set({ sizeMl: e.target.value })} />
          </label>
        </div>
        <label className="inline">
          <input type="checkbox" checked={draft.active} onChange={(e) => set({ active: e.target.checked })} />
          Visible sur le site
        </label>
      </fieldset>

      <fieldset>
        <legend>Vos prix, saisis en AED</legend>
        <p className="muted">
          Vous saisissez en AED ; le site n'affiche que l'équivalent en euros, au taux appliqué
          {rate !== null ? ` (${formatRate(rate)})` : ''}, arrondi à l'euro supérieur.
        </p>
        <div className="price-rows">
          {aedField('Prix fournisseur', 'supplierAed', individual.costEurCents, 'votre coût, vu par vous seul')}
          {aedField(
            'Prix grossiste (facultatif)',
            'wholesalerAed',
            wholesaler.priceEurCents,
            wholesalerPrice === null ? 'vide : les grossistes paient le prix revendeur' : 'affiché aux grossistes',
            false,
          )}
          {aedField('Prix revendeur', 'resellerAed', reseller.priceEurCents, 'affiché aux revendeurs')}
          {aedField('Prix retail', 'individualAed', individual.priceEurCents, 'le client final : affiché à tous, sans compte')}
        </div>
        <div className="margin-tiles" data-testid="form-margins">
          {wholesalerPrice !== null && marginTile('Marge grossiste', wholesaler)}
          {marginTile('Marge revendeur', reseller)}
          {marginTile('Marge retail', individual)}
        </div>
      </fieldset>

      <fieldset>
        <legend>Repères, fixés en euros</legend>
        <div className="fields">
          {eurField('Prix boutique officiel (EUR)', 'retailEur', 'Le prix public en boutique, affiché à côté du vôtre.')}
          {eurField('Prix de revente conseillé (EUR)', 'resaleEur', 'Montré aux revendeurs et aux grossistes, avec leur marge.')}
        </div>
      </fieldset>

      {error && <p role="alert" className="error">{error}</p>}
      <div className="actions">
        <button type="submit" disabled={busy}>
          Enregistrer
        </button>
        <button type="button" className="link" onClick={onClose}>
          Annuler
        </button>
        {draft.id && (
          <button type="button" className="link danger" onClick={() => void remove()} disabled={busy}>
            Supprimer
          </button>
        )}
      </div>
    </form>
  );
}
