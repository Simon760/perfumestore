import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-perfumestore',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users/admin'), { email: 'a@x.test', role: 'admin' });
    await setDoc(doc(db, 'users/reseller'), { email: 'r@x.test', role: 'reseller' });
    await setDoc(doc(db, 'users/wholesaler'), { email: 'w@x.test', role: 'wholesaler' });
    await setDoc(doc(db, 'invites/REVEN-DEUR2'), { role: 'reseller', label: 'Boutique Lina', active: true });
    await setDoc(doc(db, 'invites/GRSSS-STE22'), { role: 'wholesaler', label: 'Karim', active: true });
    await setDoc(doc(db, 'invites/ETENT-22222'), { role: 'reseller', label: 'Ancien code', active: false });
    await setDoc(doc(db, 'users/customer'), { email: 'c@x.test', role: 'customer' });
    await setDoc(doc(db, 'fx/current'), { rate: 3.9336, source: 'twelvedata' });
    await setDoc(doc(db, 'settings/shop'), { marginPct: 0, fxIntervalMinutes: 2, whatsappNumber: '' });
    await setDoc(doc(db, 'products/p1'), { name: 'Oud Royal', active: true, retailEur: 135 });
    await setDoc(doc(db, 'products/p2'), { name: 'Brouillon', active: false });
    await setDoc(doc(db, 'private/prices'), {
      byProduct: {
        p1: { active: true, supplierAed: 250, wholesalerAed: 300, resellerAed: 350, individualAed: 420 },
      },
    });
    await setDoc(doc(db, 'storefront/public'), { rate: 3.9336, prices: { p1: { priceEur: 107 } } });
    await setDoc(doc(db, 'storefront/reseller'), { rate: 3.9336, prices: { p1: { priceEur: 89, resaleEur: 107 } } });
    await setDoc(doc(db, 'storefront/wholesaler'), {
      rate: 3.9336,
      prices: { p1: { priceEur: 77, resaleEur: 107, resellerEur: 89 } },
    });
  });
});

const visitor = () => env.unauthenticatedContext().firestore();
const as = (uid: string) => env.authenticatedContext(uid).firestore();
const settings = { marginPct: 1.5, fxIntervalMinutes: 1, whatsappNumber: '+971500000000' };

