import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  formatDeltaEur,
  formatDeltaPct,
  formatEur,
  formatPct,
  formatRate,
  priceLadder,
  type Gap,
  type Margin,
} from '@shared/pricing';
import { usePricing } from '../data/pricing';
import { deleteProduct, productLabel, saveProduct, watchAdminProducts, type AdminProduct } from '../data/products';
import { amountText, parseAmount } from './amounts';
import { useDrop } from '../data/drop';
import { ImportList } from './ImportList';
import { salePriceAed, salePriceText } from './salePrice';
import { scrollBelowRateBar } from './scroll';

/** Les trois prix de vente : saisis en euros dans la fiche, enregistrés en AED. */
type SaleKey = 'wholesalerAed' | 'resellerAed' | 'individualAed';

interface Draft {
  id?: string;
  brand: string;
  name: string;
  sizeMl: string;
  active: boolean;
  supplierAed: string;
  /** Montants enregistrés ; ce que l'admin tape en euros vit dans le formulaire. */
  wholesalerAed: number | null;
  resellerAed: number | null;
  individualAed: number | null;
  retailEur: string;
}

const EMPTY: Draft = {
  brand: '',
  name: '',
  sizeMl: '',
  active: true,
  supplierAed: '',
  wholesalerAed: null,
  resellerAed: null,
  individualAed: null,
  retailEur: '',
};

function toDraft(p: AdminProduct): Draft {
  return {
    id: p.id,
    brand: p.brand,
    name: p.name,
    sizeMl: amountText(p.sizeMl),
    active: p.active,
    supplierAed: amountText(p.supplierAed),
    wholesalerAed: p.wholesalerAed,
    resellerAed: p.resellerAed,
    individualAed: p.individualAed,
    retailEur: amountText(p.retailEur),
  };
}

