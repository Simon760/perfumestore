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
const byProduct = {};
for (const [id, brand, name, sizeMl, supplierAed, resellerAed, individualAed, retailEur, resaleEur] of products) {
  // Fiche publique : aucun montant en AED.
  await db.doc(`products/${id}`).set({ brand, name, sizeMl, active: true, retailEur });
  byProduct[id] = { active: true, supplierAed, resellerAed, individualAed, resaleEur };
}
// Prix saisis : un seul document, lisible par l'admin seulement.
await db.doc('private/prices').set({ byProduct });

// Un taux de départ et les prix en euros qui vont avec, pour voir la boutique tout de suite.
// En vrai, c'est le tableau de bord de l'admin qui relève le taux et publie ces prix ;
// il les recalcule dès qu'on l'ouvre.
if (!process.argv.includes('--no-rate')) {
  const rate = 3.9336;
  const now = Timestamp.now();
  await db.doc('fx/current').set({
    pair: 'EUR/AED',
    rate,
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
  // Même règle que shared/pricing.ts : à l'euro supérieur.
  const toEur = (aed) => Math.ceil(Math.round((aed / rate) * 1e6) / 1e6);
  const list = (prices) => ({
    rate,
    asOf: now,
    sourceLabel: 'Twelve Data',
    whatsappNumber: '+971500000000',
    prices,
    publishedAt: now,
  });
  const entries = Object.entries(byProduct);
  await db.doc('storefront/public').set(
    list(Object.fromEntries(entries.map(([id, p]) => [id, { priceEur: toEur(p.individualAed) }]))),
  );
  await db.doc('storefront/reseller').set(
    list(Object.fromEntries(entries.map(([id, p]) => [id, { priceEur: toEur(p.resellerAed), resaleEur: p.resaleEur }]))),
  );
}

console.log(`Données de démonstration en place. Comptes : ${accounts.map((a) => a.email).join(', ')} (mot de passe ${PASSWORD}).`);