describe('prix en euros publiés', () => {
  it('les prix retail sont lisibles par tous, sans compte', async () => {
    await assertSucceeds(getDoc(doc(visitor(), 'storefront/public')));
    await assertSucceeds(getDoc(doc(as('customer'), 'storefront/public')));
    await assertSucceeds(getDoc(doc(as('wholesaler'), 'storefront/public')));
  });
  it('les prix revendeur sont réservés aux revendeurs', async () => {
    await assertFails(getDoc(doc(visitor(), 'storefront/reseller')));
    await assertFails(getDoc(doc(as('customer'), 'storefront/reseller')));
    await assertFails(getDoc(doc(as('sans-fiche'), 'storefront/reseller')));
    await assertSucceeds(getDoc(doc(as('reseller'), 'storefront/reseller')));
    await assertSucceeds(getDoc(doc(as('admin'), 'storefront/reseller')));
  });
  it('les prix grossiste sont réservés aux grossistes', async () => {
    await assertFails(getDoc(doc(visitor(), 'storefront/wholesaler')));
    await assertFails(getDoc(doc(as('customer'), 'storefront/wholesaler')));
    await assertFails(getDoc(doc(as('reseller'), 'storefront/wholesaler')));
    await assertSucceeds(getDoc(doc(as('wholesaler'), 'storefront/wholesaler')));
    await assertSucceeds(getDoc(doc(as('admin'), 'storefront/wholesaler')));
  });
  it('chaque statut ne lit que sa liste : un grossiste ne lit pas celle des revendeurs', async () => {
    await assertFails(getDoc(doc(as('wholesaler'), 'storefront/reseller')));
    await assertFails(getDocs(collection(as('wholesaler'), 'storefront')));
    await assertFails(getDocs(collection(as('reseller'), 'storefront')));
  });
  it("ne sont publiés que par l'admin", async () => {
    const list = { rate: 3.9, asOf: new Date(), sourceLabel: 'Twelve Data', whatsappNumber: '', prices: { p1: { priceEur: 108 } } };
    for (const path of ['storefront/public', 'storefront/reseller', 'storefront/wholesaler']) {
      await assertFails(setDoc(doc(visitor(), path), list));
      await assertFails(setDoc(doc(as('customer'), path), list));
      await assertFails(setDoc(doc(as('reseller'), path), list));
      await assertFails(setDoc(doc(as('wholesaler'), path), list));
      await assertFails(deleteDoc(doc(as('reseller'), path)));
      await assertSucceeds(setDoc(doc(as('admin'), path), { ...list, publishedAt: new Date() }));
    }
  });
  it("n'acceptent rien d'autre qu'une liste de prix en euros", async () => {
    const list = { rate: 3.9, asOf: new Date(), sourceLabel: 'Twelve Data', whatsappNumber: '', prices: {} };
    const ref = doc(as('admin'), 'storefront/public');
    await assertFails(setDoc(ref, { ...list, supplierAed: 250 }));
    await assertFails(setDoc(ref, { ...list, marginPct: 2 }));
    await assertFails(setDoc(ref, { ...list, rate: 0 }));
    await assertFails(setDoc(ref, { ...list, asOf: 'hier' }));
    await assertFails(setDoc(ref, { rate: 3.9 }));
  });
  it('portent les tarifs de livraison, marge comprise, ou rien', async () => {
    const list = { rate: 3.9, asOf: new Date(), sourceLabel: 'Twelve Data', whatsappNumber: '', prices: {} };
    const shipping = {
      flat: [{ kg: 1, eur: [22, 27, 31, 36] }],
      perKg: [{ fromKg: 3, toKg: 20, cents: [550, 660, 660, 660] }],
      cartonCents: 880,
      note: 'Livraison à domicile.',
    };
    for (const path of ['storefront/public', 'storefront/reseller', 'storefront/wholesaler']) {
      const ref = doc(as('admin'), path);
      await assertSucceeds(setDoc(ref, { ...list, shipping }));
      await assertSucceeds(setDoc(ref, list));
      await assertFails(setDoc(ref, { ...list, shipping: 'gratuite' }));
      await assertFails(setDoc(ref, { ...list, shipping, shippingCost: 20 }));
      await assertFails(setDoc(ref, { ...list, shipping, shippingMarginPct: 10 }));
    }
  });
});

describe('grille du transporteur', () => {
  const grid = { grid: 'marge ; 10\n1 ; 20 ; 24 ; 28 ; 32' };
  it("n'est lue et modifiée que par l'admin : personne d'autre ne voit le coût ni la marge", async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'private/shipping'), grid));
    await assertFails(getDoc(doc(visitor(), 'private/shipping')));
    await assertFails(getDoc(doc(as('customer'), 'private/shipping')));
    await assertFails(getDoc(doc(as('reseller'), 'private/shipping')));
    await assertFails(getDoc(doc(as('wholesaler'), 'private/shipping')));
    await assertFails(setDoc(doc(as('reseller'), 'private/shipping'), grid));
    await assertFails(setDoc(doc(as('wholesaler'), 'private/shipping'), grid));
    await assertSucceeds(getDoc(doc(as('admin'), 'private/shipping')));
    await assertSucceeds(setDoc(doc(as('admin'), 'private/shipping'), grid));
  });
});

