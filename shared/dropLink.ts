/**
 * Lien d'import : une liste préparée hors du site arrive dans l'administration par la fin de
 * l'adresse (« …/admin#liste=… »). Cette partie d'une adresse, le fragment, n'est jamais envoyée
 * au serveur : la liste ne quitte pas le navigateur de l'admin, et rien n'en est écrit dans le
 * dépôt. Le lien ne fait que préremplir l'écran ; rien n'est enregistré sans le bouton de l'admin.
 */

/** « liste » préremplit « Importer une liste », « livraison » la grille du transporteur. */
export const DROP_KEYS = ['liste', 'livraison'] as const;
export type DropKey = (typeof DROP_KEYS)[number];

/** Au-delà, le contenu est refusé : aucune liste de parfums n'approche cette taille. */
export const DROP_MAX_BYTES = 200_000;

const toBase64Url = (bytes: Uint8Array): string => {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const fromBase64Url = (text: string): Uint8Array<ArrayBuffer> | null => {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) return null;
  try {
    const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
};

/** Fait passer des octets par un flux de (dé)compression. Rend null si le flux échoue ou dépasse la limite. */
async function through(
  bytes: Uint8Array<ArrayBuffer>,
  stream: CompressionStream | DecompressionStream,
  limit: number,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const writer = stream.writable.getWriter();
  const written = writer
    .write(bytes)
    .then(() => writer.close())
    .catch(() => undefined);
  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }
  await written;
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/**
 * Texte → contenu du lien. « z. » annonce un texte compressé (deflate), « t. » un texte tel quel,
 * pour un navigateur qui ne saurait pas décompresser.
 */
export async function encodeDrop(text: string, compress = true): Promise<string> {
  const bytes = new TextEncoder().encode(text.trim());
  if (bytes.byteLength === 0) throw new Error('Rien à mettre dans le lien : le texte est vide.');
  if (bytes.byteLength > DROP_MAX_BYTES) throw new Error('Texte trop long pour un lien.');
  if (!compress) return `t.${toBase64Url(bytes)}`;
  const packed = await through(bytes, new CompressionStream('deflate-raw'), DROP_MAX_BYTES);
  if (!packed) throw new Error('La compression a échoué.');
  return `z.${toBase64Url(packed)}`;
}

/** Contenu du lien → texte. Rend null pour tout contenu illisible, tronqué, vide ou trop gros. */
export async function decodeDrop(payload: string): Promise<string | null> {
  const kind = payload.slice(0, 2);
  if (kind !== 'z.' && kind !== 't.') return null;
  const bytes = fromBase64Url(payload.slice(2));
  if (!bytes) return null;
  let raw: Uint8Array<ArrayBuffer> | null = bytes;
  if (kind === 'z.') {
    if (typeof DecompressionStream === 'undefined') return null;
    raw = await through(bytes, new DecompressionStream('deflate-raw'), DROP_MAX_BYTES);
  }
  if (!raw || raw.byteLength > DROP_MAX_BYTES) return null;
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(raw).trim();
    return text === '' ? null : text;
  } catch {
    return null;
  }
}

/** Ce que porte le fragment d'une adresse : « #liste=…&livraison=… ». Tout le reste est ignoré. */
export function readDropFragment(hash: string): Partial<Record<DropKey, string>> {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const found: Partial<Record<DropKey, string>> = {};
  for (const key of DROP_KEYS) {
    const value = params.get(key);
    // Un contenu démesuré n'est même pas mis de côté.
    if (value && value.length <= DROP_MAX_BYTES * 2) found[key] = value;
  }
  return found;
}

/** Adresse de l'admin + textes à déposer → lien complet. */
export async function dropLink(adminUrl: string, texts: Partial<Record<DropKey, string>>): Promise<string> {
  const parts: string[] = [];
  for (const key of DROP_KEYS) {
    const text = texts[key];
    if (text !== undefined) parts.push(`${key}=${await encodeDrop(text)}`);
  }
  if (parts.length === 0) throw new Error('Rien à mettre dans le lien.');
  return `${adminUrl.replace(/#.*$/, '')}#${parts.join('&')}`;
}
