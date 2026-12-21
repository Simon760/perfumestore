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
    await setDoc(doc(db, 'users/customer'), { email: 'c@x.test', role: 'customer' });
    await setDoc(doc(db, 'fx/current'), { rate: 3.9336, source: 'twelvedata' });
    await setDoc(doc(db, 'settings/shop'), { marginPct: 0, fxIntervalMinutes: 2, whatsappNumber: '' });
    await setDoc(doc(db, 'products/p1'), { name: 'Oud Royal', active: true, retailEur: 135 });
    await setDoc(doc(db, 'products/p2'), { name: 'Brouillon', active: false });
    await setDoc(doc(db, 'private/prices'), {
      byProduct: { p1: { active: true, supplierAed: 250, resellerAed: 350, individualAed: 420, resaleEur: 119 } },
    });
    await setDoc(doc(db, 'storefront/public'), { rate: 3.9336, prices: { p1: { priceEur: 107 } } });
    await setDoc(doc(db, 'storefront/reseller'), { rate: 3.9336, prices: { p1: { priceEur: 89, resaleEur: 119 } } });
  });
});

const visitor = () => env.unauthenticatedContext().firestore();
const as = (uid: string) => env.authenticatedContext(uid).firestore();
const settings = { marginPct: 1.5, fxIntervalMinutes: 1, whatsappNumber: '+971500000000' };

describe('prix en euros publiés', () => {
  it('les prix particulier sont lisibles par tous', async () => {
    await assertSucceeds(getDoc(doc(visitor(), 'storefront/public')));
    await assertSucceeds(getDoc(doc(as('customer'), 'storefront/public')));
  });
  it('les prix revendeur sont réservés aux revendeurs', async () => {
    await assertFails(getDoc(doc(visitor(), 'storefront/reseller')));
    await assertFails(getDoc(doc(as('customer'), 'storefront/reseller')));
    await assertSucceeds(getDoc(doc(as('reseller'), 'storefront/reseller')));
    await assertSucceeds(getDoc(doc(as('admin'), 'storefront/reseller')));
  });
  it("ne sont publiés que par l'admin", async () => {
    const list = { rate: 3.9, asOf: new Date(), sourceLabel: 'Twelve Data', whatsappNumber: '', prices: { p1: { priceEur: 108 } } };
    for (const path of ['storefront/public', 'storefront/reseller']) {
      await assertFails(setDoc(doc(visitor(), path), list));
      await assertFails(setDoc(doc(as('customer'), path), list));
      await assertFails(setDoc(doc(as('reseller'), path), list));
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
});

describe('prix saisis en AED', () => {
  it("ne sont lisibles que par l'admin", async () => {
    await assertFails(getDoc(doc(visitor(), 'private/prices')));
    await assertFails(getDoc(doc(as('customer'), 'private/prices')));
    await assertFails(getDoc(doc(as('reseller'), 'private/prices')));
    await assertFails(getDocs(collection(as('reseller'), 'private')));
    await assertSucceeds(getDoc(doc(as('admin'), 'private/prices')));
  });
  it("ne sont modifiables que par l'admin", async () => {
    const change = { byProduct: { p1: { individualAed: 430 } } };
    await assertFails(setDoc(doc(as('reseller'), 'private/prices'), change, { merge: true }));
    await assertSucceeds(setDoc(doc(as('admin'), 'private/prices'), change, { merge: true }));
  });
  it("l'admin ajoute puis retire un produit sans toucher aux prix des autres", async () => {
    const ref = doc(as('admin'), 'private/prices');
    const added = { active: true, supplierAed: 100, resellerAed: 150, individualAed: 200, resaleEur: null };
    await assertSucceeds(setDoc(ref, { byProduct: { p9: added } }, { merge: true }));
    expect((await getDoc(ref)).data()?.byProduct).toEqual({
      p1: { active: true, supplierAed: 250, resellerAed: 350, individualAed: 420, resaleEur: 119 },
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
    await assertFails(setDoc(doc(as('reseller'), 'private/keys'), { twelveData: 'x' }));
    await assertSucceeds(getDoc(doc(as('admin'), 'private/keys')));
    await assertSucceeds(setDoc(doc(as('admin'), 'private/keys'), { twelveData: 'k2' }));
  });
  it("les réglages (dont la marge de sécurité) ne sont lus et modifiés que par l'admin", async () => {
    await assertFails(getDoc(doc(visitor(), 'settings/shop')));
    await assertFails(getDoc(doc(as('reseller'), 'settings/shop')));
    await assertSucceeds(getDoc(doc(as('admin'), 'settings/shop')));
    await assertFails(setDoc(doc(visitor(), 'settings/shop'), settings));
    await assertFails(setDoc(doc(as('reseller'), 'settings/shop'), settings));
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
    await assertFails(deleteDoc(doc(as('reseller'), 'products/p1')));
    await assertSucceeds(updateDoc(doc(as('admin'), 'products/p1'), { retailEur: 140 }));
    await assertSucceeds(deleteDoc(doc(as('admin'), 'products/p2')));
  });
});

describe('comptes', () => {
  it('on crée son propre compte comme simple client', async () => {
    await assertSucceeds(setDoc(doc(as('new'), 'users/new'), { email: 'n@x.test', name: 'N', role: 'customer' }));
  });
  it('on ne peut pas se donner un rôle', async () => {
    await assertFails(setDoc(doc(as('new'), 'users/new'), { email: 'n@x.test', role: 'admin' }));
    await assertFails(setDoc(doc(as('new'), 'users/new'), { email: 'n@x.test', role: 'reseller' }));
    await assertFails(updateDoc(doc(as('customer'), 'users/customer'), { role: 'reseller' }));
  });
  it("on lit son compte, pas celui des autres ; l'admin lit et modifie tout", async () => {
    await assertSucceeds(getDoc(doc(as('customer'), 'users/customer')));
    await assertFails(getDoc(doc(as('customer'), 'users/reseller')));
    await assertSucceeds(getDocs(collection(as('admin'), 'users')));
    await assertSucceeds(updateDoc(doc(as('admin'), 'users/customer'), { role: 'reseller' }));
    await assertFails(deleteDoc(doc(as('reseller'), 'users/customer')));
  });
});
