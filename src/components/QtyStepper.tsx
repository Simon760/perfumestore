interface Props {
  qty: number;
  /** Nom du produit, pour les libellés lus par les lecteurs d'écran. */
  label: string;
  onChange(qty: number): void;
}

const MAX_QTY = 999;

/** Quantité d'une ligne du panier : boutons − et +, ou saisie directe pour les grosses commandes. */
export function QtyStepper({ qty, label, onChange }: Props) {
  return (
    <div className="stepper" role="group" aria-label={`Quantité de ${label}`}>
      <button type="button" className="step" aria-label="Retirer un exemplaire" disabled={qty <= 1} onClick={() => onChange(qty - 1)}>
        −
      </button>
      <input
        className="qty"
        inputMode="numeric"
        pattern="[0-9]*"
        value={qty}
        aria-label={`Quantité de ${label}`}
        onFocus={(e) => e.target.select()}
        onChange={(e) => onChange(Math.min(MAX_QTY, Math.max(1, Number(e.target.value.replace(/\D/g, '')) || 1)))}
      />
      <button type="button" className="step" aria-label="Ajouter un exemplaire" disabled={qty >= MAX_QTY} onClick={() => onChange(qty + 1)}>
        +
      </button>
    </div>
  );
}
