import {
  collection,
  deleteField,
  type FieldValue,
  doc,
  getDocs,
  onSnapshot,
  query,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import { PRICE_BOOK_FIELD, PRICE_BOOK_PATH, priceBookFromDoc, type PriceBook, type PriceEntry } from '@shared/storefront';
import { db } from '../firebase';

/** Fiche publique d'un produit. Son prix en euros vient de la liste publiée par le tableau de bord. */
export interface Product {
  id: string;
  brand: string;
  name: string;
  sizeMl: number | null;
  active: boolean;
  /** Prix officiel de la marque, en EUR. */
  retailEur: number | null;
}

/** Vue de l'admin : la fiche et les prix saisis. */
export interface AdminProduct extends Product {
  /** Saisis en AED. */
  supplierAed: number | null;
  wholesalerAed: number | null;
  resellerAed: number | null;
  /** Prix de revente conseillé : aussi le prix du client final sur le site. */
  individualAed: number | null;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function fromDoc(id: string, data: DocumentData): Product {
  return {
    id,
    brand: String(data.brand ?? ''),
    name: String(data.name ?? ''),
    sizeMl: num(data.sizeMl),
    active: data.active !== false,
    retailEur: num(data.retailEur),
  };
}

const byName = (a: Product, b: Product) =>
  (a.brand + a.name).localeCompare(b.brand + b.name, 'fr') || (a.sizeMl ?? 0) - (b.sizeMl ?? 0);

export function productLabel(p: Pick<Product, 'brand' | 'name' | 'sizeMl'>): string {
  return [p.brand, p.name, p.sizeMl ? `${p.sizeMl} ml` : ''].filter(Boolean).join(' ');
}

/** Fiches visibles de la boutique. */
export async function loadCatalogue(): Promise<Product[]> {
  const snap = await getDocs(query(collection(db, 'products'), where('active', '==', true)));
  return snap.docs.map((d) => fromDoc(d.id, d.data())).sort(byName);
}

/** Admin : tous les produits avec leurs prix saisis, en direct. */
export function watchAdminProducts(onChange: (products: AdminProduct[]) => void, onError: (e: Error) => void) {
  let cards: Product[] | null = null;
  let book: PriceBook | null = null;
  const emit = () => {
    if (!cards || !book) return;
    const prices = book;
    onChange(
      cards.map((card) => {
        const entry = prices[card.id];
        return {
          ...card,
          supplierAed: entry?.supplierAed ?? null,
          wholesalerAed: entry?.wholesalerAed ?? null,
          resellerAed: entry?.resellerAed ?? null,
          individualAed: entry?.individualAed ?? null,
        };
      }),
    );
  };
  const stopCards = onSnapshot(
    collection(db, 'products'),
    (snap) => {
      cards = snap.docs.map((d) => fromDoc(d.id, d.data())).sort(byName);
      emit();
    },
    onError,
  );
  const stopPrices = onSnapshot(
    doc(db, PRICE_BOOK_PATH),
    (snap) => {
      book = priceBookFromDoc(snap.data());
      emit();
    },
    onError,
  );
  return () => {
    stopCards();
    stopPrices();
  };
}

export type ProductDraft = Omit<AdminProduct, 'id'> & { id?: string };

/** Fiche publique d'un produit : aucun montant en AED n'y figure. */
const cardOf = (draft: ProductDraft) => ({
  brand: draft.brand.trim(),
  name: draft.name.trim(),
  sizeMl: draft.sizeMl,
  active: draft.active,
  retailEur: draft.retailEur,
});

const entryOf = (draft: ProductDraft): PriceEntry => ({
  active: draft.active,
  supplierAed: draft.supplierAed,
  wholesalerAed: draft.wholesalerAed,
  resellerAed: draft.resellerAed,
  individualAed: draft.individualAed,
});

/** Enregistre la fiche publique et, à part, les prix saisis que seul l'admin peut lire. */
export async function saveProduct(draft: ProductDraft): Promise<void> {
  await saveProducts([draft]);
}

/** Une écriture groupée Firestore compte 500 opérations au plus. */
const BATCH_PRODUCTS = 400;

/**
 * Enregistre plusieurs produits d'un coup : un produit avec identifiant est mis à jour, les autres sont créés.
 * Les prix de chaque lot partent dans la même écriture que ses fiches.
 */
export async function saveProducts(drafts: ProductDraft[]): Promise<void> {
  for (let start = 0; start < drafts.length; start += BATCH_PRODUCTS) {
    const batch = writeBatch(db);
    const entries: Record<string, PriceEntry & { resaleEur: FieldValue }> = {};
    for (const draft of drafts.slice(start, start + BATCH_PRODUCTS)) {
      const ref = draft.id ? doc(db, 'products', draft.id) : doc(collection(db, 'products'));
      batch.set(ref, cardOf(draft));
      // L'ancien champ « revente conseillée en euros » n'existe plus : le prix conseillé est le prix public.
      entries[ref.id] = { ...entryOf(draft), resaleEur: deleteField() };
    }
    batch.set(doc(db, PRICE_BOOK_PATH), { [PRICE_BOOK_FIELD]: entries }, { merge: true });
    await batch.commit();
  }
}

export async function deleteProduct(id: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'products', id));
  batch.set(doc(db, PRICE_BOOK_PATH), { [PRICE_BOOK_FIELD]: { [id]: deleteField() } }, { merge: true });
  await batch.commit();
}
