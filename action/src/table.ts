// A table of cases for one input, which a unit test reads: the folder
// action/src/cases/<input>/, each case one file, in the order of their
// names (wrong-input-is-one-table-of-cases-for-each-input). The test
// compares each case's answer with its snapshot.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface Case {
  /** The case's file name, without its extension. */
  readonly name: string;
  /** The case's file, as it is. */
  readonly text: string;
}

export function table(input: string): Case[] {
  const folder = join(import.meta.dirname, "cases", input);
  return readdirSync(folder)
    .sort()
    .map((file) => ({
      name: file.replace(/\.[^.]*$/, ""),
      text: readFileSync(join(folder, file), "utf8"),
    }));
}
