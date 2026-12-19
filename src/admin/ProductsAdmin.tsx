import { useEffect, useState, type FormEvent } from 'react';
import { eurToCents, formatEur, formatPct, formatRate, ownerFigures, type OwnerFigures } from '@shared/pricing';
import { usePricing } from '../data/pricing';
import { deleteProduct, productLabel, saveProduct, watchAdminProducts, type AdminProduct } from '../data/products';
import { amountText, parseAmount } from './amounts';

interface Draft {
  id?: string;
  brand: string;
  name: string;
  sizeMl: string;
  active: boolean;
  supplierAed: string;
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

  useEffect(() => watchAdminProducts(setProducts, () => setLoadError(true)), []);

  return (
    <section aria-labelledby="produits">
      <div className="section-head">
        <h2 id="produits">Produits et prix</h2>
        <button type="button" onClick={() => setDraft(EMPTY)}>
          Ajouter un produit
        </button>
      </div>
      {draft && <ProductForm key={draft.id ?? 'new'} initial={draft} onClose={() => setDraft(null)} />}
      {loadError && <p role="alert">Les produits n'ont pas pu être chargés.</p>}
      {products?.length === 0 && <p>Aucun produit. Ajoutez le premier.</p>}
      {products && products.length > 0 && (
        <>
          <div className="table-wrap">
            <table className="admin-prices">
              <caption>
                Tous les montants sont en euros, au taux appliqué
                {rate !== null ? ` (${formatRate(rate)})` : ''}, arrondis à l'euro supérieur, en direct.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Produit</th>
                  <th scope="col" className="num">Fournisseur</th>
                  <th scope="col" className="num">Revendeur</th>
                  <th scope="col" className="num">Marge revendeur</th>
                  <th scope="col" className="num">Particulier</th>
                  <th scope="col" className="num">Marge particulier</th>
                  <th scope="col" className="num">Retail officiel</th>
                  <th scope="col" className="num">Revente conseillée</th>
                  <th scope="col"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => {
                  const reseller = ownerFigures(p.resellerAed, p.supplierAed, rate);
                  const individual = ownerFigures(p.individualAed, p.supplierAed, rate);
                  return (
                    <tr key={p.id} data-testid="admin-row" className={p.active ? undefined : 'inactive'}>
                      <th scope="row">
                        {productLabel(p)}
                        {!p.active && <span className="muted"> · masqué</span>}
                      </th>
                      <td className="num">{formatEur(individual.costEurCents)}</td>
                      <td className="num">{formatEur(reseller.priceEurCents)}</td>
                      <MarginCell figures={reseller} />
                      <td className="num">{formatEur(individual.priceEurCents)}</td>
                      <MarginCell figures={individual} />
                      <td className="num">{p.retailEur === null ? '—' : formatEur(eurToCents(p.retailEur))}</td>
                      <td className="num">{p.resaleEur === null ? '—' : formatEur(eurToCents(p.resaleEur))}</td>
                      <td>
                        <button type="button" className="link" onClick={() => setDraft(toDraft(p))}>
                          Modifier
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="muted">
            Marge = prix de vente − prix fournisseur. Le pourcentage est la part de la marge dans le prix de vente.
            Les prix de vente sont ceux que voit le client. Les montants en AED ne servent qu'à la saisie : ouvrez
            « Modifier » pour les retrouver. Une modification apparaît sur le site sous deux minutes.
          </p>
        </>
      )}
    </section>
  );
}

function MarginCell({ figures }: { figures: OwnerFigures }) {
  const negative = figures.marginEurCents !== null && figures.marginEurCents < 0;
  return (
    <td className={`num${negative ? ' negative' : ''}`}>
      {formatEur(figures.marginEurCents)} <span className="muted">{formatPct(figures.marginRatio)}</span>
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
  const resellerPrice = parseAmount(draft.resellerAed);
  const individualPrice = parseAmount(draft.individualAed);
  const reseller = ownerFigures(resellerPrice, supplier, rate);
  const individual = ownerFigures(individualPrice, supplier, rate);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (supplier === null || resellerPrice === null || individualPrice === null) {
      setError('Renseignez les trois prix en AED : fournisseur, revendeur et particulier.');
      return;
    }
    const optional = [draft.sizeMl, draft.retailEur, draft.resaleEur];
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

  const aedField = (label: string, key: 'supplierAed' | 'resellerAed' | 'individualAed', eurCents: number | null) => (
    <label>
      {label}, saisi en AED
      <input inputMode="decimal" value={draft[key]} onChange={(e) => set({ [key]: e.target.value })} required />
      <span className="muted" data-testid={`preview-${key}`}>soit {formatEur(eurCents)}</span>
    </label>
  );

  return (
    <form className="form product-form" onSubmit={submit} aria-label={draft.id ? 'Modifier le produit' : 'Nouveau produit'}>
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
      <div className="fields">
        {aedField('Prix fournisseur', 'supplierAed', individual.costEurCents)}
        {aedField('Prix revendeur', 'resellerAed', reseller.priceEurCents)}
        {aedField('Prix particulier', 'individualAed', individual.priceEurCents)}
      </div>
      <div className="fields">
        <label>
          Prix retail officiel (EUR)
          <input inputMode="decimal" value={draft.retailEur} onChange={(e) => set({ retailEur: e.target.value })} />
        </label>
        <label>
          Prix de revente conseillé (EUR)
          <input inputMode="decimal" value={draft.resaleEur} onChange={(e) => set({ resaleEur: e.target.value })} />
        </label>
        <label className="inline">
          <input type="checkbox" checked={draft.active} onChange={(e) => set({ active: e.target.checked })} />
          Visible sur le site
        </label>
      </div>
      <p className="muted" data-testid="form-margins">
        Marge revendeur : {formatEur(reseller.marginEurCents)} ({formatPct(reseller.marginRatio)}) · Marge
        particulier : {formatEur(individual.marginEurCents)} ({formatPct(individual.marginRatio)})
      </p>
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