describe('prix saisis en AED', () => {
  it("ne sont lisibles que par l'admin", async () => {
    await assertFails(getDoc(doc(visitor(), 'private/prices')));
    await assertFails(getDoc(doc(as('customer'), 'private/prices')));
    await assertFails(getDoc(doc(as('reseller'), 'private/prices')));
    await assertFails(getDoc(doc(as('wholesaler'), 'private/prices')));
    await assertFails(getDocs(collection(as('reseller'), 'private')));
    await assertSucceeds(getDoc(doc(as('admin'), 'private/prices')));
  });
  it("ne sont modifiables que par l'admin", async () => {
    const change = { byProduct: { p1: { individualAed: 430 } } };
    await assertFails(setDoc(doc(as('reseller'), 'private/prices'), change, { merge: true }));
    await assertFails(setDoc(doc(as('wholesaler'), 'private/prices'), change, { merge: true }));
    await assertSucceeds(setDoc(doc(as('admin'), 'private/prices'), change, { merge: true }));
  });
  it("l'admin ajoute puis retire un produit sans toucher aux prix des autres", async () => {
    const ref = doc(as('admin'), 'private/prices');
    const added = { active: true, supplierAed: 100, wholesalerAed: null, resellerAed: 150, individualAed: 200 };
    await assertSucceeds(setDoc(ref, { byProduct: { p9: added } }, { merge: true }));
    expect((await getDoc(ref)).data()?.byProduct).toEqual({
      p1: { active: true, supplierAed: 250, wholesalerAed: 300, resellerAed: 350, individualAed: 420 },
      p9: added,
    });
    await assertSucceeds(setDoc(ref, { byProduct: { p1: deleteField() } }, { merge: true }));
    expect((await getDoc(ref)).data()?.byProduct).toEqual({ p9: added });
  });
  it('ne peuvent pas être glissés dans une fiche produit publique', async () => {
    const admin = as('admin');
    await assertSucceeds(
      setDoc(doc(admin, 'products/p3'), { brand: 'M', name: 'N', sizeMl: 50, active: true, retailEur: 90 }),
    );
    await assertFails(setDoc(doc(admin, 'products/p4'), { name: 'N', active: true, priceIndividualAed: 420 }));
    await assertFails(updateDoc(doc(admin, 'products/p1'), { supplierAed: 250 }));
  });
});

describe('taux et réglages', () => {
  it("le taux de marché n'est lisible que par l'admin", async () => {
    await assertFails(getDoc(doc(visitor(), 'fx/current')));
    await assertFails(getDoc(doc(as('reseller'), 'fx/current')));
    await assertFails(getDoc(doc(as('wholesaler'), 'fx/current')));
    await assertSucceeds(getDoc(doc(as('admin'), 'fx/current')));
  });
  it("le taux n'est enregistré que par l'admin", async () => {
    await assertFails(setDoc(doc(visitor(), 'fx/current'), { rate: 1 }));
    await assertFails(setDoc(doc(as('customer'), 'fx/current'), { rate: 1 }));
    await assertFails(setDoc(doc(as('reseller'), 'fx/current'), { rate: 1 }));
    await assertSucceeds(setDoc(doc(as('admin'), 'fx/current'), { rate: 3.94, source: 'twelvedata' }));
  });
  it("la clé Twelve Data n'est lue et modifiée que par l'admin", async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'private/keys'), { twelveData: 'k' }));
    await assertFails(getDoc(doc(visitor(), 'private/keys')));
    await assertFails(getDoc(doc(as('customer'), 'private/keys')));
    await assertFails(getDoc(doc(as('reseller'), 'private/keys')));
    await assertFails(getDoc(doc(as('wholesaler'), 'private/keys')));
    await assertFails(setDoc(doc(as('reseller'), 'private/keys'), { twelveData: 'x' }));
    await assertSucceeds(getDoc(doc(as('admin'), 'private/keys')));
    await assertSucceeds(setDoc(doc(as('admin'), 'private/keys'), { twelveData: 'k2' }));
  });
  it("les réglages (dont la marge de sécurité) ne sont lus et modifiés que par l'admin", async () => {
    await assertFails(getDoc(doc(visitor(), 'settings/shop')));
    await assertFails(getDoc(doc(as('reseller'), 'settings/shop')));
    await assertFails(getDoc(doc(as('wholesaler'), 'settings/shop')));
    await assertSucceeds(getDoc(doc(as('admin'), 'settings/shop')));
    await assertFails(setDoc(doc(visitor(), 'settings/shop'), settings));
    await assertFails(setDoc(doc(as('reseller'), 'settings/shop'), settings));
    await assertFails(setDoc(doc(as('wholesaler'), 'settings/shop'), settings));
    await assertSucceeds(setDoc(doc(as('admin'), 'settings/shop'), settings));
  });
  it('les réglages refusent les valeurs hors bornes', async () => {
    const admin = as('admin');
    await assertFails(setDoc(doc(admin, 'settings/shop'), { ...settings, marginPct: 25 }));
    await assertFails(setDoc(doc(admin, 'settings/shop'), { ...settings, marginPct: -1 }));
    await assertFails(setDoc(doc(admin, 'settings/shop'), { ...settings, fxIntervalMinutes: 3 }));
    await assertFails(setDoc(doc(admin, 'settings/shop'), { ...settings, extra: true }));
  });
});

