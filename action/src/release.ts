// The pin, action/release.json: the one sluice that each action of the
// tree installs, and the SHA-256 of each of its three archives
// (sluice-install). It names a sluice release by its version, read as the
// tag v<x.y.z>, or a stuck release's fix build by its prerelease's tag,
// sluice-<commit>, read as it is
// (a-tools-workflows-run-its-release-or-a-stuck-releases-fix-build). A file
// that names 0.0.0 pins no sluice, and the action runs nothing.

import { join } from "node:path";
import { accept, type Checked, refuse } from "./checked.ts";

/** sluice's archives, one for each machine a runner can be. */
export const sluiceArchives = [
  "sluice-x86_64-linux.tar.gz",
  "sluice-aarch64-linux.tar.gz",
  "sluice-aarch64-darwin.tar.gz",
] as const;
export type SluiceArchive = (typeof sluiceArchives)[number];

export interface Release {
  /** The pin as the file names it: `<x.y.z>`, or `sluice-<commit>`. */
  readonly sluice: string;
  /** The release's tag on github.com/boomdrivedev/sluice. */
  readonly tag: string;
  /** A release's version, which its install writes; undefined for a fix build. */
  readonly version: string | undefined;
  /** Each archive's SHA-256, in lowercase hexadecimal. */
  readonly assets: Readonly<Record<SluiceArchive, string>>;
}

/** The address of an archive of the sluice release or fix build a tag names. */
export function archiveUrl(tag: string, archive: SluiceArchive): string {
  return `https://github.com/boomdrivedev/sluice/releases/download/${tag}/${archive}`;
}

/** The pin of the action's own tree. */
export const releaseFile: string = join(import.meta.dirname, "..", "release.json");

const named = "action/release.json";
export const versionForm = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/;
export const fixBuildForm = /^sluice-[0-9a-f]{7,40}$/;
const digest = /^[0-9a-f]{64}$/;

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The tag a pin names: v<x.y.z> for a version, the fix build's own tag as it is. */
export function readPin(sluice: unknown): Checked<{ tag: string; version: string | undefined }> {
  if (typeof sluice === "string" && versionForm.test(sluice)) {
    if (sluice === "0.0.0") {
      return refuse(
        `${named} pins no sluice (0.0.0): this tree of the action installs none, so name a commit of the action whose pin names a sluice release or fix build`,
      );
    }
    return accept({ tag: `v${sluice}`, version: sluice });
  }
  if (typeof sluice === "string" && fixBuildForm.test(sluice)) {
    return accept({ tag: sluice, version: undefined });
  }
  return refuse(
    `${named}'s sluice is not a version <x.y.z> or a fix build sluice-<commit> of 7 to 40 hexadecimal digits: ${JSON.stringify(sluice) ?? "missing"}`,
  );
}

/** What a reading of the pin found: the release, or every fault in the order it is read. */
type Examined =
  | { readonly ok: true; readonly value: Release }
  | { readonly ok: false; readonly faults: readonly [string, ...string[]] };

function examine(text: string | undefined): Examined {
  const refused = (fault: string): Examined => ({ ok: false, faults: [fault] });
  if (text === undefined) return refused(`the action's tree holds no pin, ${named}`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return refused(`${named} is not JSON: ${(error as Error).message}`);
  }
  if (!isObject(parsed)) return refused(`${named} is not a JSON object`);
  const faults: string[] = [];
  const pin = readPin(parsed.sluice);
  if (!pin.ok) faults.push(pin.words);
  const digests: Partial<Record<SluiceArchive, string>> = {};
  const assets = parsed.assets;
  if (!isObject(assets)) {
    faults.push(`${named}'s assets is not an object: ${JSON.stringify(assets) ?? "missing"}`);
  } else {
    for (const archive of sluiceArchives) {
      const each = assets[archive];
      if (each === undefined) {
        faults.push(`${named}'s assets names no SHA-256 of ${archive}`);
      } else if (typeof each !== "string" || !digest.test(each)) {
        faults.push(
          `${named}'s assets.${archive} is not a SHA-256 of 64 lowercase hexadecimal digits: ${JSON.stringify(each)}`,
        );
      } else {
        digests[archive] = each;
      }
    }
  }
  const [first, ...rest] = faults;
  if (first !== undefined) return { ok: false, faults: [first, ...rest] };
  if (!pin.ok) return { ok: false, faults: [pin.words] };
  return {
    ok: true,
    value: {
      sluice: parsed.sluice as string,
      tag: pin.value.tag,
      version: pin.value.version,
      assets: digests as Record<SluiceArchive, string>,
    },
  };
}

/**
 * Every fault of the pin's text, in the order it is read, each naming the
 * file and the key that is wrong: none where it is a pin the actions read.
 */
export function releaseFaults(text: string | undefined): string[] {
  const examined = examine(text);
  return examined.ok ? [] : [...examined.faults];
}

/** Reads the pin's text, refusing the file with its first fault, which names the key that is wrong. */
export function readRelease(text: string | undefined): Checked<Release> {
  const examined = examine(text);
  return examined.ok ? accept(examined.value) : refuse(examined.faults[0]);
}
