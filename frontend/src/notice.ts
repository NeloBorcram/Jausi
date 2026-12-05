/**
 * A one-off confirmation for the next page, e.g. after a deletion. Holds only a message key,
 * never account data, and is gone once it was shown.
 */
let pending: string | null = null;

export function setNotice(key: string): void {
  pending = key;
}

export function takeNotice(): string | null {
  const key = pending;
  pending = null;
  return key;
}
