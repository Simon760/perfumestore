/**
 * Prix de la boutique, en euros, tels que le tableau de bord de l'admin les a publiés.
 * Relus toutes les 60 secondes, sans recharger la page. Le navigateur d'un
 * client ne reçoit ni montant en AED ni clé d'API : il ne lit que ce document.
 */
import { doc, getDocFromServer } from 'firebase/firestore';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { audienceOf } from '@shared/roles';
import { STOREFRONT_PATHS, sameStorefront, storefrontFromDoc, type Audience, type Storefront } from '@shared/storefront';
import { db } from '../firebase';
import { useAuth } from './auth';

export const REFRESH_MS = 60_000;

export interface StorefrontState {
  /** Prix publiés ; null tant qu'ils ne sont pas lus, ou si aucun n'a encore été publié. */
  storefront: Storefront | null;
  /** Vrai dès la première lecture terminée, qu'elle ait trouvé des prix ou non. */
  ready: boolean;
  nowMs: number;
  /** Liste de prix affichée : celle du statut du compte ; retail sans compte. */
  audience: Audience;
  /** L'admin peut regarder la boutique comme la voit chaque statut ; null pour tous les autres. */
  setPreview: ((audience: Audience) => void) | null;
}

const StorefrontContext = createContext<StorefrontState | null>(null);

interface Loaded {
  audience: Audience;
  storefront: Storefront | null;
}

export function StorefrontProvider({ paused, children }: { paused: boolean; children: ReactNode }) {
  const { role, loading } = useAuth();
  const [preview, setPreview] = useState<Audience>(() => audienceOf('admin'));
  const audience: Audience = role === 'admin' ? preview : audienceOf(role);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const lastRefresh = useRef(0);

  useEffect(() => {
    if (loading || paused) return;
    let cancelled = false;
    const refresh = async () => {
      lastRefresh.current = Date.now();
      try {
        const snap = await getDocFromServer(doc(db, STOREFRONT_PATHS[audience]));
        if (cancelled) return;
        const next = storefrontFromDoc(snap.data());
        // Ne remplace l'état que si un prix ou le taux a changé : rien ne se redessine pour rien.
        setLoaded((prev) =>
          prev && prev.audience === audience && sameStorefront(prev.storefront, next)
            ? prev
            : { audience, storefront: next },
        );
      } catch {
        if (cancelled) return;
        // Lecture impossible : on garde les derniers prix affichés.
        setLoaded((prev) => (prev && prev.audience === audience ? prev : { audience, storefront: null }));
      }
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
  }, [audience, loading, paused]);

  const value = useMemo<StorefrontState>(() => {
    // Après une connexion, les prix de l'ancien public ne sont plus montrés.
    const current = loaded && loaded.audience === audience ? loaded : null;
    return {
      storefront: current?.storefront ?? null,
      ready: current !== null,
      nowMs,
      audience,
      setPreview: role === 'admin' ? setPreview : null,
    };
  }, [loaded, audience, nowMs, role]);

  return <StorefrontContext.Provider value={value}>{children}</StorefrontContext.Provider>;
}

export function useStorefront(): StorefrontState {
  const value = useContext(StorefrontContext);
  if (!value) throw new Error('useStorefront doit être appelé sous StorefrontProvider');
  return value;
}
