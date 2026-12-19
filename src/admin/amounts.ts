/** Lit un montant saisi avec une virgule ou un point ; null si vide ou invalide. */
export function parseAmount(text: string): number | null {
  const cleaned = text.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  if (cleaned === '' || !/^\d*\.?\d*$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

export function amountText(value: number | null): string {
  return value === null ? '' : String(value).replace('.', ',');
}
