import { findCorridor, type CityCode, type Corridor } from "../domain/corridor.js";
import { type Prompter } from "./pi.js";
import { cityCode, inputObject, parseJsonReply, stringList, weightKg } from "./reply.js";
import { PermanentAgentError, type Agent } from "./runner.js";

export interface CustomsInput {
  origin: CityCode;
  destination: CityCode;
  weightKg: number;
}

export interface CustomsOutput {
  corridor: { origin: CityCode; destination: CityCode };
  required: boolean;
  documents: string[];
}

/**
 * The customs clerk's first pass. Whether a parcel crosses a border is a fact
 * of the corridor, decided here; only a cross-border parcel gets the model's
 * list of documents to gather. Taxes and filing are not decided here.
 */
export class CustomsAgent implements Agent {
  readonly role = "customs" as const;

  constructor(private readonly prompter: Prompter) {}

  async run(input: unknown): Promise<CustomsOutput> {
    const request = parseCustomsInput(input);
    const corridor = corridorFor(request);
    const base = { corridor: { origin: corridor.origin, destination: corridor.destination } };
    if (!corridor.crossBorder) return { ...base, required: false, documents: [] };

    const prompt = [
      "You prepare the paperwork checklist for a parcel that crosses a border in Paraguay.",
      `Leg: ${corridor.origin} to ${corridor.destination}, ${request.weightKg} kg parcel.`,
      "List the documents the courier needs to gather before the parcel can clear customs.",
      'Reply with JSON only: {"documents": ["<document>", ...]}',
    ].join("\n");
    const reply = parseJsonReply(await this.prompter.complete(prompt)) as { documents?: unknown };
    return { ...base, required: true, documents: stringList(reply.documents, "documents", 1, 12) };
  }
}

export function parseCustomsInput(input: unknown): CustomsInput {
  const raw = inputObject(input, "customs");
  const origin = cityCode(raw.origin, "origin");
  const destination = cityCode(raw.destination, "destination");
  if (origin === destination) throw new PermanentAgentError("origin and destination must differ");
  return { origin, destination, weightKg: weightKg(raw.weightKg) };
}

function corridorFor(request: CustomsInput): Corridor {
  try {
    return findCorridor(request.origin, request.destination);
  } catch (error) {
    throw new PermanentAgentError(error instanceof Error ? error.message : String(error));
  }
}