export function ProductsAdmin() {
  const { rate } = usePricing();
  const [products, setProducts] = useState<AdminProduct[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  // La fiche s'ouvre en haut de la liste : chaque appui sur « Modifier » l'amène à l'écran, même déjà ouverte.
  const [shown, setShown] = useState(0);
  // À la fermeture, on revient sur le parfum qu'on modifiait.
  const [backTo, setBackTo] = useState<string | null>(null);
  const rows = useRef(new Map<string, HTMLTableRowElement>());
  const [importing, setImporting] = useState(false);
  const linked = useDrop('liste');

  const open = (next: Draft) => {
    setDraft(next);
    setShown((count) => count + 1);
  };
  const close = () => {
    setBackTo(draft?.id ?? null);
    setDraft(null);
  };

  // Après le rendu : la fiche a disparu, la liste a repris sa place.
  useEffect(() => {
    if (backTo === null) return;
    const row = rows.current.get(backTo);
    if (row) {
      scrollBelowRateBar(row);
      row.querySelector<HTMLButtonElement>('.row-action button')?.focus({ preventScroll: true });
    }
    setBackTo(null);
  }, [backTo]);

  useEffect(() => watchAdminProducts(setProducts, () => setLoadError(true)), []);

  // Une liste arrivée par lien ouvre l'import, déjà rempli.
  useEffect(() => {
    if (linked.text !== null) setImporting(true);
  }, [linked.text]);

  return (
    <section aria-labelledby="produits">
      <div className="section-head">
        <h2 id="produits">Produits et prix</h2>
        <div className="actions">
          <button type="button" className="secondary" onClick={() => setImporting(true)} disabled={products === null}>
            Importer une liste
          </button>
          <button type="button" onClick={() => open(EMPTY)}>
            Ajouter un produit
          </button>
        </div>
      </div>
      {linked.unreadable && (
        <p role="alert" className="alert" data-testid="import-link-unreadable">
          Ce lien d'import est illisible ou incomplet : rien n'a été rempli. Demandez-en un nouveau, ou collez la
          liste à la main avec « Importer une liste ».{' '}
          <button type="button" className="link" onClick={linked.clear}>
            Fermer
          </button>
        </p>
      )}
      {importing && products && (
        <ImportList
          existing={products}
          linked={linked.text}
          onLinkUsed={linked.clear}
          onClose={() => {
            setImporting(false);
            linked.clear();
          }}
        />
      )}
      {draft && <ProductForm key={draft.id ?? 'new'} initial={draft} shown={shown} onClose={close} />}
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
                  <th scope="colgroup" colSpan={3} className="group">Vente à un grossiste</th>
                  <th scope="colgroup" colSpan={3} className="group">Vente à un revendeur</th>
                  <th scope="colgroup" colSpan={2} className="group">Vente directe</th>
                  <th scope="colgroup" colSpan={2} className="group">Repère</th>
                  <td />
                </tr>
                <tr>
                  <th scope="col">Produit</th>
                  <th scope="col" className="num group">Votre coût</th>
                  <th scope="col" className="num group">Prix grossiste</th>
                  <th scope="col" className="num">Votre marge</th>
                  <th scope="col" className="num">Sa marge</th>
                  <th scope="col" className="num group">Prix revendeur</th>
                  <th scope="col" className="num">Votre marge</th>
                  <th scope="col" className="num">Sa marge</th>
                  <th scope="col" className="num group">Revente conseillée</th>
                  <th scope="col" className="num">Votre marge</th>
                  <th scope="col" className="num group">Prix officiel</th>
                  <th scope="col" className="num">Écart du prix conseillé</th>
                  <th scope="col"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => {
                  const ladder = priceLadder({ ...p, officialEur: p.retailEur }, rate);
                  return (
                    <tr
                      key={p.id}
                      ref={(row) => {
                        if (row) rows.current.set(p.id, row);
                        else rows.current.delete(p.id);
                      }}
                      data-testid="admin-row"
                      className={p.active ? undefined : 'inactive'}
                    >
                      <th scope="row">
                        <span className="card-brand">{p.brand}</span>
                        <span className="product-name">
                          {p.name}
                          {p.sizeMl ? <span className="size"> {p.sizeMl} ml</span> : null}
                        </span>
                        {!p.active && <span className="hidden-badge">masqué sur le site</span>}
                      </th>
                      <td className="num group cost c-cost" data-label="Votre coût" data-testid="cell-cost">
                        {formatEur(ladder.costCents)}
                      </td>
                      <td
                        className={ladder.hasWholesalerPrice ? 'num group sale c-wprice' : 'num group sale same c-wprice'}
                        data-label="Prix grossiste"
                        data-testid="cell-wholesaler"
                        title={ladder.hasWholesalerPrice ? undefined : 'Pas de prix grossiste : le prix revendeur s’applique'}
                      >
                        {formatEur(ladder.wholesalerCents)}
                        {!ladder.hasWholesalerPrice && ladder.wholesalerCents !== null && <small> prix revendeur</small>}
                      </td>
                      <MarginCell margin={ladder.ownerOnWholesaler} label="Votre marge" area="c-wgain" testid="cell-wholesaler-margin" />
                      <MarginCell margin={ladder.wholesalerMargin} label="Marge du grossiste" area="c-wtheir" testid="cell-wholesaler-theirs" theirs />
                      <td className="num group sale c-rprice" data-label="Prix revendeur" data-testid="cell-reseller">
                        {formatEur(ladder.resellerCents)}
                      </td>
                      <MarginCell margin={ladder.ownerOnReseller} label="Votre marge" area="c-rgain" testid="cell-reseller-margin" />
                      <MarginCell margin={ladder.resellerMargin} label="Marge du revendeur" area="c-rtheir" testid="cell-reseller-theirs" theirs />
                      <td className="num group sale c-dprice" data-label="Revente conseillée" data-testid="cell-resale">
                        {formatEur(ladder.resaleCents)}
                      </td>
                      <MarginCell margin={ladder.ownerDirect} label="Votre marge" area="c-dgain" testid="cell-resale-margin" />
                      <td className="num group c-official" data-label="Prix officiel" data-testid="cell-official">
                        {formatEur(ladder.officialCents)}
                      </td>
                      <td className="num c-gap" data-label="Écart du prix conseillé" data-testid="cell-gap">
                        <GapText gap={ladder.resaleGap} />
                      </td>
                      <td className="row-action">
                        <button
                          type="button"
                          className="link"
                          aria-label={`Modifier ${productLabel(p)}`}
                          onClick={() => open(toDraft(p))}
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
              <strong>Votre marge</strong> = prix de vente − votre coût fournisseur. Le pourcentage est sa part dans
              le prix de vente.
            </li>
            <li>
              <strong>Sa marge</strong> (marge du revendeur, marge du grossiste) : ce que gagne votre client en
              revendant. Un revendeur revend au prix de revente conseillé ; un grossiste revend à ses revendeurs, au
              prix revendeur.
            </li>
            <li>
              <strong>Prix de revente conseillé</strong> : c'est aussi le prix affiché sur le site aux clients sans
              compte. L'écart le compare au prix officiel de la marque.
            </li>
            <li>
              Dans « Modifier », seul le prix fournisseur se saisit en AED ; vos prix de vente se saisissent en
              euros. Une modification arrive sur la boutique dans la minute.
            </li>
          </ul>
        </>
      )}
    </section>
  );
}

function MarginText({ margin }: { margin: Margin | null }) {
  if (margin === null) return <>—</>;
  return (
    <span className={margin.amount < 0 ? 'margin-pill negative' : 'margin-pill'}>
      {formatEur(margin.amount)} <small>{formatPct(margin.ratio)}</small>
    </span>
  );
}

/** Écart avec le prix officiel : « −50 € (−14 %) ». */
function GapText({ gap }: { gap: Gap | null }) {
  if (gap === null) return <>—</>;
  return (
    <span className={gap.amount > 0 ? 'gap-text above' : 'gap-text'}>
      {formatDeltaEur(gap.amount)} <small>({formatDeltaPct(gap.ratio)})</small>
    </span>
  );
}

function MarginCell({
  margin,
  label,
  area,
  testid,
  theirs = false,
}: {
  margin: Margin | null;
  label: string;
  area: string;
  testid: string;
  /** La marge du client, pas celle de l'admin. */
  theirs?: boolean;
}) {
  return (
    <td className={`num ${area}${theirs ? ' theirs' : ''}`} data-label={label} data-testid={testid}>
      <MarginText margin={margin} />
    </td>
  );
}

function ProductForm({
  initial,
  shown,
  onClose,
}: {
  initial: Draft;
  /** Change à chaque demande d'ouverture : la fiche revient alors à l'écran. */
  shown: number;
  onClose: () => void;
}) {
  const { rate } = usePricing();
  const form = useRef<HTMLFormElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [draft, setDraft] = useState(initial);
  // Ce que l'admin a tapé en euros dans un prix de vente ; absent tant que le champ n'est pas touché.
  const [typed, setTyped] = useState<Partial<Record<SaleKey, string>>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  // La fiche vit au-dessus de la liste : sans cela, « Modifier » sur un parfum plus bas l'ouvrait hors de l'écran.
  useEffect(() => {
    scrollBelowRateBar(form.current);
    title.current?.focus({ preventScroll: true });
  }, [shown]);

  const supplier = parseAmount(draft.supplierAed);
  const sale = {
    wholesalerAed: salePriceAed(typed.wholesalerAed, initial.wholesalerAed, rate),
    resellerAed: salePriceAed(typed.resellerAed, initial.resellerAed, rate),
    individualAed: salePriceAed(typed.individualAed, initial.individualAed, rate),
  };
  const aedOf = (key: SaleKey) => (sale[key].ok ? sale[key].aed : null);
  const wholesalerPrice = aedOf('wholesalerAed');
  const resellerPrice = aedOf('resellerAed');
  const resalePrice = aedOf('individualAed');
  const ladder = priceLadder(
    {
      supplierAed: supplier,
      wholesalerAed: wholesalerPrice,
      resellerAed: resellerPrice,
      individualAed: resalePrice,
      officialEur: parseAmount(draft.retailEur),
    },
    rate,
  );

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const prices = Object.values(sale);
    if (prices.some((price) => !price.ok && price.reason === 'invalid')) {
      setError('Un prix de vente est mal saisi : écrivez un nombre entier d’euros, sans centimes.');
      return;
    }
    if (rate === null && (prices.some((price) => !price.ok) || resellerPrice === null || resalePrice === null)) {
      setError('Le taux n’est pas disponible pour l’instant : un prix en euros ne peut pas être enregistré. Réessayez dans un instant.');
      return;
    }
    if (supplier === null || resellerPrice === null || resalePrice === null) {
      setError('Renseignez le prix fournisseur, le prix revendeur et le prix de revente conseillé.');
      return;
    }
    const optional = [draft.sizeMl, draft.retailEur];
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
        individualAed: resalePrice,
        retailEur: parseAmount(draft.retailEur),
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

  /** Un prix de vente, saisi en euros entiers. Sans taux, il ne peut être ni montré ni converti. */
  const eurField = (label: string, key: SaleKey, shownTo: string, required = true) => (
    <div className="price-row sale">
      <label>
        <span>
          {label}
          <span className="sr-only">, saisi en euros</span>
        </span>
        <span className="with-unit">
          <input
            inputMode="numeric"
            value={typed[key] ?? salePriceText(initial[key], rate)}
            onChange={(e) => setTyped((t) => ({ ...t, [key]: e.target.value }))}
            required={required && rate !== null}
            disabled={rate === null}
            data-testid={`sale-${key}`}
          />
          <span className="unit" aria-hidden="true">€</span>
        </span>
      </label>
      <p className="converted">
        <span className="muted">{shownTo}</span>
      </p>
    </div>
  );

  /** Une ligne « qui gagne quoi » : la marge de l'admin, puis celle de son client s'il y en a une. */
  const tile = (testid: string, label: string, mine: Margin | null, theirs?: { label: string; margin: Margin | null }) => (
    <p className={mine !== null && mine.amount < 0 ? 'margin-tile negative' : 'margin-tile'} data-testid={testid}>
      <span className="tile-label">{label}</span>{' '}
      <span>
        Votre marge <strong>{formatEur(mine?.amount ?? null)}</strong> ({formatPct(mine?.ratio ?? null)})
      </span>{' '}
      {theirs && (
        <span className="theirs">
          {theirs.label} <strong>{formatEur(theirs.margin?.amount ?? null)}</strong> (
          {formatPct(theirs.margin?.ratio ?? null)})
        </span>
      )}
    </p>
  );

  return (
    <form
      ref={form}
      className="form product-form"
      onSubmit={submit}
      aria-label={draft.id ? 'Modifier le produit' : 'Nouveau produit'}
    >
      <h3 ref={title} tabIndex={-1}>
        {initial.id ? `Modifier ${initial.name}` : 'Nouveau produit'}
      </h3>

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
        <legend>Vos prix</legend>
        <p className="muted">
          Le prix fournisseur se saisit en AED, vos prix de vente en euros. Ils restent indexés sur le taux
          EUR/AED{rate !== null ? ` (taux appliqué ${formatRate(rate)})` : ''} : si le taux bouge, un prix affiché
          peut bouger de quelques euros.
        </p>
        {rate === null && (
          <p className="note" role="status" data-testid="sale-no-rate">
            Le taux n'est pas disponible pour l'instant : les prix de vente ne peuvent pas être modifiés. Le reste de
            la fiche peut l'être.
          </p>
        )}
        <div className="price-rows">
          <div className="price-row">
            <label>
              <span>
                Prix fournisseur
                <span className="sr-only">, saisi en AED</span>
              </span>
              <span className="with-unit">
                <input
                  inputMode="decimal"
                  value={draft.supplierAed}
                  onChange={(e) => set({ supplierAed: e.target.value })}
                  required
                />
                <span className="unit" aria-hidden="true">AED</span>
              </span>
            </label>
            <p className="converted">
              <span data-testid="preview-supplierAed">
                soit <strong>{formatEur(ladder.costCents)}</strong>
              </span>
              <span className="muted">votre coût, vu par vous seul</span>
            </p>
          </div>
          {eurField(
            'Prix grossiste (facultatif)',
            'wholesalerAed',
            wholesalerPrice === null && sale.wholesalerAed.ok
              ? 'vide : les grossistes paient le prix revendeur'
              : 'affiché aux grossistes',
            false,
          )}
          {eurField('Prix revendeur', 'resellerAed', 'affiché aux revendeurs')}
          {eurField('Prix de revente conseillé', 'individualAed', 'affiché aux clients, sans compte')}
        </div>
      </fieldset>

      <fieldset>
        <legend>Repère, fixé en euros</legend>
        <div className="fields">
          <label>
            Prix officiel (EUR)
            <span className="with-unit">
              <input inputMode="decimal" value={draft.retailEur} onChange={(e) => set({ retailEur: e.target.value })} />
              <span className="unit" aria-hidden="true">€</span>
            </span>
            <span className="muted">Le prix public de la marque, affiché à côté du prix de revente conseillé.</span>
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend>Qui gagne quoi</legend>
        <div className="margin-tiles" data-testid="form-margins">
          {tile('tile-direct', 'Vente directe, au prix conseillé', ladder.ownerDirect)}
          {tile('tile-reseller', 'Vente à un revendeur', ladder.ownerOnReseller, {
            label: 'Sa marge',
            margin: ladder.resellerMargin,
          })}
          {ladder.hasWholesalerPrice &&
            tile('tile-wholesaler', 'Vente à un grossiste', ladder.ownerOnWholesaler, {
              label: 'Sa marge',
              margin: ladder.wholesalerMargin,
            })}
          {ladder.resaleGap && (
            <p className="margin-tile neutral" data-testid="tile-gap">
              <span className="tile-label">Prix conseillé, par rapport au prix officiel</span>{' '}
              <span>
                <strong>{formatDeltaEur(ladder.resaleGap.amount)}</strong> ({formatDeltaPct(ladder.resaleGap.ratio)})
              </span>
            </p>
          )}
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
