/**
 * The one logging utility. Later this forwards to a crash reporter; for now it
 * writes to the console in development and keeps a small in-memory ring buffer.
 */
type Level = 'debug' | 'info' | 'warn' | 'error';

interface Entry {
  level: Level;
  message: string;
  detail?: unknown;
  at: number;
}

const buffer: Entry[] = [];
const MAX = 100;

function write(level: Level, message: string, detail?: unknown): void {
  buffer.push({ level, message, detail, at: Date.now() });
  if (buffer.length > MAX) buffer.shift();
  if (typeof __DEV__ !== 'undefined' && __DEV__ && process.env.NODE_ENV !== 'test') {
    const fn = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
    fn(`[${level}] ${message}`, detail ?? '');
  }
}

export const logger = {
  debug: (m: string, d?: unknown) => write('debug', m, d),
  info: (m: string, d?: unknown) => write('info', m, d),
  warn: (m: string, d?: unknown) => write('warn', m, d),
  error: (m: string, d?: unknown) => write('error', m, d),
  recent: (): readonly Entry[] => buffer,
};