describe('fiches produits', () => {
  it('le catalogue actif est public, les brouillons non', async () => {
    await assertSucceeds(getDocs(query(collection(visitor(), 'products'), where('active', '==', true))));
    await assertFails(getDoc(doc(visitor(), 'products/p2')));
    await assertSucceeds(getDoc(doc(as('admin'), 'products/p2')));
  });
  it("seul l'admin les écrit et les supprime", async () => {
    await assertFails(updateDoc(doc(as('reseller'), 'products/p1'), { retailEur: 1 }));
    await assertFails(updateDoc(doc(as('wholesaler'), 'products/p1'), { retailEur: 1 }));
    await assertFails(deleteDoc(doc(as('reseller'), 'products/p1')));
    await assertSucceeds(updateDoc(doc(as('admin'), 'products/p1'), { retailEur: 140 }));
    await assertSucceeds(deleteDoc(doc(as('admin'), 'products/p2')));
  });
});

describe('comptes', () => {
  const me = { email: 'n@x.test', name: 'N' };

  it('sans code, on crée son propre compte en retail', async () => {
    await assertSucceeds(setDoc(doc(as('new'), 'users/new'), { ...me, role: 'customer' }));
    await assertFails(setDoc(doc(as('new'), 'users/autre'), { ...me, role: 'customer' }));
    await assertFails(setDoc(doc(visitor(), 'users/new'), { ...me, role: 'customer' }));
  });
  it('on ne peut pas se donner un statut sans code', async () => {
    await assertFails(setDoc(doc(as('new'), 'users/new'), { ...me, role: 'admin' }));
    await assertFails(setDoc(doc(as('new'), 'users/new'), { ...me, role: 'reseller' }));
    await assertFails(setDoc(doc(as('new'), 'users/new'), { ...me, role: 'wholesaler' }));
    await assertFails(updateDoc(doc(as('customer'), 'users/customer'), { role: 'reseller' }));
    await assertFails(updateDoc(doc(as('customer'), 'users/customer'), { role: 'wholesaler' }));
    await assertFails(updateDoc(doc(as('reseller'), 'users/reseller'), { role: 'admin' }));
  });
  it("un code d'invitation donne tout de suite son statut au nouveau compte", async () => {
    await assertSucceeds(setDoc(doc(as('r2'), 'users/r2'), { ...me, role: 'reseller', invite: 'REVEN-DEUR2' }));
    await assertSucceeds(setDoc(doc(as('g2'), 'users/g2'), { ...me, role: 'wholesaler', invite: 'GRSSS-STE22' }));
    await assertSucceeds(getDoc(doc(as('r2'), 'storefront/reseller')));
    await assertFails(getDoc(doc(as('r2'), 'storefront/wholesaler')));
    await assertSucceeds(getDoc(doc(as('g2'), 'storefront/wholesaler')));
  });
  it("un code ne donne que son statut, et jamais celui d'admin", async () => {
    await assertFails(setDoc(doc(as('new'), 'users/new'), { ...me, role: 'wholesaler', invite: 'REVEN-DEUR2' }));
    await assertFails(setDoc(doc(as('new'), 'users/new'), { ...me, role: 'reseller', invite: 'GRSSS-STE22' }));
    await assertFails(setDoc(doc(as('new'), 'users/new'), { ...me, role: 'admin', invite: 'GRSSS-STE22' }));
    await assertFails(setDoc(doc(as('new'), 'users/new'), { ...me, role: 'customer', invite: 'REVEN-DEUR2' }));
  });
  it('un code inconnu, désactivé ou mal formé ne donne rien', async () => {
    await assertFails(setDoc(doc(as('new'), 'users/new'), { ...me, role: 'reseller', invite: 'INCON-NU222' }));
    await assertFails(setDoc(doc(as('new'), 'users/new'), { ...me, role: 'reseller', invite: 'ETENT-22222' }));
    await assertFails(setDoc(doc(as('new'), 'users/new'), { ...me, role: 'reseller', invite: '' }));
    await assertFails(setDoc(doc(as('new'), 'users/new'), { ...me, role: 'reseller', invite: 42 }));
    await assertFails(setDoc(doc(as('new'), 'users/new'), { ...me, role: 'reseller', invite: '../users/admin' }));
    await assertFails(setDoc(doc(as('new'), 'users/new'), { ...me, role: 'reseller' }));
  });
  it('un compte existant saisit son code après coup', async () => {
    const mine = doc(as('customer'), 'users/customer');
    await assertFails(updateDoc(mine, { role: 'reseller', invite: 'ETENT-22222' }));
    await assertFails(updateDoc(mine, { role: 'wholesaler', invite: 'REVEN-DEUR2' }));
    await assertFails(updateDoc(mine, { role: 'reseller', invite: 'REVEN-DEUR2', email: 'autre@x.test' }));
    await assertSucceeds(updateDoc(mine, { role: 'reseller', invite: 'REVEN-DEUR2' }));
    await assertSucceeds(getDoc(doc(as('customer'), 'storefront/reseller')));
    // Un revendeur devient grossiste avec un code grossiste.
    await assertSucceeds(updateDoc(mine, { role: 'wholesaler', invite: 'GRSSS-STE22' }));
    await assertSucceeds(getDoc(doc(as('customer'), 'storefront/wholesaler')));
    // Un grossiste ne change plus de statut tout seul.
    await assertFails(updateDoc(mine, { role: 'reseller', invite: 'REVEN-DEUR2' }));
    await assertFails(updateDoc(doc(as('customer'), 'users/reseller'), { role: 'wholesaler', invite: 'GRSSS-STE22' }));
  });
  it("on lit son compte, pas celui des autres ; l'admin lit et modifie tout", async () => {
    await assertSucceeds(getDoc(doc(as('customer'), 'users/customer')));
    await assertFails(getDoc(doc(as('customer'), 'users/reseller')));
    await assertFails(getDoc(doc(as('wholesaler'), 'users/reseller')));
    await assertFails(getDocs(collection(as('wholesaler'), 'users')));
    await assertSucceeds(getDocs(collection(as('admin'), 'users')));
    await assertSucceeds(updateDoc(doc(as('admin'), 'users/customer'), { role: 'reseller' }));
    await assertSucceeds(updateDoc(doc(as('admin'), 'users/customer'), { role: 'wholesaler' }));
    await assertSucceeds(updateDoc(doc(as('admin'), 'users/customer'), { role: 'customer' }));
    await assertFails(deleteDoc(doc(as('reseller'), 'users/customer')));
    await assertSucceeds(deleteDoc(doc(as('admin'), 'users/customer')));
  });
  it("il n'y a qu'un admin : personne ne peut en nommer un autre depuis le site", async () => {
    await assertFails(updateDoc(doc(as('admin'), 'users/reseller'), { role: 'admin' }));
    await assertFails(setDoc(doc(as('admin'), 'users/reseller'), { email: 'r@x.test', role: 'admin' }));
    await assertFails(updateDoc(doc(as('wholesaler'), 'users/wholesaler'), { role: 'admin' }));
    // L'admin peut toujours corriger sa propre fiche.
    await assertSucceeds(updateDoc(doc(as('admin'), 'users/admin'), { name: 'Simon' }));
  });
});

