// Remplit les émulateurs locaux avec des données de démonstration.
// Ne touche jamais un vrai projet : les deux variables ci-dessous forcent l'émulateur.
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';

const { initializeApp } = await import('firebase-admin/app');
const { getAuth } = await import('firebase-admin/auth');
const { getFirestore, Timestamp } = await import('firebase-admin/firestore');

initializeApp({ projectId: 'demo-perfumestore' });
const auth = getAuth();
const db = getFirestore();

const PASSWORD = 'demo1234';
const accounts = [
  { email: 'admin@demo.test', name: 'Admin', role: 'admin' },
  { email: 'revendeur@demo.test', name: 'Boutique Lina', role: 'reseller' },
];
for (const account of accounts) {
  const user = await auth
    .getUserByEmail(account.email)
    .catch(() => auth.createUser({ email: account.email, password: PASSWORD, displayName: account.name }));
  await db.doc(`users/${user.uid}`).set(account);
}

await db.doc('settings/shop').set({
  marginPct: 0,
  rounding: 'cent',
  fxIntervalMinutes: 2,
  whatsappNumber: '+971500000000',
});

// Prix saisis en AED : fournisseur, revendeur, particulier. Retail et revente conseillée en EUR.
const products = [
  ['oud-royal-100', 'Maison Lune', 'Oud Royal', 100, 250, 350, 420, 135, 119],
  ['fleur-de-minuit-50', 'Maison Lune', 'Fleur de Minuit', 50, 150, 210, 260, 85, 75],
  ['cedre-blanc-100', 'Atelier Sillage', 'Cèdre Blanc', 100, 190, 265, 320, 105, 92],
  ['ambre-dore-75', 'Atelier Sillage', 'Ambre Doré', 75, 310, 430, 520, 170, 149],
];
for (const [id, brand, name, sizeMl, supplier, reseller, individual, retailEur, resaleEur] of products) {
  await db.doc(`products/${id}`).set({ brand, name, sizeMl, active: true, priceIndividualAed: individual, retailEur });
  await db.doc(`resellerPrices/${id}`).set({ priceAed: reseller, suggestedResaleEur: resaleEur });
  await db.doc(`supplierPrices/${id}`).set({ priceAed: supplier });
}

// Un taux de départ, pour voir des prix sans attendre la tâche planifiée.
if (!process.argv.includes('--no-rate')) {
  const now = Timestamp.now();
  await db.doc('fx/current').set({
    pair: 'EUR/AED',
    rate: 3.9336,
    asOf: now,
    fetchedAt: now,
    source: 'twelvedata',
    sourceLabel: 'Twelve Data',
    derivedFromEurUsd: null,
    lastAttemptAt: now,
    lastError: null,
    primaryError: null,
    consecutiveFailures: 0,
  });
}

console.log(`Données de démonstration en place. Comptes : ${accounts.map((a) => a.email).join(', ')} (mot de passe ${PASSWORD}).`);
