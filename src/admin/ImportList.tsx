import { eurToCents, formatEur, formatRate, ownerFigures } from '@shared/pricing';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { usePricing } from '../data/pricing';
import { productLabel, saveProducts, type AdminProduct } from '../data/products';
import { IMPORT_COLUMNS, parseImport, planImport } from './importList';
import { scrollBelowRateBar } from './scroll';

const EXAMPLE = 'Maison Lune ; Oud Royal ; 100 ; 260 ; ; 90€ ; 110€ ; 135';

interface Props {
  existing: AdminProduct[];
  onClose: () => void;
  /** Liste arrivée par un lien d'import : elle préremplit l'écran, rien n'est enregistré sans le bouton. */
  linked?: string | null;
  /** La liste du lien a été importée. */
  onLinkUsed?: () => void;
}

/** Colle une liste de parfums et les enregistre d'un coup. Une liste recollée met à jour, sans doublon. */
export function ImportList({ existing, onClose, linked = null, onLinkUsed }: Props) {
  const { rate } = usePricing();
  const form = useRef<HTMLFormElement>(null);
  const [text, setText] = useState(linked ?? '');
  const [received, setReceived] = useState(linked !== null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ created: number; updated: number } | null>(null);

  // Un lien ouvert alors que l'écran est déjà là remplace son contenu.
  useEffect(() => {
    if (linked === null) return;
    setText(linked);
    setReceived(true);
    setDone(null);
    scrollBelowRateBar(form.current);
  }, [linked]);

  const parsed = useMemo(() => parseImport(text, rate), [text, rate]);
  const plan = useMemo(() => planImport(parsed.rows, existing), [parsed, existing]);
  const empty = text.trim() === '';
  const count = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
  const importable = plan.drafts.length > 0 && parsed.issues.length === 0;
  const submitLabel =
    plan.drafts.length > 0 ? `Importer ${count(plan.drafts.length, 'produit', 'produits')}` : 'Importer';

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!importable) return;
    setBusy(true);
    setError('');
    try {
      await saveProducts(plan.drafts);
      setDone({ created: plan.created, updated: plan.updated });
      setText('');
      setReceived(false);
      onLinkUsed?.();
      // Le compte rendu s'affiche en haut de l'écran d'import : on y revient.
      scrollBelowRateBar(form.current);
    } catch {
      setError("L'import a échoué, rien n'a été enregistré. Réessayez.");
    }
    setBusy(false);
  };

  return (
    <form
      ref={form}
      className="form product-form import-form"
      onSubmit={submit}
      aria-label="Importer une liste de produits"
    >
      <h3>Importer une liste</h3>
      {done && (
        <p role="status" className="note ok" data-testid="import-done">
          Import terminé : {count(done.created, 'produit ajouté', 'produits ajoutés')},{' '}
          {count(done.updated, 'mis à jour', 'mis à jour')}. Les prix arrivent sur la boutique dans la minute.
        </p>
      )}
      {received && (
        <div role="status" className="note linked" data-testid="import-linked">
          <p>
            <strong>Liste reçue par lien.</strong>{' '}
            {importable
              ? `${count(parsed.rows.length, 'parfum reconnu', 'parfums reconnus')} : ${plan.created} à ajouter, ${plan.updated} déjà au catalogue, mis à jour. Rien n'est encore enregistré.`
              : "Elle ne peut pas être importée telle quelle : le détail est plus bas."}
          </p>
          <div className="actions">
            {importable && (
              <button type="submit" disabled={busy} data-testid="import-linked-submit">
                {submitLabel}
              </button>
            )}
            <button type="button" className="link" onClick={onClose}>
              Ne pas l'utiliser
            </button>
          </div>
          <p>L'aperçu des prix est juste en dessous. Vous n'attendiez pas de liste ? Ne l'importez pas.</p>
        </div>
      )}
      <p className="muted">
        Une ligne par parfum, les colonnes séparées par un point-virgule, dans cet ordre :{' '}
        <strong>{IMPORT_COLUMNS.join(' ; ')}</strong>. Les quatre prix se saisissent en AED ; écrits avec « € », ils
        sont convertis au taux appliqué{rate !== null ? ` (${formatRate(rate)})` : ''} pour s'afficher exactement à
        ce prix. Le prix grossiste peut rester vide.
      </p>
      <label>
        Liste à importer
        <textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setDone(null);
          }}
          rows={8}
          spellCheck={false}
          placeholder={EXAMPLE}
          data-testid="import-text"
        />
      </label>

      {!empty && parsed.issues.length > 0 && (
        <div role="alert" className="alert" data-testid="import-issues">
          <p>
            {count(parsed.issues.length, 'ligne à corriger', 'lignes à corriger')} avant d'importer :
          </p>
          <ul>
            {parsed.issues.map((issue) => (
              <li key={issue.line}>
                Ligne {issue.line} : {issue.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {!empty && parsed.rows.length > 0 && (
        <div className="table-wrap">
          <table className="import-preview" data-testid="import-preview">
            <caption>
              {count(parsed.rows.length, 'parfum reconnu', 'parfums reconnus')} : {plan.created} à ajouter,{' '}
              {plan.updated} déjà au catalogue, mis à jour. Prix en euros, tels qu'ils s'afficheront.
            </caption>
            <thead>
              <tr>
                <th scope="col">Produit</th>
                <th scope="col" className="num">Achat</th>
                <th scope="col" className="num">Grossiste</th>
                <th scope="col" className="num">Revendeur</th>
                <th scope="col" className="num">Revente conseillée</th>
                <th scope="col" className="num">Prix officiel</th>
              </tr>
            </thead>
            <tbody>
              {parsed.rows.map((row) => {
                const eur = (aed: number | null) => formatEur(ownerFigures(aed, null, rate).priceEurCents);
                return (
                  <tr key={row.line}>
                    <th scope="row">{productLabel(row)}</th>
                    <td className="num" data-label="Achat">{eur(row.supplierAed)}</td>
                    <td className="num" data-label="Grossiste">{eur(row.wholesalerAed)}</td>
                    <td className="num" data-label="Revendeur">{eur(row.resellerAed)}</td>
                    <td className="num" data-label="Conseillé">{eur(row.individualAed)}</td>
                    <td className="num" data-label="Officiel">
                      {row.retailEur === null ? '—' : formatEur(eurToCents(row.retailEur))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {error && <p role="alert" className="error">{error}</p>}
      <div className="actions">
        <button type="submit" disabled={busy || !importable}>
          {submitLabel}
        </button>
        <button type="button" className="link" onClick={onClose}>
          Fermer
        </button>
      </div>
    </form>
  );
}
