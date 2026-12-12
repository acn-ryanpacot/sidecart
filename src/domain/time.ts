/**
 * Timestamps are UTC epoch milliseconds. Each run stores the IANA time zone it
 * started in, so its calendar date never shifts when the user travels (DECISIONS: C7).
 */

function parts(epochMs: number, timeZone: string): { y: string; m: string; d: string } {
  let fmt: Intl.DateTimeFormat;
  try {
    fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  } catch {
    fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  }
  const p = fmt.formatToParts(new Date(epochMs));
  const get = (type: string) => p.find((x) => x.type === type)?.value ?? '00';
  return { y: get('year'), m: get('month'), d: get('day') };
}

/** 'YYYY-MM-DD' in the given zone. */
export function localDateKey(epochMs: number, timeZone: string): string {
  const { y, m, d } = parts(epochMs, timeZone);
  return `${y}-${m}-${d}`;
}

/** 'YYYY-MM' in the given zone. */
export function monthKey(epochMs: number, timeZone: string): string {
  const { y, m } = parts(epochMs, timeZone);
  return `${y}-${m}`;
}
