import { doc, setDoc } from 'firebase/firestore';
import { useEffect, useState, type FormEvent } from 'react';
import { FX_INTERVAL_CHOICES, MAX_MARGIN_PCT, appliedRate, normalizeSettings, type ShopSettings } from '@shared/fx';
import { KEYS_DOC_PATH, SETTINGS_DOC_PATH, TWELVE_DATA_KEY_FIELD } from '@shared/fxDoc';
import { aedToEur, formatEur } from '@shared/pricing';
import { usePricing } from '../data/pricing';
import { db } from '../firebase';
import { parseAmount } from './amounts';

const FREE_DAILY_CREDITS = 800;

export function SettingsForm() {
  const { settings, twelveDataKey, fx } = usePricing();
  const [draft, setDraft] = useState({
    ...settings,
    marginPct: String(settings.marginPct).replace('.', ','),
    twelveDataKey,
  });
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  // Suit les réglages enregistrés tant que rien n'est en cours de saisie.
  useEffect(() => {
    if (!dirty) setDraft({ ...settings, marginPct: String(settings.marginPct).replace('.', ','), twelveDataKey });
  }, [settings, twelveDataKey, dirty]);

  const change = (patch: Partial<typeof draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setDirty(true);
    setStatus('idle');
  };

  const margin = parseAmount(draft.marginPct);
  const marginValid = margin !== null && margin >= 0 && margin <= MAX_MARGIN_PCT;
  const callsPerDay = Math.round((24 * 60) / draft.fxIntervalMinutes);
  const example = fx && marginValid ? aedToEur(1000, appliedRate(fx.rate, margin)) : null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!marginValid) return;
    setStatus('saving');
    const next: ShopSettings = normalizeSettings({ ...draft, marginPct: margin });
    const key = draft.twelveDataKey.trim();
    try {
      await setDoc(doc(db, SETTINGS_DOC_PATH), next);
      // La clé va dans un document à part, que seul l'admin peut lire.
      if (key !== twelveDataKey) await setDoc(doc(db, KEYS_DOC_PATH), { [TWELVE_DATA_KEY_FIELD]: key });
      setDirty(false);
      setStatus('saved');
    } catch {
      setStatus('error');
    }
  };

  return (
    <section aria-labelledby="reglages">
      <h2 id="reglages">Réglages</h2>
      <form className="form settings" onSubmit={submit}>
        <label>
          Marge de sécurité sur le taux (%)
          <input
            inputMode="decimal"
            value={draft.marginPct}
            onChange={(e) => change({ marginPct: e.target.value })}
            aria-invalid={!marginValid}
            aria-describedby="marge-aide"
          />
          <span id="marge-aide" className="muted">
            De 0 à {MAX_MARGIN_PCT} %. Couvre vos frais de conversion : le taux appliqué baisse d'autant, les prix en
            euros montent d'autant.
          </span>
        </label>

        <label>
          Mise à jour du taux
          <select
            value={draft.fxIntervalMinutes}
            onChange={(e) => change({ fxIntervalMinutes: Number(e.target.value) })}
            aria-describedby="intervalle-aide"
          >
            {FX_INTERVAL_CHOICES.map((minutes) => (
              <option key={minutes} value={minutes}>
                {minutes === 1 ? 'Toutes les minutes' : `Toutes les ${minutes} minutes`}
              </option>
            ))}
          </select>
          <span id="intervalle-aide" className="muted" data-testid="interval-help">
            C'est ce tableau de bord qui relève le taux : à son ouverture, puis à cet intervalle tant qu'il reste
            ouvert sur l'un de vos appareils. Fermé, la boutique garde ses derniers prix et affiche l'heure du taux.
          </span>
        </label>

        <label>
          Clé Twelve Data
          <input
            value={draft.twelveDataKey}
            onChange={(e) => change({ twelveDataKey: e.target.value })}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            aria-describedby="cle-aide"
          />
          <span id="cle-aide" className={draft.twelveDataKey.trim() && callsPerDay > FREE_DAILY_CREDITS ? 'warn' : 'muted'}>
            Facultative, pour le taux en direct. Seuls les comptes admin peuvent la lire : elle n'est ni dans le code
            du site ni envoyée aux clients. Sans clé, le taux est celui de référence de la BCE, publié une fois par
            jour ouvré.{' '}
            {draft.twelveDataKey.trim() &&
              (callsPerDay > FREE_DAILY_CREDITS
                ? `Tableau de bord ouvert toute la journée, cet intervalle fait ${callsPerDay} appels : plus que les ${FREE_DAILY_CREDITS} appels quotidiens du plan gratuit.`
                : `Tableau de bord ouvert toute la journée, cet intervalle fait ${callsPerDay} appels ; le plan gratuit en permet ${FREE_DAILY_CREDITS} par jour.`)}
          </span>
        </label>

        <label>
          Numéro WhatsApp des commandes
          <input
            type="tel"
            value={draft.whatsappNumber}
            onChange={(e) => change({ whatsappNumber: e.target.value })}
            placeholder="+971 50 000 0000"
          />
        </label>

        <p className="note" data-testid="settings-example">
          Exemple avec ces réglages : un prix saisi à 1 000 AED s'affiche {formatEur(example === null ? null : example * 100)}.
          Les prix sont toujours arrondis à l'euro supérieur.
        </p>

        <div className="actions">
          <button type="submit" disabled={!dirty || !marginValid || status === 'saving'}>
            Enregistrer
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
