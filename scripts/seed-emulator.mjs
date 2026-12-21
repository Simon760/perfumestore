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
  { email: 'grossiste@demo.test', name: 'Karim Négoce', role: 'wholesaler' },
  { email: 'revendeur@demo.test', name: 'Boutique Lina', role: 'reseller' },
];
for (const account of accounts) {
  const user = await auth
    .getUserByEmail(account.email)
    .catch(() => auth.createUser({ email: account.email, password: PASSWORD, displayName: account.name }));
  await db.doc(`users/${user.uid}`).set(account);
}

// Codes d'invitation : un compte créé avec l'un d'eux prend tout de suite son statut.
const invites = {
  'REVEN-DEUR2': { role: 'reseller', label: 'Code revendeur de démonstration' },
  'GRSSS-STE22': { role: 'wholesaler', label: 'Code grossiste de démonstration' },
};
for (const [code, invite] of Object.entries(invites)) {
  await db.doc(`invites/${code}`).set({ ...invite, active: true, createdAt: Timestamp.now() });
}

await db.doc('settings/shop').set({
  marginPct: 0,
  fxIntervalMinutes: 2,
  whatsappNumber: '+971500000000',
});

// Prix saisis en AED : fournisseur, grossiste (facultatif), revendeur, revente conseillée.
// Prix officiel de la marque en EUR.
const products = [
  ['oud-royal-100', 'Maison Lune', 'Oud Royal', 100, 250, 300, 350, 420, 135],
  ['fleur-de-minuit-50', 'Maison Lune', 'Fleur de Minuit', 50, 150, null, 210, 260, 85],
  ['cedre-blanc-100', 'Atelier Sillage', 'Cèdre Blanc', 100, 190, 230, 265, 320, 105],
  ['ambre-dore-75', 'Atelier Sillage', 'Ambre Doré', 75, 310, 370, 430, 520, 170],
];
const byProduct = {};
for (const [id, brand, name, sizeMl, supplierAed, wholesalerAed, resellerAed, individualAed, retailEur] of products) {
  // Fiche publique : aucun montant en AED.
  await db.doc(`products/${id}`).set({ brand, name, sizeMl, active: true, retailEur });
  byProduct[id] = { active: true, supplierAed, wholesalerAed, resellerAed, individualAed };
}
// Prix saisis : un seul document, lisible par l'admin seulement.
await db.doc('private/prices').set({ byProduct });

// Grille de livraison de démonstration (chiffres inventés) : ce que le transporteur
// facture, et la marge ajoutée. Lisible par l'admin seulement ; les tarifs publiés
// plus bas la contiennent déjà.
const shippingGrid = [
  'marge ; 10',
  '# poids (kg) ; France ; Zone 1 ; Zone 2 ; Zone 3',
  '1 ; 20 ; 24 ; 28 ; 32',
  '2 ; 26 ; 30 ; 34 ; 38',
  '3 ; 32 ; 36 ; 40 ; 44',
  '5 ; 40 ; 44 ; 48 ; 52',
  '6-30 ; 6 ; 6,5 ; 6,5 ; 6,5',
  'carton ; 8',
  'info ; Livraison à domicile en 4 à 6 jours ouvrés, frais de douane et TVA inclus.',
].join('\n');
await db.doc('private/shipping').set({ grid: shippingGrid });
// Les mêmes tarifs, marge comprise, tels que le tableau de bord les publie
// (shared/shipping.ts) : prix au colis arrondis à l'euro supérieur.
const shipping = {
  flat: [
    { kg: 1, eur: [22, 27, 31, 36] },
    { kg: 2, eur: [29, 33, 38, 42] },
    { kg: 3, eur: [36, 40, 44, 49] },
    { kg: 5, eur: [44, 49, 53, 58] },
  ],
  perKg: [{ fromKg: 6, toKg: 30, cents: [660, 715, 715, 715] }],
  cartonCents: 880,
  note: 'Livraison à domicile en 4 à 6 jours ouvrés, frais de douane et TVA inclus.',
};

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
    shipping,
    publishedAt: now,
  });
  const entries = Object.entries(byProduct);
  await db.doc('storefront/public').set(
    list(Object.fromEntries(entries.map(([id, p]) => [id, { priceEur: toEur(p.individualAed) }]))),
  );
  await db.doc('storefront/reseller').set(
    list(Object.fromEntries(entries.map(([id, p]) => [id, { priceEur: toEur(p.resellerAed), resaleEur: toEur(p.individualAed) }]))),
  );
  // Le prix de revente conseillé est le prix public, au même taux.
  // Grossiste : son prix s'il en a un (avec le prix revendeur pour repère), sinon le prix revendeur.
  await db.doc('storefront/wholesaler').set(
    list(
      Object.fromEntries(
        entries.map(([id, p]) => [
          id,
          p.wholesalerAed === null
            ? { priceEur: toEur(p.resellerAed), resaleEur: toEur(p.individualAed) }
            : { priceEur: toEur(p.wholesalerAed), resaleEur: toEur(p.individualAed), resellerEur: toEur(p.resellerAed) },
        ]),
      ),
    ),
  );
}

console.log(
  `Données de démonstration en place. Comptes : ${accounts.map((a) => a.email).join(', ')} (mot de passe ${PASSWORD}). ` +
    `Codes d'invitation : ${Object.keys(invites).join(', ')}.`,
);