describe("codes d'invitation", () => {
  const invite = { role: 'reseller', label: 'Nouveau', active: true, createdAt: new Date() };

  it("on lit un code que l'on connaît, sans compte, mais jamais la liste", async () => {
    await assertSucceeds(getDoc(doc(visitor(), 'invites/REVEN-DEUR2')));
    await assertSucceeds(getDoc(doc(visitor(), 'invites/INCON-NU222')));
    await assertFails(getDocs(collection(visitor(), 'invites')));
    await assertFails(getDocs(collection(as('customer'), 'invites')));
    await assertFails(getDocs(collection(as('reseller'), 'invites')));
    await assertFails(getDocs(collection(as('wholesaler'), 'invites')));
    await assertFails(getDocs(query(collection(as('wholesaler'), 'invites'), where('role', '==', 'wholesaler'))));
    await assertSucceeds(getDocs(collection(as('admin'), 'invites')));
  });
  it("seul l'admin crée, désactive et supprime un code", async () => {
    for (const who of [visitor(), as('customer'), as('reseller'), as('wholesaler')]) {
      await assertFails(setDoc(doc(who, 'invites/MONCO-DE222'), invite));
      await assertFails(updateDoc(doc(who, 'invites/ETENT-22222'), { active: true }));
      await assertFails(updateDoc(doc(who, 'invites/REVEN-DEUR2'), { role: 'wholesaler' }));
      await assertFails(deleteDoc(doc(who, 'invites/REVEN-DEUR2')));
    }
    const admin = as('admin');
    await assertSucceeds(setDoc(doc(admin, 'invites/MONCO-DE222'), invite));
    await assertSucceeds(updateDoc(doc(admin, 'invites/MONCO-DE222'), { active: false }));
    await assertSucceeds(deleteDoc(doc(admin, 'invites/MONCO-DE222')));
  });
  it("un code ne peut donner que le statut revendeur ou grossiste", async () => {
    const admin = as('admin');
    await assertFails(setDoc(doc(admin, 'invites/ADMIN-22222'), { ...invite, role: 'admin' }));
    await assertFails(setDoc(doc(admin, 'invites/ADMIN-22222'), { ...invite, role: 'customer' }));
    await assertFails(setDoc(doc(admin, 'invites/ADMIN-22222'), { ...invite, active: 'oui' }));
    await assertFails(setDoc(doc(admin, 'invites/ADMIN-22222'), { ...invite, prix: 12 }));
    await assertSucceeds(setDoc(doc(admin, 'invites/GROSS-22222'), { ...invite, role: 'wholesaler' }));
  });
  it("un code désactivé ne sert plus, mais les comptes déjà créés gardent leur statut", async () => {
    await assertSucceeds(setDoc(doc(as('r2'), 'users/r2'), { email: 'r2@x.test', name: 'R2', role: 'reseller', invite: 'REVEN-DEUR2' }));
    await assertSucceeds(updateDoc(doc(as('admin'), 'invites/REVEN-DEUR2'), { active: false }));
    await assertFails(setDoc(doc(as('r3'), 'users/r3'), { email: 'r3@x.test', name: 'R3', role: 'reseller', invite: 'REVEN-DEUR2' }));
    await assertSucceeds(getDoc(doc(as('r2'), 'storefront/reseller')));
  });
});
