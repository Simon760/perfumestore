import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { DROP_KEYS, decodeDrop, readDropFragment, type DropKey } from '@shared/dropLink';

// Lien d'import (voir shared/dropLink.ts). Le contenu du lien est mis de côté dans l'onglet,
// le temps d'arriver dans l'admin : il survit ainsi à un passage par la page de connexion.

const storageKey = (key: DropKey) => `perfumestore:lien:${key}`;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const notify = () => listeners.forEach((listener) => listener());

function read(key: DropKey): string | null {
  try {
    return sessionStorage.getItem(storageKey(key));
  } catch {
    return null;
  }
}

/** Met de côté ce que porte l'adresse (« #liste=… », « #livraison=… »), puis le retire de l'adresse. */
export function captureDropLink(): void {
  const found = readDropFragment(window.location.hash);
  const keys = DROP_KEYS.filter((key) => found[key] !== undefined);
  if (keys.length === 0) return;
  try {
    for (const key of keys) sessionStorage.setItem(storageKey(key), found[key]!);
  } catch {
    // Stockage refusé par le navigateur : le lien est ignoré, l'admin reste utilisable à la main.
  }
  // La liste ne reste ni dans la barre d'adresse ni dans l'historique.
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  notify();
}

/** À appeler une fois au démarrage : lit l'adresse d'arrivée, et un lien ouvert dans un onglet déjà sur le site. */
export function watchDropLinks(): void {
  captureDropLink();
  window.addEventListener('hashchange', captureDropLink);
}

export function hasPendingDrop(key?: DropKey): boolean {
  return (key ? [key] : DROP_KEYS).some((k) => read(k) !== null);
}

export function clearDrop(key: DropKey): void {
  try {
    sessionStorage.removeItem(storageKey(key));
  } catch {
    // Rien à retirer.
  }
  notify();
}

export interface Drop {
  /** Le texte reçu par lien, une fois lu. null : pas de lien, ou lecture en cours. */
  text: string | null;
  /** Un lien est arrivé, mais son contenu est illisible. */
  unreadable: boolean;
  /** À appeler quand le contenu a servi, ou que l'admin n'en veut pas. */
  clear(): void;
}

export function useDrop(key: DropKey): Drop {
  const payload = useSyncExternalStore(subscribe, () => read(key));
  const [decoded, setDecoded] = useState<{ payload: string; text: string | null } | null>(null);

  useEffect(() => {
    if (payload === null) {
      setDecoded(null);
      return;
    }
    let live = true;
    void decodeDrop(payload).then((text) => {
      if (live) setDecoded({ payload, text });
    });
    return () => {
      live = false;
    };
  }, [payload]);

  const clear = useCallback(() => clearDrop(key), [key]);
  const ready = payload !== null && decoded?.payload === payload;
  return { text: ready ? decoded.text : null, unreadable: ready && decoded.text === null, clear };
}
