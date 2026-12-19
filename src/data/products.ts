import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import { db } from '../firebase';

export interface Product {
  id: string;
  brand: string;
  name: string;
  sizeMl: number | null;
  active: boolean;
  /** Prix particulier, saisi en AED. */
  priceIndividualAed: number;
  /** Prix retail officiel, en EUR. */
  retailEur: number | null;
  /** Prix revendeur, saisi en AED. Présent pour les revendeurs et l'admin. */
  priceResellerAed: number | null;
  /** Prix de revente conseillé, en EUR. Présent pour les revendeurs et l'admin. */
  suggestedResaleEur: number | null;
  /** Prix fournisseur, saisi en AED. Présent pour l'admin seulement. */
  priceSupplierAed: number | null;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function fromDocs(id: string, pub: DocumentData, reseller?: DocumentData, supplier?: DocumentData): Product {
  return {
    id,
    brand: String(pub.brand ?? ''),
    name: String(pub.name ?? ''),
    sizeMl: num(pub.sizeMl),
    active: pub.active !== false,
    priceIndividualAed: num(pub.priceIndividualAed) ?? 0,
    retailEur: num(pub.retailEur),
    priceResellerAed: num(reseller?.priceAed),
    suggestedResaleEur: num(reseller?.suggestedResaleEur),
    priceSupplierAed: num(supplier?.priceAed),
  };
}

const byName = (a: Product, b: Product) =>
  (a.brand + a.name).localeCompare(b.brand + b.name, 'fr') || (a.sizeMl ?? 0) - (b.sizeMl ?? 0);

export function productLabel(p: Pick<Product, 'brand' | 'name' | 'sizeMl'>): string {
  return [p.brand, p.name, p.sizeMl ? `${p.sizeMl} ml` : ''].filter(Boolean).join(' ');
}

/** Catalogue de la boutique. Les prix revendeur ne sont demandés que pour un revendeur. */
export async function loadCatalogue(withResellerPrices: boolean): Promise<Product[]> {
  const [products, reseller] = await Promise.all([
    getDocs(query(collection(db, 'products'), where('active', '==', true))),
    withResellerPrices ? getDocs(collection(db, 'resellerPrices')) : null,
  ]);
  const resellerById = new Map(reseller?.docs.map((d) => [d.id, d.data()]));
  return products.docs.map((d) => fromDocs(d.id, d.data(), resellerById.get(d.id))).sort(byName);
}

/** Admin : tous les produits avec leurs trois prix, en direct. */
export function watchAdminProducts(onChange: (products: Product[]) => void, onError: (e: Error) => void) {
  const parts: [Map<string, DocumentData> | null, Map<string, DocumentData> | null, Map<string, DocumentData> | null] =
    [null, null, null];
  const emit = () => {
    const [pub, reseller, supplier] = parts;
    if (!pub || !reseller || !supplier) return;
    onChange([...pub].map(([id, data]) => fromDocs(id, data, reseller.get(id), supplier.get(id))).sort(byName));
  };
  const stops = (['products', 'resellerPrices', 'supplierPrices'] as const).map((name, i) =>
    onSnapshot(
      collection(db, name),
      (snap) => {
        parts[i] = new Map(snap.docs.map((d) => [d.id, d.data()]));
        emit();
      },
      onError,
    ),
  );
  return () => stops.forEach((stop) => stop());
}

export type ProductDraft = Omit<Product, 'id'> & { id?: string };

export async function saveProduct(draft: ProductDraft): Promise<void> {
  const ref = draft.id ? doc(db, 'products', draft.id) : doc(collection(db, 'products'));
  const batch = writeBatch(db);
  batch.set(ref, {
    brand: draft.brand.trim(),
    name: draft.name.trim(),
    sizeMl: draft.sizeMl,
    active: draft.active,
    priceIndividualAed: draft.priceIndividualAed,
    retailEur: draft.retailEur,
  });
  batch.set(doc(db, 'resellerPrices', ref.id), {
    priceAed: draft.priceResellerAed,
    suggestedResaleEur: draft.suggestedResaleEur,
  });
  batch.set(doc(db, 'supplierPrices', ref.id), { priceAed: draft.priceSupplierAed });
  await batch.commit();
}

export async function deleteProduct(id: string): Promise<void> {
  const batch = writeBatch(db);
  for (const name of ['products', 'resellerPrices', 'supplierPrices']) batch.delete(doc(db, name, id));
  await batch.commit();
}
