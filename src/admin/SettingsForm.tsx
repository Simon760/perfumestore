import { doc, setDoc } from 'firebase/firestore';
import { useEffect, useState, type FormEvent } from 'react';
import {
  FX_INTERVAL_CHOICES,
  MAX_MARGIN_PCT,
  appliedRate,
  normalizeSettings,
  type Rounding,
  type ShopSettings,
} from '@shared/fx';
import { SETTINGS_DOC_PATH } from '@shared/fxDoc';
import { aedToEurCents, formatEur } from '@shared/pricing';
import { usePricing } from '../data/pricing';
import { db } from '../firebase';
import { parseAmount } from './amounts';

const FREE_DAILY_CREDITS = 800;

export function SettingsForm() {
  const { settings, fx } = usePricing();
  const [draft, setDraft] = useState({ ...settings, marginPct: String(settings.marginPct).replace('.', ',') });
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  // Suit les réglages enregistrés tant que rien n'est en cours de saisie.
  useEffect(() => {
    if (!dirty) setDraft({ ...settings, marginPct: String(settings.marginPct).replace('.', ',') });
  }, [settings, dirty]);

  const change = (patch: Partial<typeof draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setDirty(true);
    setStatus('idle');
  };

  const margin = parseAmount(draft.marginPct);
  const marginValid = margin !== null && margin >= 0 && margin <= MAX_MARGIN_PCT;
  const callsPerDay = Math.round((24 * 60) / draft.fxIntervalMinutes);
  const example =
    fx && marginValid ? aedToEurCents(1000, appliedRate(fx.rate, margin), draft.rounding) : null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!marginValid) return;
    setStatus('saving');
    const next: ShopSettings = normalizeSettings({ ...draft, marginPct: margin });
    try {
      await setDoc(doc(db, SETTINGS_DOC_PATH), next);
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

        <fieldset>
          <legend>Arrondi des prix en euros</legend>
          {(['cent', 'euro'] as Rounding[]).map((value) => (
            <label key={value} className="inline">
              <input
                type="radio"
                name="rounding"
                checked={draft.rounding === value}
                onChange={() => change({ rounding: value })}
              />
              {value === 'cent' ? 'Au centime' : "À l'euro"}
            </label>
          ))}
        </fieldset>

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
          <span id="intervalle-aide" className={callsPerDay > FREE_DAILY_CREDITS ? 'warn' : 'muted'}>
            Soit {callsPerDay} appels par jour en semaine.{' '}
            {callsPerDay > FREE_DAILY_CREDITS
              ? `Au-delà des ${FREE_DAILY_CREDITS} appels quotidiens du plan gratuit de Twelve Data : il faut un plan payant.`
              : `Le plan gratuit de Twelve Data en permet ${FREE_DAILY_CREDITS}.`}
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

        <p className="muted" data-testid="settings-example">
          Exemple avec ces réglages : 1 000 AED s'affichent {formatEur(example, draft.rounding === 'euro')}.
        </p>

        <div className="actions">
          <button type="submit" disabled={!dirty || !marginValid || status === 'saving'}>
            Enregistrer
          </button>
          <span role="status" className={status === 'error' ? 'error' : 'muted'}>
            {status === 'saved' && 'Enregistré. Les prix du site suivent sous une minute.'}
            {status === 'error' && "L'enregistrement a échoué."}
          </span>
        </div>
      </form>
    </section>
  );
}
