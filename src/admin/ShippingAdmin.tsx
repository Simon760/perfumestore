import { doc, setDoc } from 'firebase/firestore';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  SHIPPING_DOC_PATH,
  SHIPPING_GRID_FIELD,
  SHIPPING_ZONES,
  buildShippingRates,
  parseShippingGrid,
} from '@shared/shipping';
import { ShippingTable } from '../components/ShippingTable';
import { hasPendingDrop, useDrop } from '../data/drop';
import { usePricing } from '../data/pricing';
import { db } from '../firebase';
import { scrollBelowRateBar } from './scroll';

const ZONES = SHIPPING_ZONES.map((zone) => zone.label).join(', ');

/** Grille du transporteur et marge de l'admin : la boutique n'en reçoit que les tarifs finaux. */
export function ShippingAdmin() {
  const { shippingGrid, shippingRefused } = usePricing();
  const [text, setText] = useState(shippingGrid);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const linked = useDrop('livraison');
  const [received, setReceived] = useState(false);
  const [savedFromLink, setSavedFromLink] = useState(false);
  const section = useRef<HTMLElement>(null);

  // Suit la grille enregistrée tant que rien n'est en cours de saisie.
  useEffect(() => {
    if (!dirty) setText(shippingGrid);
  }, [shippingGrid, dirty]);

  // Une grille arrivée par lien remplit la zone de saisie ; elle n'est enregistrée qu'avec le bouton.
  useEffect(() => {
    if (linked.text === null) return;
    setText(linked.text);
    setDirty(true);
    setStatus('idle');
    setReceived(true);
    // Si le même lien apporte aussi une liste de parfums, c'est elle qui s'affiche en premier.
    if (!hasPendingDrop('liste')) scrollBelowRateBar(section.current);
  }, [linked.text]);

  // La grille du lien est écartée : la zone de saisie revient à la grille enregistrée.
  const discardLinked = () => {
    linked.clear();
    setReceived(false);
    setDirty(false);
    setStatus('idle');
  };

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
      // Le bouton d'une grille reçue par lien est en haut : la confirmation s'y affiche aussi.
      setSavedFromLink(received);
      setReceived(false);
      linked.clear();
    } catch {
      setStatus('error');
    }
  };

  return (
    <section aria-labelledby="livraison" ref={section}>
      <h2 id="livraison">Livraison</h2>
      <form className="form shipping-form" onSubmit={submit} aria-label="Tarifs de livraison">
        {received && (
          <div role="status" className="note linked" data-testid="shipping-linked">
            <p>
              <strong>Grille reçue par lien.</strong>{' '}
              {parsed.issues.length === 0
                ? "Rien n'est encore enregistré. Ce que verront vos clients est juste en dessous. Vous n'attendiez pas de grille ? Ne l'enregistrez pas."
                : "Elle ne peut pas être enregistrée telle quelle : le détail est plus bas."}
            </p>
            <div className="actions">
              {parsed.issues.length === 0 && (
                <button type="submit" disabled={status === 'saving'} data-testid="shipping-linked-submit">
                  Enregistrer la livraison
                </button>
              )}
              <button type="button" className="link" onClick={discardLinked}>
                Ne pas l'utiliser
              </button>
            </div>
          </div>
        )}
        {savedFromLink && status === 'saved' && (
          <p role="status" className="note ok" data-testid="shipping-linked-saved">
            Livraison enregistrée. La boutique suit dans la minute.
          </p>
        )}
        {linked.unreadable && (
          <p role="alert" className="alert" data-testid="shipping-link-unreadable">
            Ce lien est illisible ou incomplet : la grille n'a pas été remplie. Demandez-en un nouveau.{' '}
            <button type="button" className="link" onClick={linked.clear}>
              Fermer
            </button>
          </p>
        )}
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
