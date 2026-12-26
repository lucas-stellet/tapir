/**
 * The corridors Tapir serves: the cities of Paraguay and the road legs between
 * them. Distances and transit times are approximations of the real roads
 * (Ruta 1, Ruta 2, Ruta 7…), good enough for planning, not for turn-by-turn.
 */

export type CityCode = "ASU" | "CDE" | "ENY" | "PJC" | "CVO" | "SDG";

export const CITY_NAMES: Record<CityCode, string> = {
  ASU: "Asunción",
  CDE: "Ciudad del Este",
  ENY: "Encarnación",
  PJC: "Pedro Juan Caballero",
  CVO: "Coronel Oviedo",
  SDG: "Salto del Guairá",
};

export interface Corridor {
  /** The two ends of the leg, either direction. */
  origin: CityCode;
  destination: CityCode;
  distanceKm: number;
  /** Door-to-door hours a standard shipment takes on this leg. */
  transitHours: number;
  /** Far legs — borders, the east, the north — pay a remote surcharge. */
  remote: boolean;
  /** Crossing the Brazilian or Argentine border means customs. */
  crossBorder: boolean;
}

export const CORRIDORS: readonly Corridor[] = [
  leg("ASU", "CDE", 327, 5, true, true), // Ruta 2 + Ruta 7, the Paraná bridges
  leg("ASU", "ENY", 365, 5.5, false, true), // Ruta 1 south, the Argentine bridge at Posadas
  leg("ASU", "PJC", 536, 8, true, true), // the long climb to the Brazilian border
  leg("ASU", "CVO", 132, 2.5, false, false), // Ruta 2, the crossroads
  leg("CDE", "SDG", 115, 2, true, true), // Ruta 10, the Itaipú lake country
  leg("SDG", "ASU", 410, 6.5, true, false), // Ruta 10 and Ruta 3, the long way down to the capital
  leg("PJC", "CVO", 404, 6, true, true), // Ruta 3 across the north to the Brazilian border
] as const;

function leg(
  origin: CityCode,
  destination: CityCode,
  distanceKm: number,
  transitHours: number,
  remote: boolean,
  crossBorder: boolean,
): Corridor {
  return { origin, destination, distanceKm, transitHours, remote, crossBorder };
}

export class UnknownCorridorError extends Error {
  constructor(readonly origin: CityCode, readonly destination: CityCode) {
    super(`no corridor between ${origin} and ${destination}`);
  }
}

/** Find a leg in either direction. */
export function findCorridor(origin: CityCode, destination: CityCode): Corridor {
  if (origin === destination) throw new UnknownCorridorError(origin, destination);
  const corridor = CORRIDORS.find(
    (c) =>
      (c.origin === origin && c.destination === destination) ||
      (c.origin === destination && c.destination === origin),
  );
  if (corridor === undefined) throw new UnknownCorridorError(origin, destination);
  return corridor;
}
