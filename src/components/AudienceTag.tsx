import { AUDIENCE_LABELS } from '@shared/roles';
import { AUDIENCES, type Audience } from '@shared/storefront';
import { useStorefront } from '../data/storefront';

const TAGS: Record<Audience, string | null> = {
  public: null,
  reseller: 'Tarifs revendeur',
  wholesaler: 'Tarifs grossiste',
};

/**
 * Rappelle à un revendeur ou à un grossiste quels tarifs il regarde.
 * L'admin y choisit, lui, le statut dont il veut voir la boutique.
 */
export function AudienceTag() {
  const { audience, setPreview } = useStorefront();
  if (setPreview) {
    return (
      <label className="preview-as">
        Voir la boutique comme
        <select value={audience} onChange={(e) => setPreview(e.target.value as Audience)} data-testid="preview-as">
          {AUDIENCES.map((a) => (
            <option key={a} value={a}>
              {AUDIENCE_LABELS[a]}
            </option>
          ))}
        </select>
      </label>
    );
  }
  const tag = TAGS[audience];
  return tag ? <p className="tag">{tag}</p> : null;
}
