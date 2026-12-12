import { randomUUID } from 'expo-crypto';

/** Injectable clock and id source so tests are deterministic. */
let nowFn: () => number = () => Date.now();

export function now(): number {
  return nowFn();
}

export function setNow(fn: (() => number) | null): void {
  nowFn = fn ?? (() => Date.now());
}

export function newId(): string {
  return randomUUID();
}

/** Device IANA time zone, falling back to UTC. */
export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** Common timestamp fields for a new row. */
export function stamps(): { id: string; createdAt: number; updatedAt: number } {
  const t = now();
  return { id: newId(), createdAt: t, updatedAt: t };
}
