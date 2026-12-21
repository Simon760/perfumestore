// Avant la mise en ligne : la configuration web Firebase est-elle renseignée ?
// Sans elle le site se construit quand même, mais sur un projet de démonstration
// qui n'existe pas en ligne : mieux vaut s'arrêter avec un message clair.
import { loadEnv } from 'vite';

const KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_APP_ID',
];

const env = loadEnv('production', process.cwd(), 'VITE_FIREBASE_');
const missing = KEYS.filter((key) => !env[key]?.trim());

if (missing.length > 0) {
  const message =
    `Configuration Firebase incomplète (${missing.join(', ')}). ` +
    'Remplissez le fichier .env.production avec les valeurs de la console Firebase : ' +
    'Paramètres du projet, Vos applications.';
  console.error(process.env.GITHUB_ACTIONS ? `::error file=.env.production::${message}` : message);
  process.exit(1);
}

console.log(`Configuration Firebase : projet ${env.VITE_FIREBASE_PROJECT_ID}.`);
