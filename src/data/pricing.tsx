/**
 * Admin : taux, réglages et prix publiés, suivis en direct.
 *
 * Il n'y a pas de serveur : c'est ce tableau de bord qui récupère le taux
 * EUR/AED (à l'ouverture, puis à l'intervalle réglé tant qu'il reste ouvert) et
 * qui publie les prix en euros que lit la boutique. Les AED, la clé Twelve Data
 * et la marge de sécurité ne sortent pas du navigateur de l'admin.
 */
import { Timestamp, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { DEFAULT_SETTINGS, appliedRate, normalizeSettings, type FxRate, type ShopSettings } from '@shared/fx';
import {
  FX_DOC_PATH,
  KEYS_DOC_PATH,
  SETTINGS_DOC_PATH,
  fxFromDoc,
  fxToDoc,
  twelveDataKeyFromDoc,
} from '@shared/fxDoc';
import { publishStorefronts } from '@shared/publish';
import {
  PRICE_BOOK_PATH,
  STOREFRONT_PATHS,
  priceBookFromDoc,
  sameStorefront,
  storefrontFromDoc,
  storefrontToDoc,
  type Audience,
  type PriceBook,
  type Storefront,
} from '@shared/storefront';
import { runFxUpdate, standardProviders } from '@shared/updateRate';
import { db } from '../firebase';

/** Le tableau de bord regarde chaque minute s'il est l'heure de relever le taux. */
const TICK_MS = 60_000;
/** Une liste identique n'est pas réécrite deux fois de suite dans ce délai. */
const REWRITE_GUARD_MS = 30_000;

const env = import.meta.env;
// En local seulement, les essais peuvent viser de fausses API de taux.
const local = env.VITE_USE_EMULATORS === '1';
const twelveDataUrl = (local && env.VITE_FX_TWELVE_DATA_URL) || undefined;
const frankfurterUrl = (local && env.VITE_FX_FRANKFURTER_URL) || undefined;

export interface RateSync {
  /** Vrai pendant un relevé du taux. */
  running: boolean;
  /** Vrai dès qu'un premier passage est terminé depuis l'ouverture du tableau de bord. */
  ranOnce: boolean;
  /** Erreur du dernier passage, s'il a échoué sur toutes les sources. */
  error: string | null;
}

export interface Pricing {
  /** Dernier taux connu ; null tant qu'aucun n'a été lu. */
  fx: FxRate | null;
  settings: ShopSettings;
  /** Clé Twelve Data enregistrée, vide s'il n'y en a pas. */
  twelveDataKey: string;
  /** Taux appliqué aux prix, marge de sécurité comprise. */
  rate: number | null;
  /** Vrai dès la première lecture terminée, qu'elle ait trouvé un taux ou non. */
  ready: boolean;
  nowMs: number;
  sync: RateSync;
  /** Vrai si la dernière publication des prix en euros a échoué. */
  publishFailed: boolean;
  /** Relève le taux tout de suite, sans attendre l'intervalle. */
  refreshNow: () => void;
}

const PricingContext = createContext<Pricing | null>(null);

type Source = 'fx' | 'settings' | 'book' | Audience | 'keys';
const SOURCES: Source[] = ['fx', 'settings', 'book', 'public', 'reseller', 'keys'];

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function AdminPricingProvider({ children }: { children: ReactNode }) {
  const [fx, setFx] = useState<FxRate | null>(null);
  const [settings, setSettings] = useState<ShopSettings>(DEFAULT_SETTINGS);
  const [twelveDataKey, setTwelveDataKey] = useState('');
  const [ready, setReady] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [sync, setSync] = useState<RateSync>({ running: false, ranOnce: false, error: null });
  const [publishFailed, setPublishFailed] = useState(false);
  const refresh = useRef<() => void>(() => {});

  useEffect(() => {
    let stopped = false;
    // Dernier état lu en base. Le relevé et la publication partent de là, sans relire.
    const live = {
      fx: null as FxRate | null,
      settings: DEFAULT_SETTINGS,
      book: {} as PriceBook,
      published: { public: null, reseller: null } as Record<Audience, Storefront | null>,
      apiKey: '',
    };
    const loaded = new Set<Source>();
    const allLoaded = () => SOURCES.every((source) => loaded.has(source));

    // --- Publication des prix en euros -------------------------------------
    let publishing = false;
    let publishAgain = false;
    let recheck: ReturnType<typeof setTimeout> | undefined;
    const lastWrite: Partial<Record<Audience, { storefront: Storefront; atMs: number }>> = {};

    const publish = async () => {
      if (stopped || !allLoaded()) return;
      if (publishing) {
        publishAgain = true;
        return;
      }
      publishing = true;
      try {
        do {
          publishAgain = false;
          await publishStorefronts({
            load: async () => ({
              fx: live.fx,
              settings: live.settings,
              book: live.book,
              published: { ...live.published },
            }),
            save: async (audience, storefront) => {
              // Garde-fou : jamais deux écritures identiques coup sur coup, quoi qu'il arrive.
              const last = lastWrite[audience];
              if (last && Date.now() - last.atMs < REWRITE_GUARD_MS && sameStorefront(last.storefront, storefront)) {
                clearTimeout(recheck);
                recheck = setTimeout(() => void publish(), REWRITE_GUARD_MS);
                return;
              }
              lastWrite[audience] = { storefront, atMs: Date.now() };
              await setDoc(doc(db, STOREFRONT_PATHS[audience]), {
                ...storefrontToDoc(storefront, (ms) => Timestamp.fromMillis(ms)),
                publishedAt: Timestamp.now(),
              });
            },
          });
        } while (publishAgain && !stopped);
        if (!stopped) setPublishFailed(false);
      } catch {
        if (!stopped) setPublishFailed(true);
      } finally {
        publishing = false;
      }
    };

    // --- Relevé du taux ----------------------------------------------------
    let busy = false;
    const cycle = async (force: boolean) => {
      if (stopped || busy || !allLoaded()) return;
      if (navigator.onLine === false) {
        setSync({ running: false, ranOnce: true, error: 'cet appareil est hors connexion' });
        return;
      }
      busy = true;
      setSync((s) => ({ ...s, running: true }));
      let error: string | null = null;
      try {
        const result = await runFxUpdate({
          nowMs: Date.now(),
          force,
          providers: standardProviders({ apiKey: live.apiKey, twelveDataUrl, frankfurterUrl }),
          store: {
            loadRate: async () => live.fx,
            loadSettings: async () => live.settings,
            saveRate: async (rate) => {
              await setDoc(doc(db, FX_DOC_PATH), fxToDoc(rate, (ms) => Timestamp.fromMillis(ms)));
            },
            saveFailure: async (failure) => {
              await setDoc(
                doc(db, FX_DOC_PATH),
                {
                  lastAttemptAt: Timestamp.fromMillis(failure.lastAttemptMs),
                  lastError: failure.lastError,
                  consecutiveFailures: failure.consecutiveFailures,
                },
                { merge: true },
              );
            },
          },
        });
        if (result.outcome === 'failed') error = result.error;
      } catch {
        error = "le taux n'a pas pu être enregistré";
      } finally {
        busy = false;
        if (!stopped) setSync({ running: false, ranOnce: true, error });
      }
    };
    refresh.current = () => void cycle(true);

    // --- Lecture en direct -------------------------------------------------
    let started = false;
    const watch = (path: string, source: Source, apply: (data: unknown) => void) =>
      onSnapshot(
        doc(db, path),
        { includeMetadataChanges: true },
        (snap) => {
          // Tant que la base n'a pas répondu, un document « absent » ne veut rien dire :
          // on ne publie jamais à partir d'une lecture hors ligne.
          if (snap.metadata.fromCache && !loaded.has(source)) return;
          loaded.add(source);
          apply(snap.data());
          if (!allLoaded()) return;
          if (!started) {
            started = true;
            void cycle(false);
          }
          void publish();
        },
        () => {
          if (!stopped) setPublishFailed(true);
        },
      );

    const stops = [
      watch(FX_DOC_PATH, 'fx', (data) => {
        live.fx = fxFromDoc(data);
        const next = live.fx;
        setFx((prev) => (sameJson(prev, next) ? prev : next));
        setReady(true);
        setNowMs(Date.now());
      }),
      watch(SETTINGS_DOC_PATH, 'settings', (data) => {
        const before = live.settings;
        live.settings = normalizeSettings(data);
        const next = live.settings;
        setSettings((prev) => (sameJson(prev, next) ? prev : next));
        // Un intervalle raccourci s'applique sans attendre la minute suivante.
        if (started && before.fxIntervalMinutes !== next.fxIntervalMinutes) void cycle(false);
      }),
      watch(PRICE_BOOK_PATH, 'book', (data) => {
        live.book = priceBookFromDoc(data);
      }),
      watch(STOREFRONT_PATHS.public, 'public', (data) => {
        live.published.public = storefrontFromDoc(data);
      }),
      watch(STOREFRONT_PATHS.reseller, 'reseller', (data) => {
        live.published.reseller = storefrontFromDoc(data);
      }),
      watch(KEYS_DOC_PATH, 'keys', (data) => {
        const before = live.apiKey;
        live.apiKey = twelveDataKeyFromDoc(data);
        setTwelveDataKey(live.apiKey);
        // Une clé ajoutée ou changée est essayée tout de suite.
        if (started && before !== live.apiKey) void cycle(true);
      }),
    ];

    const tick = setInterval(() => void cycle(false), TICK_MS);
    const clock = setInterval(() => setNowMs(Date.now()), 15_000);
    const wake = () => {
      if (document.visibilityState === 'visible') void cycle(false);
    };
    const online = () => {
      void cycle(false);
      void publish();
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', online);

    return () => {
      stopped = true;
      refresh.current = () => {};
      stops.forEach((stop) => stop());
      clearInterval(tick);
      clearInterval(clock);
      clearTimeout(recheck);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', online);
    };
  }, []);

  const value = useMemo<Pricing>(
    () => ({
      fx,
      settings,
      twelveDataKey,
      rate: fx ? appliedRate(fx.rate, settings.marginPct) : null,
      ready,
      nowMs,
      sync,
      publishFailed,
      refreshNow: () => refresh.current(),
    }),
    [fx, settings, twelveDataKey, ready, nowMs, sync, publishFailed],
  );

  return <PricingContext.Provider value={value}>{children}</PricingContext.Provider>;
}

export function usePricing(): Pricing {
  const value = useContext(PricingContext);
  if (!value) throw new Error('usePricing doit être appelé sous AdminPricingProvider');
  return value;
}
