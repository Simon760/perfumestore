/**
 * Taux et réglages courants, partagés par toutes les pages.
 * Boutique : relecture toutes les 60 secondes, sans recharger la page.
 * Admin : écoute en direct.
 */
import { doc, getDocFromServer, onSnapshot } from 'firebase/firestore';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { DEFAULT_SETTINGS, appliedRate, normalizeSettings, type FxRate, type ShopSettings } from '@shared/fx';
import { FX_DOC_PATH, SETTINGS_DOC_PATH, fxFromDoc } from '@shared/fxDoc';
import { aedToEurCents } from '@shared/pricing';
import { db } from '../firebase';

export const REFRESH_MS = 60_000;

export interface Pricing {
  /** Dernier taux connu ; null tant qu'aucun n'a été lu. */
  fx: FxRate | null;
  settings: ShopSettings;
  /** Taux appliqué aux prix, marge de sécurité comprise. */
  rate: number | null;
  /** Vrai dès la première lecture terminée, qu'elle ait trouvé un taux ou non. */
  ready: boolean;
  nowMs: number;
  /** Prix client en centimes d'euro, à l'arrondi réglé. */
  toEurCents(aed: number | null | undefined): number | null;
}

const PricingContext = createContext<Pricing | null>(null);

function sameFx(a: FxRate | null, b: FxRate | null): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function PricingProvider({ live, children }: { live: boolean; children: ReactNode }) {
  const [fx, setFx] = useState<FxRate | null>(null);
  const [settings, setSettings] = useState<ShopSettings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const lastRefresh = useRef(0);

  useEffect(() => {
    // Ne remplace l'état que si la valeur a changé : rien ne se redessine pour rien.
    const applyFx = (next: FxRate | null) => setFx((prev) => (sameFx(prev, next) ? prev : next));
    const applySettings = (next: ShopSettings) =>
      setSettings((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));

    if (live) {
      const stopFx = onSnapshot(doc(db, FX_DOC_PATH), (snap) => {
        applyFx(fxFromDoc(snap.data()));
        setReady(true);
        setNowMs(Date.now());
      });
      const stopSettings = onSnapshot(doc(db, SETTINGS_DOC_PATH), (snap) =>
        applySettings(normalizeSettings(snap.data())),
      );
      const clock = setInterval(() => setNowMs(Date.now()), 15_000);
      return () => {
        stopFx();
        stopSettings();
        clearInterval(clock);
      };
    }

    let cancelled = false;
    const refresh = async () => {
      lastRefresh.current = Date.now();
      try {
        const [fxSnap, settingsSnap] = await Promise.all([
          getDocFromServer(doc(db, FX_DOC_PATH)),
          getDocFromServer(doc(db, SETTINGS_DOC_PATH)),
        ]);
        if (cancelled) return;
        applyFx(fxFromDoc(fxSnap.data()));
        applySettings(normalizeSettings(settingsSnap.data()));
      } catch {
        // Lecture impossible : on garde le dernier taux affiché.
      }
      if (cancelled) return;
      setReady(true);
      setNowMs(Date.now());
    };
    void refresh();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastRefresh.current >= REFRESH_MS) void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [live]);

  const value = useMemo<Pricing>(() => {
    const rate = fx ? appliedRate(fx.rate, settings.marginPct) : null;
    return {
      fx,
      settings,
      rate,
      ready,
      nowMs,
      toEurCents: (aed) => (rate === null || aed == null ? null : aedToEurCents(aed, rate, settings.rounding)),
    };
  }, [fx, settings, ready, nowMs]);

  return <PricingContext.Provider value={value}>{children}</PricingContext.Provider>;
}

export function usePricing(): Pricing {
  const value = useContext(PricingContext);
  if (!value) throw new Error('usePricing doit être appelé sous PricingProvider');
  return value;
}
