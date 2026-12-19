/**
 * Tâche planifiée, chaque minute :
 * 1. récupère le taux EUR/AED quand c'est l'heure (l'intervalle se règle dans
 *    l'admin, document settings/shop, sans redéploiement) et l'enregistre ;
 * 2. republie les prix en euros de la boutique s'ils ont changé : nouveau taux,
 *    prix ou réglage modifié dans l'admin.
 */
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { defineSecret } from 'firebase-functions/params';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { normalizeSettings } from '../../shared/fx';
import { FX_DOC_PATH, SETTINGS_DOC_PATH, fxFromDoc, fxToDoc } from '../../shared/fxDoc';
import {
  FRANKFURTER_URL,
  TWELVE_DATA_URL,
  fetchFrankfurterPeg,
  fetchTwelveData,
  httpGet,
} from './providers';
import {
  PRICE_BOOK_PATH,
  STOREFRONT_PATHS,
  priceBookFromDoc,
  storefrontFromDoc,
  storefrontToDoc,
} from '../../shared/storefront';
import { publishStorefronts, type PublishStore } from './publish';
import { runFxUpdate, type FxStore, type Provider } from './updateRate';

initializeApp();

const TWELVE_DATA_API_KEY = defineSecret('TWELVE_DATA_API_KEY');

// En local seulement, l'émulateur peut viser de fausses API.
const emulated = process.env.FUNCTIONS_EMULATOR === 'true';
const twelveDataUrl = (emulated && process.env.FX_TWELVE_DATA_URL) || TWELVE_DATA_URL;
const frankfurterUrl = (emulated && process.env.FX_FRANKFURTER_URL) || FRANKFURTER_URL;

function firestoreStore(): FxStore {
  const db = getFirestore();
  const ts = (ms: number) => Timestamp.fromMillis(ms);
  return {
    async loadRate() {
      return fxFromDoc((await db.doc(FX_DOC_PATH).get()).data());
    },
    async loadSettings() {
      return normalizeSettings((await db.doc(SETTINGS_DOC_PATH).get()).data());
    },
    async saveRate(rate) {
      await db.doc(FX_DOC_PATH).set(fxToDoc(rate, ts));
    },
    async saveFailure(failure) {
      await db.doc(FX_DOC_PATH).set(
        {
          lastAttemptAt: ts(failure.lastAttemptMs),
          lastError: failure.lastError,
          consecutiveFailures: failure.consecutiveFailures,
        },
        { merge: true },
      );
    },
  };
}

function publishStore(): PublishStore {
  const db = getFirestore();
  return {
    async load() {
      const [fx, settings, book, forPublic, forResellers] = await db.getAll(
        db.doc(FX_DOC_PATH),
        db.doc(SETTINGS_DOC_PATH),
        db.doc(PRICE_BOOK_PATH),
        db.doc(STOREFRONT_PATHS.public),
        db.doc(STOREFRONT_PATHS.reseller),
      );
      return {
        fx: fxFromDoc(fx.data()),
        settings: normalizeSettings(settings.data()),
        book: priceBookFromDoc(book.data()),
        published: {
          public: storefrontFromDoc(forPublic.data()),
          reseller: storefrontFromDoc(forResellers.data()),
        },
      };
    },
    async save(audience, storefront) {
      await db.doc(STOREFRONT_PATHS[audience]).set({
        ...storefrontToDoc(storefront, (ms) => Timestamp.fromMillis(ms)),
        publishedAt: Timestamp.now(),
      });
    },
  };
}

function providers(apiKey: string): Provider[] {
  const get = httpGet();
  const configured = apiKey !== '' && apiKey.toLowerCase() !== 'none';
  return [
    {
      id: 'twelvedata',
      fetch: (nowMs) =>
        configured
          ? fetchTwelveData(get, apiKey, nowMs, twelveDataUrl)
          : Promise.reject(new Error('clé Twelve Data non configurée')),
    },
    {
      id: 'frankfurter-peg',
      fetch: (nowMs) => fetchFrankfurterPeg(get, nowMs, frankfurterUrl),
      // Un taux par jour ouvré : inutile de solliciter ce service gratuit plus de deux fois par heure.
      reuseForMs: 30 * 60_000,
    },
  ];
}

export const updateFxRate = onSchedule(
  {
    schedule: 'every 1 minutes',
    region: 'europe-west1',
    secrets: [TWELVE_DATA_API_KEY],
    timeoutSeconds: 40,
    memory: '256MiB',
    retryCount: 0,
    maxInstances: 1,
  },
  async () => {
    try {
      const result = await runFxUpdate({
        nowMs: Date.now(),
        store: firestoreStore(),
        providers: providers((TWELVE_DATA_API_KEY.value() ?? '').trim()),
        log: (message) => logger.warn(message),
      });
      if (result.outcome === 'updated') {
        logger.info(`EUR/AED ${result.rate.rate} (${result.rate.source})`);
      } else if (result.outcome === 'failed') {
        logger.error(`Taux non mis à jour, dernier taux conservé : ${result.error}`);
      }
    } catch (err) {
      // Les prix sont republiés quand même, avec le dernier taux enregistré.
      logger.error('Mise à jour du taux interrompue', err);
    }
    const written = await publishStorefronts(publishStore());
    if (written.length > 0) logger.info(`Prix en euros publiés : ${written.join(', ')}`);
  },
);
