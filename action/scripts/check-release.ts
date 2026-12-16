// The gate's check of the pin: `node scripts/check-release.ts`, the task
// action:release. It reads action/release.json, the actions' pin of
// sluice, and action/package.json, prints each finding of the pin's rule
// as `release: <finding>`, each naming its file, and exits 1 where there
// is any
// (sluice-install). It imports nothing from node_modules, so it needs no
// install.

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { pinFindings } from "./pin-rules.ts";

const action = join(import.meta.dirname, "..");

async function textOf(file: string): Promise<string | undefined> {
  try {
    return await readFile(join(action, file), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

const findings = pinFindings(await textOf("release.json"), (await textOf("package.json")) ?? "");
for (const finding of findings) console.error(`release: ${finding}`);
if (findings.length > 0) process.exit(1);
