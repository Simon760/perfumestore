/** Admin : taux de marché et réglages, suivis en direct. */
import { doc, onSnapshot } from 'firebase/firestore';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { DEFAULT_SETTINGS, appliedRate, normalizeSettings, type FxRate, type ShopSettings } from '@shared/fx';
import { FX_DOC_PATH, SETTINGS_DOC_PATH, fxFromDoc } from '@shared/fxDoc';
import { db } from '../firebase';

export interface Pricing {
  /** Dernier taux connu ; null tant qu'aucun n'a été lu. */
  fx: FxRate | null;
  settings: ShopSettings;
  /** Taux appliqué aux prix, marge de sécurité comprise. */
  rate: number | null;
  /** Vrai dès la première lecture terminée, qu'elle ait trouvé un taux ou non. */
  ready: boolean;
  nowMs: number;
}

const PricingContext = createContext<Pricing | null>(null);

export function AdminPricingProvider({ children }: { children: ReactNode }) {
  const [fx, setFx] = useState<FxRate | null>(null);
  const [settings, setSettings] = useState<ShopSettings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const stopFx = onSnapshot(doc(db, FX_DOC_PATH), (snap) => {
      const next = fxFromDoc(snap.data());
      setFx((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
      setReady(true);
      setNowMs(Date.now());
    });
    const stopSettings = onSnapshot(doc(db, SETTINGS_DOC_PATH), (snap) => {
      const next = normalizeSettings(snap.data());
      setSettings((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    });
    const clock = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => {
      stopFx();
      stopSettings();
      clearInterval(clock);
    };
  }, []);

  const value = useMemo<Pricing>(
    () => ({ fx, settings, rate: fx ? appliedRate(fx.rate, settings.marginPct) : null, ready, nowMs }),
    [fx, settings, ready, nowMs],
  );

  return <PricingContext.Provider value={value}>{children}</PricingContext.Provider>;
}

export function usePricing(): Pricing {
  const value = useContext(PricingContext);
  if (!value) throw new Error('usePricing doit être appelé sous AdminPricingProvider');
  return value;
}
