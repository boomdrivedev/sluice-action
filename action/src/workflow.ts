// The runner's workflow commands, which the actions write themselves, with
// no toolkit: an output, a variable of the job and a value of the step's
// state, each in the delimited form that holds any line, a folder for the
// job's PATH, and the ::add-mask:: and ::error:: commands of the log.

import { randomUUID } from "node:crypto";
import { accept, type Checked, refuse } from "./checked.ts";

/** A new delimiter for one value of a file command. */
export type Delimiters = () => string;

const randomDelimiter: Delimiters = () => `ghadelimiter_${randomUUID()}`;

/**
 * A name and its value as a file command of $GITHUB_OUTPUT, $GITHUB_ENV or
 * $GITHUB_STATE, in the delimited form, its delimiter one that no line of
 * the value holds.
 */
export function fileCommand(
  name: string,
  value: string,
  delimiters: Delimiters = randomDelimiter,
): string {
  let delimiter = delimiters();
  while (value.includes(delimiter) || name.includes(delimiter)) delimiter = delimiters();
  return `${name}<<${delimiter}\n${value}\n${delimiter}\n`;
}

/** A folder as a line of $GITHUB_PATH, refused where it holds a line break. */
export function pathCommand(folder: string): Checked<string> {
  if (/[\r\n]/.test(folder)) {
    return refuse(
      `the folder ${JSON.stringify(folder)} holds a line break, so it cannot go on PATH`,
    );
  }
  return accept(`${folder}\n`);
}

function escapeData(text: string): string {
  return text.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
}

/** Asks the runner to mask each line of a value in the log. */
export function masks(value: string): string[] {
  return value
    .split(/\r?\n/)
    .filter((line) => line.trim() !== "")
    .map((line) => `::add-mask::${escapeData(line)}`);
}

/** Marks the step's failure in the log. */
export function error(words: string): string {
  return `::error::${escapeData(words)}`;
}

/** Marks a warning in the log. */
export function warning(words: string): string {
  return `::warning::${escapeData(words)}`;
}
