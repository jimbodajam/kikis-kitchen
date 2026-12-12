/**
 * Tiny persisted player preferences. localStorage may be missing (tests, some embedded
 * browsers) or throw (privacy modes), so every access is guarded and falls back to defaults.
 */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const FIRST_SHIFT_DONE = 'kiki.firstShiftDone';
const HINTS = 'kiki.hints';

function defaultStore(): KeyValueStore | null {
  try {
    return (globalThis as { localStorage?: KeyValueStore }).localStorage ?? null;
  } catch {
    return null;
  }
}

function read(store: KeyValueStore | null, key: string): string | null {
  try {
    return store?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(store: KeyValueStore | null, key: string, value: string): void {
  try {
    store?.setItem(key, value);
  } catch {
    // Storage full or blocked: the preference just won't stick.
  }
}

export class Prefs {
  constructor(private readonly store: KeyValueStore | null = defaultStore()) {}

  /** True until a shift has been played to the end once. */
  get firstShift(): boolean {
    return read(this.store, FIRST_SHIFT_DONE) !== '1';
  }

  markFirstShiftDone(): void {
    write(this.store, FIRST_SHIFT_DONE, '1');
  }

  get hintsOn(): boolean {
    return read(this.store, HINTS) !== 'off';
  }

  set hintsOn(on: boolean) {
    write(this.store, HINTS, on ? 'on' : 'off');
  }
}
