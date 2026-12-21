import { formatEur } from '@shared/pricing';
import { SHIPPING_ZONES, zoneIndexOf, type ShippingCost, type ShippingRates } from '@shared/shipping';

/**
 * Tarifs de livraison par poids et par zone. Dans l'admin, `cost` ajoute sous
 * chaque prix ce que le transporteur facture ; la boutique ne le reçoit jamais.
 */
export function ShippingTable({
  rates,
  cost,
  country,
}: {
  rates: ShippingRates;
  cost?: ShippingCost;
  /** Dans le panier : seuls les tarifs de ce pays sont montrés. */
  country?: string;
}) {
  const only = country === undefined ? -1 : zoneIndexOf(country);
  const zones = SHIPPING_ZONES.map((zone, z) => ({ zone, z })).filter(({ z }) => only < 0 || z === only);
  const costLine = (cents: number | undefined, suffix = '') =>
    cents === undefined ? null : (
      <small className="ship-cost">
        coût {formatEur(cents)}
        {suffix}
      </small>
    );
  return (
    <div className="shipping-rates">
      <div className="table-wrap">
        <table className="shipping-table" data-testid="shipping-table">
          <thead>
            <tr>
              <th scope="col">Colis jusqu'à</th>
              {zones.map(({ zone }) => (
                <th scope="col" className="num" key={zone.id}>
                  {only < 0 ? zone.label : country}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rates.flat.map((row, r) => (
              <tr key={`flat-${row.kg}`}>
                <th scope="row">{row.kg} kg</th>
                {zones.map(({ zone, z }) => (
                  <td className="num" key={zone.id}>
                    {row.byZone[z] === undefined ? '—' : formatEur(row.byZone[z] * 100)}
                    {cost && costLine(cost.flat[r]?.byZone[z])}
                  </td>
                ))}
              </tr>
            ))}
            {rates.perKg.map((row, r) => (
              <tr key={`kg-${row.fromKg}`}>
                <th scope="row">
                  {row.fromKg} à {row.toKg} kg
                </th>
                {zones.map(({ zone, z }) => (
                  <td className="num" key={zone.id}>
                    {row.centsByZone[z] === undefined ? '—' : `${formatEur(row.centsByZone[z])}${only < 0 ? '/kg' : ' le kilo'}`}
                    {cost && costLine(cost.perKg[r]?.centsByZone[z])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rates.perKg.length > 0 && rates.cartonCents > 0 && (
        <p className="muted">
          Au kilo, s'ajoute un supplément de {formatEur(rates.cartonCents)} par envoi
          {cost ? ` (coût ${formatEur(cost.cartonCents)})` : ''}.
        </p>
      )}
      {only < 0 && (
        <ul className="zones">
          {SHIPPING_ZONES.filter((zone) => zone.countries.length > 1).map((zone) => (
            <li key={zone.id}>
              <strong>{zone.label}</strong> : {zone.countries.join(', ')}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
