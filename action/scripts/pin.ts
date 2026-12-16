// The pin's move: `node action/scripts/pin.ts <version or tag>`, run by a
// person or an agent on a branch. It takes a sluice version `<x.y.z>` or a
// fix build's tag `sluice-<commit>`, refuses any other form before it
// downloads anything, downloads the three archives of that release,
// refuses a release that lacks any, and writes action/release.json with
// each archive's SHA-256. It writes no other file, reads no tag and runs
// no git: the move lands as an ordinary commit through sluice's gate
// (sluice-install).

import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Checked } from "../src/checked.ts";
import { download } from "../src/download.ts";
import { NodeSystem } from "../src/node-system.ts";
import { archiveUrl, type SluiceArchive, sluiceArchives } from "../src/release.ts";
import { digestsOf, pinTarget, renderRelease } from "./pin-rules.ts";

const tree = join(import.meta.dirname, "..", "..");
const system = new NodeSystem();

function must<T>(checked: Checked<T>): T {
  if (checked.ok) return checked.value;
  console.error(`::error::${checked.words}`);
  process.exit(1);
}

const target = must(pinTarget(process.argv[2] ?? ""));

const downloads = {} as Record<SluiceArchive, Checked<Uint8Array>>;
for (const archive of sluiceArchives) {
  downloads[archive] = await download(system, archiveUrl(target.tag, archive));
}
const digests = must(digestsOf(target, downloads));

await writeFile(join(tree, "action", "release.json"), renderRelease(target.sluice, digests));
console.log(`action/release.json pins sluice ${target.sluice}`);
