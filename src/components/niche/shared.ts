import { ApiError } from "@/lib/api-client";
import type { PersonId } from "@/lib/types";

/** Whose niche this page shows: you (with your token) or, in demo mode, a seed persona. */
export type Subject = { id: PersonId; token: string; name?: string; demo: boolean };

export const NICHE_OFF = "Niche detection is being switched on. Try again in a little while.";

export function isOff(e: unknown): boolean {
  return e instanceof ApiError && e.status === 404;
}
export function isDenied(e: unknown): boolean {
  return e instanceof ApiError && (e.status === 401 || e.status === 403);
}
export function errText(e: unknown, fallback = "Something went wrong. Try again."): string {
  if (isOff(e)) return NICHE_OFF;
  if (isDenied(e)) return "We could not confirm it is you from this browser. Add your data again to get a fresh key.";
  return e instanceof Error && e.message ? e.message : fallback;
}
