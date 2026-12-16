// The rules of the pin's scripts, each a value in and a value out: the
// form a pin takes, the release file its move writes, and what the gate
// finds wrong with it (sluice-install). action/release.json is the
// actions' pin of sluice: one sluice release or fix build, and the SHA-256
// of each of its three archives
// (a-tools-workflows-run-its-release-or-a-stuck-releases-fix-build). It is
// never the action's version (no-file-of-a-tree-carries-a-version).

import { createHash } from "node:crypto";
import { accept, type Checked, refuse } from "../src/checked.ts";
import { readPin, releaseFaults, type SluiceArchive, sluiceArchives } from "../src/release.ts";

/** What a move pins: a version, or a fix build's tag, and the tag it reads. */
export interface Target {
  readonly sluice: string;
  readonly tag: string;
}

/** The pin a move is given, refused where it is not `<x.y.z>` or `sluice-<commit>`, or is 0.0.0. */
export function pinTarget(sluice: string): Checked<Target> {
  const pin = readPin(sluice);
  if (!pin.ok) {
    return refuse(
      `the pin is not a sluice version <x.y.z> other than 0.0.0, or a fix build sluice-<commit> of 7 to 40 hexadecimal digits: ${JSON.stringify(sluice)}`,
    );
  }
  return accept({ sluice, tag: pin.value.tag });
}

/** Each archive's SHA-256, refused naming each archive the release lacks and the answer it got. */
export function digestsOf(
  target: Target,
  downloads: Readonly<Record<SluiceArchive, Checked<Uint8Array>>>,
): Checked<Record<SluiceArchive, string>> {
  const missing = sluiceArchives.filter((archive) => !downloads[archive].ok);
  if (missing.length > 0) {
    const answers = missing.map((archive) => {
      const got = downloads[archive];
      return `${archive} (${got.ok ? "ok" : got.words})`;
    });
    return refuse(
      `sluice's release ${target.tag} lacks an archive the pin names: ${answers.join("; ")}`,
    );
  }
  const digests = {} as Record<SluiceArchive, string>;
  for (const archive of sluiceArchives) {
    const got = downloads[archive];
    if (got.ok) digests[archive] = createHash("sha256").update(got.value).digest("hex");
  }
  return accept(digests);
}

/** The release file that the pin's move writes. */
export function renderRelease(
  sluice: string,
  digests: Readonly<Record<SluiceArchive, string>>,
): string {
  const lines = sluiceArchives.map(
    (archive) => `    ${JSON.stringify(archive)}: ${JSON.stringify(digests[archive])}`,
  );
  return `{\n  "sluice": ${JSON.stringify(sluice)},\n  "assets": {\n${lines.join(",\n")}\n  }\n}\n`;
}

/** The release file's assets, where it is a JSON object whose assets is one; none otherwise. */
function assetsOf(release: string | undefined): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(release ?? "");
  } catch {
    return {};
  }
  const isObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);
  return isObject(parsed) && isObject(parsed.assets) ? parsed.assets : {};
}

/**
 * What the gate finds wrong with the pin: one finding per fault, in words
 * that name its file. `release` is the text of action/release.json,
 * undefined where the tree holds none, and `manifest` the text of
 * action/package.json. The release file must be one that the actions
 * read, naming a sluice and the SHA-256 of each of the three archives and
 * no other; the manifest must be a JSON object that names no `version`.
 */
export function pinFindings(release: string | undefined, manifest: string): string[] {
  const findings = releaseFaults(release);
  for (const name of Object.keys(assetsOf(release))) {
    if (!(sluiceArchives as readonly string[]).includes(name)) {
      findings.push(`action/release.json names ${name}, which is no archive of sluice's`);
    }
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(manifest);
  } catch {
    parsed = undefined;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    findings.push("action/package.json is not a JSON object");
  } else if ("version" in parsed) {
    findings.push(
      `action/package.json names the version ${JSON.stringify((parsed as Record<string, unknown>).version)}, and no file of the tree carries a version`,
    );
  }
  return findings;
}
