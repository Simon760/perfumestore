/**
 * Statuts des comptes et codes d'invitation.
 *
 * - admin : le propriétaire de la boutique, lui seul ;
 * - wholesaler (grossiste) : un apporteur d'affaires, qui vend à ses propres revendeurs ;
 * - reseller (revendeur) ;
 * - customer (retail) : le client final. Il n'a besoin ni de code ni de compte.
 *
 * Un compte grossiste ou revendeur s'obtient avec un code d'invitation créé par l'admin.
 */
import type { Audience } from './storefront';

export type Role = 'admin' | 'wholesaler' | 'reseller' | 'customer';

/** Statuts qu'un code d'invitation peut donner. */
export type InviteRole = 'wholesaler' | 'reseller';
export const INVITE_ROLES: readonly InviteRole[] = ['reseller', 'wholesaler'];

export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Admin',
  wholesaler: 'Grossiste',
  reseller: 'Revendeur',
  customer: 'Retail',
};

export function roleFrom(value: unknown): Role {
  return value === 'admin' || value === 'wholesaler' || value === 'reseller' ? value : 'customer';
}

export function isInviteRole(value: unknown): value is InviteRole {
  return value === 'wholesaler' || value === 'reseller';
}

/** Liste de prix que lit un statut. L'admin choisit laquelle il regarde ; par défaut celle des revendeurs. */
export function audienceOf(role: Role): Audience {
  if (role === 'wholesaler') return 'wholesaler';
  if (role === 'reseller' || role === 'admin') return 'reseller';
  return 'public';
}

export const AUDIENCE_LABELS: Record<Audience, string> = {
  public: 'Retail',
  reseller: 'Revendeur',
  wholesaler: 'Grossiste',
};

export const INVITES_COLLECTION = 'invites';

/** Sans I, L, O, 0 ni 1 : un code dicté ou recopié ne se lit pas de travers. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 10;

/**
 * Code d'invitation au hasard, de la forme « K7M2Q-9XH4T ».
 * `randomBytes` rend n octets aléatoires (crypto.getRandomValues dans le navigateur).
 */
export function newInviteCode(randomBytes: (n: number) => Uint8Array): string {
  // Tirage sans biais : un octet au-delà du dernier multiple de 31 est rejeté.
  const limit = 256 - (256 % ALPHABET.length);
  let code = '';
  while (code.length < CODE_LENGTH) {
    for (const byte of randomBytes(CODE_LENGTH * 2)) {
      if (byte >= limit || code.length >= CODE_LENGTH) continue;
      code += ALPHABET[byte % ALPHABET.length];
    }
  }
  return `${code.slice(0, 5)}-${code.slice(5)}`;
}

/** Remet un code saisi à la main dans sa forme d'origine ; chaîne vide s'il ne peut pas en être un. */
export function normalizeInviteCode(text: string): string {
  const bare = text.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (bare.length !== CODE_LENGTH) return '';
  return `${bare.slice(0, 5)}-${bare.slice(5)}`;
}

export interface Invite {
  code: string;
  role: InviteRole;
  /** À qui l'admin destine ce code. */
  label: string;
  active: boolean;
  createdAtMs: number | null;
}

export function inviteFromDoc(code: string, data: unknown): Invite | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  if (!isInviteRole(d.role)) return null;
  const created = d.createdAt as { toMillis?: () => number } | undefined;
  return {
    code,
    role: d.role,
    label: typeof d.label === 'string' ? d.label : '',
    active: d.active === true,
    createdAtMs: created && typeof created.toMillis === 'function' ? created.toMillis() : null,
  };
}
