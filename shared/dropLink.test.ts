import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { DROP_MAX_BYTES, decodeDrop, dropLink, encodeDrop, readDropFragment } from './dropLink';

// Chiffres inventés.
const LIST = [
  'Maison Lune ; Oud Royal ; 100 ; 260 ; 260 ; 90€ ; 110€ ; 135',
  "Atelier Éole ; Fleur d'Été ; 50 ; 181,5 ; 181,5 ; 60€ ; 75€ ; 95",
].join('\n');
const GRID = ['marge ; 15', '1 ; 20 ; 23 ; 26 ; 28', 'info ; Livraison à domicile'].join('\n');

describe('contenu du lien', () => {
  it('rend le texte tel quel, accents compris', async () => {
    const payload = await encodeDrop(LIST);
    expect(payload).toMatch(/^z\.[A-Za-z0-9_-]+$/);
    expect(await decodeDrop(payload)).toBe(LIST);
  });

  it('accepte aussi un texte non compressé', async () => {
    const payload = await encodeDrop(LIST, false);
    expect(payload).toMatch(/^t\.[A-Za-z0-9_-]+$/);
    expect(await decodeDrop(payload)).toBe(LIST);
  });

  it('compresse une liste répétitive', async () => {
    const long = Array.from({ length: 40 }, (_, i) => `Maison Lune ; Oud ${i} ; 100 ; 260 ; 260 ; 90€ ; 110€ ; 135`);
    const payload = await encodeDrop(long.join('\n'));
    expect(payload.length).toBeLessThan(long.join('\n').length / 2);
  });

  it('lit un contenu compressé par un autre outil', async () => {
    const payload = `z.${deflateRawSync(Buffer.from(LIST, 'utf8')).toString('base64url')}`;
    expect(await decodeDrop(payload)).toBe(LIST);
  });

  it('retire les blancs autour du texte', async () => {
    expect(await decodeDrop(await encodeDrop(`\n\n${GRID}\n  `))).toBe(GRID);
  });

  it('refuse un texte vide', async () => {
    await expect(encodeDrop('  \n ')).rejects.toThrow();
  });

  it.each([
    ['vide', ''],
    ['sans préfixe', 'abcdef'],
    ['préfixe inconnu', 'x.abcdef'],
    ['préfixe seul', 'z.'],
    ['caractères interdits', 'z.abc+def/=='],
    ["texte qui n'est pas de l'UTF-8", 't.____'],
    ['compression invalide', 'z.AAAAAAAAAAAAAAAA'],
  ])('rend null pour un contenu illisible : %s', async (_label, payload) => {
    expect(await decodeDrop(payload)).toBeNull();
  });

  it('rend null pour un lien tronqué', async () => {
    const payload = await encodeDrop(LIST);
    expect(await decodeDrop(payload.slice(0, payload.length - 12))).toBeNull();
  });

  it("refuse un contenu qui gonfle au-delà de la limite", async () => {
    const bomb = `z.${deflateRawSync(Buffer.alloc(DROP_MAX_BYTES + 1, 'a')).toString('base64url')}`;
    expect(bomb.length).toBeLessThan(2000);
    expect(await decodeDrop(bomb)).toBeNull();
    const plain = `t.${Buffer.alloc(DROP_MAX_BYTES + 1, 'a').toString('base64url')}`;
    expect(await decodeDrop(plain)).toBeNull();
  });
});

describe('adresse', () => {
  it('fabrique un lien que le site sait relire', async () => {
    const link = await dropLink('https://exemple.test/boutique/admin', { liste: LIST, livraison: GRID });
    expect(link.startsWith('https://exemple.test/boutique/admin#liste=z.')).toBe(true);
    const found = readDropFragment(new URL(link).hash);
    expect(Object.keys(found)).toEqual(['liste', 'livraison']);
    expect(await decodeDrop(found.liste!)).toBe(LIST);
    expect(await decodeDrop(found.livraison!)).toBe(GRID);
  });

  it('garde la liste hors de la partie envoyée au serveur', async () => {
    const url = new URL(await dropLink('https://exemple.test/admin', { liste: LIST }));
    expect(url.pathname + url.search).toBe('/admin');
  });

  it('remplace un fragment déjà présent', async () => {
    const link = await dropLink('https://exemple.test/admin#ancien', { livraison: GRID });
    expect(link).toMatch(/^https:\/\/exemple\.test\/admin#livraison=z\./);
  });

  it('refuse un lien sans contenu', async () => {
    await expect(dropLink('https://exemple.test/admin', {})).rejects.toThrow();
  });

  it('ignore les autres fragments', () => {
    expect(readDropFragment('')).toEqual({});
    expect(readDropFragment('#produits')).toEqual({});
    expect(readDropFragment('#autre=1&liste=')).toEqual({});
    expect(readDropFragment('#liste=z.abc')).toEqual({ liste: 'z.abc' });
  });

  it('ne met pas de côté un contenu démesuré', () => {
    expect(readDropFragment(`#liste=z.${'a'.repeat(DROP_MAX_BYTES * 2)}`)).toEqual({});
  });
});
