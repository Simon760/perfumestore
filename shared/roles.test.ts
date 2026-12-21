import { describe, expect, it } from 'vitest';
import { audienceOf, inviteFromDoc, newInviteCode, normalizeInviteCode, roleFrom } from './roles';

describe('statuts', () => {
  it('un statut inconnu ou absent vaut retail', () => {
    expect(roleFrom('wholesaler')).toBe('wholesaler');
    expect(roleFrom('reseller')).toBe('reseller');
    expect(roleFrom('admin')).toBe('admin');
    expect(roleFrom('customer')).toBe('customer');
    expect(roleFrom('patron')).toBe('customer');
    expect(roleFrom(undefined)).toBe('customer');
  });

  it('chaque statut lit sa liste de prix', () => {
    expect(audienceOf('customer')).toBe('public');
    expect(audienceOf('reseller')).toBe('reseller');
    expect(audienceOf('wholesaler')).toBe('wholesaler');
    expect(audienceOf('admin')).toBe('reseller');
  });
});

describe("codes d'invitation", () => {
  const bytes = (values: number[]) => (n: number) => {
    const out = new Uint8Array(n);
    for (let i = 0; i < n; i++) out[i] = values[i % values.length];
    return out;
  };

  it('ont la forme XXXXX-XXXXX, sans caractère ambigu', () => {
    let seed = 7;
    const random = (n: number) => {
      const out = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        out[i] = (seed >> 16) & 0xff;
      }
      return out;
    };
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const code = newInviteCode(random);
      expect(code).toMatch(/^[A-HJKMNP-Z2-9]{5}-[A-HJKMNP-Z2-9]{5}$/);
      seen.add(code);
    }
    expect(seen.size).toBe(200);
  });

  it('écartent les octets qui fausseraient le tirage', () => {
    // 248 à 255 sont rejetés : seul l'octet 0 (« A ») compte.
    expect(newInviteCode(bytes([255, 250, 0]))).toBe('AAAAA-AAAAA');
  });

  it('se retrouvent quelle que soit la saisie', () => {
    expect(normalizeInviteCode(' k7m2q-9xh4t ')).toBe('K7M2Q-9XH4T');
    expect(normalizeInviteCode('K7M2Q9XH4T')).toBe('K7M2Q-9XH4T');
    expect(normalizeInviteCode('k7m2q 9xh4t')).toBe('K7M2Q-9XH4T');
    expect(normalizeInviteCode('K7M2Q')).toBe('');
    expect(normalizeInviteCode('')).toBe('');
    expect(normalizeInviteCode('../../users/x')).toBe('');
  });

  it('se lisent depuis la base', () => {
    expect(inviteFromDoc('K7M2Q-9XH4T', { role: 'reseller', label: 'Lina', active: true })).toEqual({
      code: 'K7M2Q-9XH4T',
      role: 'reseller',
      label: 'Lina',
      active: true,
      createdAtMs: null,
    });
    expect(inviteFromDoc('X', { role: 'wholesaler' })?.active).toBe(false);
    expect(inviteFromDoc('X', { role: 'admin', active: true })).toBeNull();
    expect(inviteFromDoc('X', undefined)).toBeNull();
  });
});
