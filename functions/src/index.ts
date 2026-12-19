/**
 * Tâche planifiée : récupère le taux EUR/AED et l'enregistre dans Firestore.
 * Elle tourne chaque minute ; l'intervalle réel se règle dans l'admin
 * (document settings/shop), sans redéploiement.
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
  },
);
