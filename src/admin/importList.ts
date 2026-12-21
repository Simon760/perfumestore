/**
 * Import d'une liste de produits collée dans l'admin : une ligne par parfum, les
 * colonnes séparées par un point-virgule (ou une tabulation, en venant d'un tableur).
 *
 *   Marque ; Nom ; Contenance ; Achat ; Grossiste ; Revendeur ; Retail ; Boutique officielle ; Revente conseillée
 *
 * Achat, grossiste, revendeur et retail sont en AED. Écrits avec « € » (220€), ils
 * sont convertis au taux du moment pour s'afficher exactement à ce prix en euros.
 * Les deux dernières colonnes sont toujours en euros.
 */
import { eurToAed } from '@shared/pricing';
import type { ProductDraft } from '../data/products';
import { parseAmount } from './amounts';

export const IMPORT_COLUMNS = [
  'Marque',
  'Nom',
  'Contenance (ml)',
  'Achat',
  'Grossiste',
  'Revendeur',
  'Retail',
  'Boutique officielle (€)',
  'Revente conseillée (€)',
] as const;

export interface ImportRow extends ProductDraft {
  /** Numéro de la ligne dans le texte collé, à partir de 1. */
  line: number;
}

export interface ImportIssue {
  line: number;
  message: string;
}

export interface ImportResult {
  rows: ImportRow[];
  issues: ImportIssue[];
}

/** Rapproche deux écritures d'un même produit : casse, accents, espaces et ponctuation ne comptent pas. */
export function productKey(p: { brand: string; name: string; sizeMl: number | null }): string {
  const fold = (text: string) =>
    text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  return `${fold(p.brand)}|${fold(p.name)}|${p.sizeMl ?? ''}`;
}

type Cell = { ok: true; value: number | null } | { ok: false; message: string };

/** Montant en AED ; « 220€ » est converti au taux du moment. Une case vide vaut null. */
function aedCell(text: string, label: string, rate: number | null): Cell {
  const raw = text.trim();
  if (raw === '') return { ok: true, value: null };
  const inEuros = /€|eur$/i.test(raw);
  const amount = parseAmount(raw.replace(/€|eur$|aed$/gi, ''));
  if (amount === null) return { ok: false, message: `${label} : « ${raw} » n'est pas un montant` };
  if (!inEuros) return { ok: true, value: amount };
  if (rate === null) return { ok: false, message: `${label} : le taux n'est pas encore connu, un prix en euros ne peut pas être converti` };
  const aed = eurToAed(amount, rate);
  if (aed === null) return { ok: false, message: `${label} : un prix en euros doit être un nombre entier, sans centimes` };
  return { ok: true, value: aed };
}

/** Montant en euros, avec ou sans « € ». */
function eurCell(text: string, label: string): Cell {
  const raw = text.trim();
  if (raw === '') return { ok: true, value: null };
  const amount = parseAmount(raw.replace(/€|eur$/gi, ''));
  return amount === null ? { ok: false, message: `${label} : « ${raw} » n'est pas un montant` } : { ok: true, value: amount };
}

/** Lit le texte collé. `rate` est le taux appliqué aux prix, pour convertir les montants écrits en euros. */
export function parseImport(text: string, rate: number | null): ImportResult {
  const rows: ImportRow[] = [];
  const issues: ImportIssue[] = [];
  const seen = new Map<string, number>();

  text.split(/\r?\n/).forEach((content, index) => {
    const line = index + 1;
    if (content.trim() === '' || content.trim().startsWith('#')) return;
    const cells = content.split(content.includes('\t') ? '\t' : ';').map((cell) => cell.trim());
    // La ligne de titres, si elle est collée avec le reste.
    if (/^marque$/i.test(cells[0])) return;
    if (cells.length !== IMPORT_COLUMNS.length) {
      issues.push({
        line,
        message: `${cells.length} colonne${cells.length > 1 ? 's' : ''} au lieu de ${IMPORT_COLUMNS.length}`,
      });
      return;
    }
    const [brand, name, sizeText, supplierText, wholesalerText, resellerText, retailText, officialText, resaleText] = cells;
    const problems: string[] = [];
    if (brand === '') problems.push('la marque manque');
    if (name === '') problems.push('le nom manque');

    const read = (cell: Cell): number | null => {
      if (cell.ok) return cell.value;
      problems.push(cell.message);
      return null;
    };
    const sizeMl = sizeText === '' ? null : parseAmount(sizeText.replace(/ml$/i, ''));
    if (sizeText !== '' && sizeMl === null) problems.push(`contenance : « ${sizeText} » n'est pas un nombre`);
    const supplierAed = read(aedCell(supplierText, "prix d'achat", rate));
    const wholesalerAed = read(aedCell(wholesalerText, 'prix grossiste', rate));
    const resellerAed = read(aedCell(resellerText, 'prix revendeur', rate));
    const individualAed = read(aedCell(retailText, 'prix retail', rate));
    const retailEur = read(eurCell(officialText, 'prix boutique officiel'));
    const resaleEur = read(eurCell(resaleText, 'revente conseillée'));
    if (problems.length === 0) {
      if (supplierAed === null) problems.push("le prix d'achat manque");
      if (resellerAed === null) problems.push('le prix revendeur manque');
      if (individualAed === null) problems.push('le prix retail manque');
    }

    const key = productKey({ brand, name, sizeMl });
    const twin = seen.get(key);
    if (problems.length === 0 && twin !== undefined) problems.push(`même parfum qu'à la ligne ${twin}`);
    if (problems.length > 0) {
      issues.push({ line, message: problems.join(' ; ') });
      return;
    }
    seen.set(key, line);
    rows.push({
      line,
      brand,
      name,
      sizeMl,
      active: true,
      supplierAed,
      wholesalerAed,
      resellerAed,
      individualAed,
      retailEur,
      resaleEur,
    });
  });
  return { rows, issues };
}

export interface ImportPlan {
  /** Produits à enregistrer : ceux qui existent déjà gardent leur identifiant et leur visibilité. */
  drafts: ProductDraft[];
  created: number;
  updated: number;
}

/** Rapproche les lignes lues des produits déjà en base : une liste recollée met à jour, elle ne double rien. */
export function planImport(
  rows: ImportRow[],
  existing: { id: string; brand: string; name: string; sizeMl: number | null; active: boolean }[],
): ImportPlan {
  const known = new Map(existing.map((p) => [productKey(p), p]));
  let updated = 0;
  const drafts = rows.map(({ line: _line, ...row }) => {
    const match = known.get(productKey(row));
    if (!match) return row;
    updated++;
    return { ...row, id: match.id, active: match.active };
  });
  return { drafts, created: drafts.length - updated, updated };
}
