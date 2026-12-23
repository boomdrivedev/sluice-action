// What a check of an input answers: the value it read, or the words that
// refuse it. A refusal names what it refuses, and never a token's value.

export type Checked<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly words: string };

export function accept<T>(value: T): Checked<T> {
  return { ok: true, value };
}

export function refuse<T>(words: string): Checked<T> {
  return { ok: false, words };
}

/** The words of an exception that stopped the step, as the step fails with them. */
export function thrownWords(thrown: unknown): string {
  return `sluice-action failed: ${thrown instanceof Error ? thrown.message : String(thrown)}`;
}
