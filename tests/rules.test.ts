import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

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
    await setDoc(doc(db, 'settings/shop'), { marginPct: 0, rounding: 'cent', fxIntervalMinutes: 2, whatsappNumber: '' });
    await setDoc(doc(db, 'products/p1'), { name: 'Oud Royal', priceIndividualAed: 420, active: true });
    await setDoc(doc(db, 'products/p2'), { name: 'Brouillon', priceIndividualAed: 100, active: false });
    await setDoc(doc(db, 'resellerPrices/p1'), { priceAed: 350, suggestedResaleEur: 119 });
    await setDoc(doc(db, 'supplierPrices/p1'), { priceAed: 250 });
  });
});

const visitor = () => env.unauthenticatedContext().firestore();
const as = (uid: string) => env.authenticatedContext(uid).firestore();
const settings = { marginPct: 1.5, rounding: 'euro', fxIntervalMinutes: 1, whatsappNumber: '+971500000000' };

describe('taux fx/current', () => {
  it('est lisible par tous', async () => {
    await assertSucceeds(getDoc(doc(visitor(), 'fx/current')));
  });
  it("n'est modifiable par personne depuis le navigateur, pas même l'admin", async () => {
    await assertFails(setDoc(doc(visitor(), 'fx/current'), { rate: 1 }));
    await assertFails(setDoc(doc(as('reseller'), 'fx/current'), { rate: 1 }));
    await assertFails(setDoc(doc(as('admin'), 'fx/current'), { rate: 1 }));
  });
});

describe('réglages', () => {
  it('sont lisibles par tous', async () => {
    await assertSucceeds(getDoc(doc(visitor(), 'settings/shop')));
  });
  it("ne sont modifiables que par l'admin", async () => {
    await assertFails(setDoc(doc(visitor(), 'settings/shop'), settings));
    await assertFails(setDoc(doc(as('reseller'), 'settings/shop'), settings));
    await assertSucceeds(setDoc(doc(as('admin'), 'settings/shop'), settings));
  });
  it('refusent les valeurs hors bornes', async () => {
    const admin = as('admin');
    await assertFails(setDoc(doc(admin, 'settings/shop'), { ...settings, marginPct: 25 }));
    await assertFails(setDoc(doc(admin, 'settings/shop'), { ...settings, marginPct: -1 }));
    await assertFails(setDoc(doc(admin, 'settings/shop'), { ...settings, rounding: 'dollar' }));
    await assertFails(setDoc(doc(admin, 'settings/shop'), { ...settings, fxIntervalMinutes: 3 }));
    await assertFails(setDoc(doc(admin, 'settings/shop'), { ...settings, extra: true }));
  });
});

describe('prix', () => {
  it('le catalogue actif est public, les brouillons non', async () => {
    await assertSucceeds(getDocs(query(collection(visitor(), 'products'), where('active', '==', true))));
    await assertFails(getDoc(doc(visitor(), 'products/p2')));
    await assertSucceeds(getDoc(doc(as('admin'), 'products/p2')));
  });
  it('le prix revendeur est réservé aux revendeurs', async () => {
    await assertFails(getDoc(doc(visitor(), 'resellerPrices/p1')));
    await assertFails(getDoc(doc(as('customer'), 'resellerPrices/p1')));
    await assertSucceeds(getDocs(collection(as('reseller'), 'resellerPrices')));
    await assertSucceeds(getDoc(doc(as('admin'), 'resellerPrices/p1')));
  });
  it("le prix fournisseur est réservé à l'admin", async () => {
    await assertFails(getDoc(doc(visitor(), 'supplierPrices/p1')));
    await assertFails(getDoc(doc(as('reseller'), 'supplierPrices/p1')));
    await assertSucceeds(getDocs(collection(as('admin'), 'supplierPrices')));
  });
  it("seul l'admin écrit les prix", async () => {
    await assertFails(updateDoc(doc(as('reseller'), 'products/p1'), { priceIndividualAed: 1 }));
    await assertFails(setDoc(doc(as('reseller'), 'resellerPrices/p1'), { priceAed: 1 }));
    await assertSucceeds(updateDoc(doc(as('admin'), 'products/p1'), { priceIndividualAed: 430 }));
    await assertSucceeds(setDoc(doc(as('admin'), 'supplierPrices/p1'), { priceAed: 260 }));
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
