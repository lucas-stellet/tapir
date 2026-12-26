import { CITY_NAMES, CORRIDORS, findCorridor, type CityCode, type Corridor } from "../domain/corridor.js";
import { type Prompter } from "./pi.js";
import { cityCode, inputObject, parseJsonReply } from "./reply.js";
import { PermanentAgentError, type Agent } from "./runner.js";

export interface RouteInput {
  origin: CityCode;
  destination: CityCode;
}

export interface RouteOutput {
  path: CityCode[];
  legs: Corridor[];
  distanceKm: number;
  transitHours: number;
}

/**
 * The route planner. The model proposes a path over the known corridors; the
 * path is accepted only if every hop is a real leg and the ends match the request.
 */
export class RouteAgent implements Agent {
  readonly role = "route" as const;

  constructor(private readonly prompter: Prompter) {}

  async run(input: unknown): Promise<RouteOutput> {
    const request = parseRouteInput(input);
    const legList = CORRIDORS.map((c) => `${c.origin} - ${c.destination} (${c.distanceKm} km, ${c.transitHours} h)`).join("\n");
    const prompt = [
      "You plan parcel routes between the cities of Paraguay.",
      `Only these legs exist (both directions):\n${legList}`,
      `Plan a route from ${request.origin} to ${request.destination} using only those legs.`,
      'Reply with JSON only: {"path": ["<CITY>", "<CITY>", ...]} listing every city in order, using the codes above.',
    ].join("\n");
    const reply = parseJsonReply(await this.prompter.complete(prompt)) as { path?: unknown };
    const path = checkedPath(reply.path, request);

    const legs = path.slice(1).map((to, i) => findCorridor(path[i]!, to));
    return {
      path,
      legs,
      distanceKm: legs.reduce((sum, leg) => sum + leg.distanceKm, 0),
      transitHours: legs.reduce((sum, leg) => sum + leg.transitHours, 0),
    };
  }
}

export function parseRouteInput(input: unknown): RouteInput {
  const raw = inputObject(input, "route");
  const origin = cityCode(raw.origin, "origin");
  const destination = cityCode(raw.destination, "destination");
  if (origin === destination) throw new PermanentAgentError("origin and destination must differ");
  return { origin, destination };
}

function checkedPath(value: unknown, request: RouteInput): CityCode[] {
  if (!Array.isArray(value) || value.length < 2) throw new Error("path must list at least two cities");
  const path = value.map((city) => {
    if (typeof city !== "string" || !(city in CITY_NAMES)) throw new Error(`path has an unknown city: ${String(city)}`);
    return city as CityCode;
  });
  if (path[0] !== request.origin || path[path.length - 1] !== request.destination) {
    throw new Error(`path must run from ${request.origin} to ${request.destination}`);
  }
  if (new Set(path).size !== path.length) throw new Error("path must not revisit a city");
  for (let i = 1; i < path.length; i++) {
    try {
      findCorridor(path[i - 1]!, path[i]!);
    } catch {
      throw new Error(`no leg between ${path[i - 1]} and ${path[i]}`);
    }
  }
  return path;
}
