/** Amène un élément en haut de l'écran, juste sous le bandeau du taux, qui reste collé en haut de l'admin. */
export function scrollBelowRateBar(element: HTMLElement | null): void {
  if (!element) return;
  const bar = document.querySelector<HTMLElement>('.ratebar');
  const stuckAt = bar ? Number.parseFloat(getComputedStyle(bar).top) || 0 : 0;
  const covered = bar ? stuckAt + bar.getBoundingClientRect().height : 0;
  window.scrollTo({ top: element.getBoundingClientRect().top + window.scrollY - covered - 12 });
}
