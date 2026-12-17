import { DEFAULT_LAUNCH_AT } from "./site";

export type TimeLeft = {
  done: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
};

const ZERO: TimeLeft = { done: true, days: 0, hours: 0, minutes: 0, seconds: 0 };

/** Parse an ISO date string to epoch ms. Invalid input falls back to the default launch date. */
export function parseLaunchAt(value: string | undefined | null, fallback: string = DEFAULT_LAUNCH_AT): number {
  const parsed = value ? Date.parse(value) : Number.NaN;
  if (Number.isFinite(parsed)) return parsed;
  return Date.parse(fallback);
}

/** Whole seconds are rounded up so the display hits 00:00:00:00 exactly when `done` flips. */
export function getTimeLeft(targetMs: number, nowMs: number): TimeLeft {
  if (!Number.isFinite(targetMs) || !Number.isFinite(nowMs)) return ZERO;
  const totalSeconds = Math.ceil((targetMs - nowMs) / 1000);
  if (totalSeconds <= 0) return ZERO;
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return { done: false, days, hours, minutes, seconds };
}

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}
