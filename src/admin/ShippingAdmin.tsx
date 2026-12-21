import { doc, setDoc } from 'firebase/firestore';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  SHIPPING_DOC_PATH,
  SHIPPING_GRID_FIELD,
  SHIPPING_ZONES,
  buildShippingRates,
  parseShippingGrid,
} from '@shared/shipping';
import { ShippingTable } from '../components/ShippingTable';
import { usePricing } from '../data/pricing';
import { db } from '../firebase';

const ZONES = SHIPPING_ZONES.map((zone) => zone.label).join(', ');

/** Grille du transporteur et marge de l'admin : la boutique n'en reçoit que les tarifs finaux. */
export function ShippingAdmin() {
  const { shippingGrid, shippingRefused } = usePricing();
  const [text, setText] = useState(shippingGrid);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  // Suit la grille enregistrée tant que rien n'est en cours de saisie.
  useEffect(() => {
    if (!dirty) setText(shippingGrid);
  }, [shippingGrid, dirty]);

  const parsed = useMemo(() => parseShippingGrid(text), [text]);
  const rates = useMemo(() => (parsed.cost ? buildShippingRates(parsed.cost) : null), [parsed]);
  const empty = text.trim() === '';

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (parsed.issues.length > 0) return;
    setStatus('saving');
    try {
      await setDoc(doc(db, SHIPPING_DOC_PATH), { [SHIPPING_GRID_FIELD]: text.trim() });
      setDirty(false);
      setStatus('saved');
    } catch {
      setStatus('error');
    }
  };

  return (
    <section aria-labelledby="livraison">
      <h2 id="livraison">Livraison</h2>
      <form className="form shipping-form" onSubmit={submit} aria-label="Tarifs de livraison">
        <p className="muted">
          Collez ici la grille de votre transporteur, une ligne par règle, les colonnes séparées par un
          point-virgule : le poids, puis son prix pour {ZONES}. Votre marge s'ajoute à tous les prix ; la boutique
          n'affiche que le résultat.
        </p>
        <ul className="muted format-help">
          <li>
            <code>1 ; 20 ; 23 ; 26 ; 28</code> : un colis jusqu'à 1 kg
          </li>
          <li>
            <code>6-30 ; 6 ; 6,5 ; 6,5 ; 6,5</code> : de 6 à 30 kg, prix au kilo
          </li>
          <li>
            <code>carton ; 8</code> : supplément par envoi facturé au kilo
          </li>
          <li>
            <code>marge ; 15</code> : votre marge, en %
          </li>
          <li>
            <code>info ; Livraison à domicile en 4 à 6 jours ouvrés</code> : la phrase affichée dans le panier
          </li>
        </ul>
        <label>
          Grille du transporteur
          <textarea
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setDirty(true);
              setStatus('idle');
            }}
            rows={10}
            spellCheck={false}
            data-testid="shipping-grid"
          />
        </label>

        {!empty && parsed.issues.length > 0 && (
          <div role="alert" className="alert" data-testid="shipping-issues">
            <p>
              {parsed.issues.length > 1 ? `${parsed.issues.length} lignes à corriger` : '1 ligne à corriger'} avant
              d'enregistrer :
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

        {parsed.cost && rates && (
          <div data-testid="shipping-preview">
            <p className="note">
              Ce que voient vos clients, votre marge de{' '}
              <strong data-testid="shipping-margin">{String(parsed.cost.marginPct).replace('.', ',')} %</strong>{' '}
              comprise. Un prix au colis est arrondi à l'euro supérieur.
              {parsed.cost.note ? ` Dans le panier : « ${parsed.cost.note} »` : ''}
            </p>
            <ShippingTable rates={rates} cost={parsed.cost} />
          </div>
        )}
        {empty && <p className="note">Sans grille, la boutique n'annonce aucun tarif de livraison.</p>}
        {shippingRefused && (
          <p className="alert" role="alert" data-testid="shipping-refused">
            Ces tarifs ne sont pas encore affichés sur la boutique : la base de données les refuse, parce que ses
            règles de sécurité datent d'avant la livraison. Mettez à jour les règles Firestore sur le site Firebase,
            puis rechargez cette page. En attendant, les prix des parfums continuent d'être publiés normalement.
          </p>
        )}

        <div className="actions">
          <button type="submit" disabled={!dirty || parsed.issues.length > 0 || status === 'saving'}>
            Enregistrer la livraison
          </button>
          <span role="status" className={status === 'error' ? 'error' : 'muted'}>
            {status === 'saved' && 'Enregistré. La boutique suit dans la minute.'}
            {status === 'error' && "L'enregistrement a échoué."}
          </span>
        </div>
      </form>
    </section>
  );
}
