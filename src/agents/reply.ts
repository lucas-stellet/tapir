/**
 * Checking what goes into an agent and what comes back from a model. Replies are
 * untrusted: a malformed one is a plain error, so the dispatcher retries it.
 */

import { CITY_NAMES, type CityCode } from "../domain/corridor.js";
import { PermanentAgentError } from "./runner.js";

export function parseJsonReply(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end < start) throw new Error(`reply is not JSON: ${text.slice(0, 120)}`);
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new Error(`reply is not JSON: ${text.slice(0, 120)}`);
  }
}

export function stringList(value: unknown, field: string, min: number, max: number): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string" || item.trim() === "")) {
    throw new Error(`${field} must be a list of non-empty strings`);
  }
  if (value.length < min || value.length > max) {
    throw new Error(`${field} must have ${min} to ${max} items, got ${value.length}`);
  }
  return value.map((item) => item.trim());
}

export function text(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim() === "") throw new Error(`${field} must be non-empty text`);
  return value.trim();
}

export function inputObject(input: unknown, role: string): Record<string, unknown> {
  if (typeof input !== "object" || input === null) {
    throw new PermanentAgentError(`${role} input must be an object`);
  }
  return input as Record<string, unknown>;
}

export function cityCode(value: unknown, field: string): CityCode {
  if (typeof value !== "string" || !(value in CITY_NAMES)) {
    throw new PermanentAgentError(`${field} must be one of ${Object.keys(CITY_NAMES).join(", ")}: ${String(value)}`);
  }
  return value as CityCode;
}

export function weightKg(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > 70) {
    throw new PermanentAgentError(`weightKg must be over 0 and up to 70: ${String(value)}`);
  }
  return value;
}
