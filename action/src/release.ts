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

/** Reads the pin's text, refusing the file and naming the key that is wrong. */
export function readRelease(text: string | undefined): Checked<Release> {
  if (text === undefined) return refuse(`the action's tree holds no pin, ${named}`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return refuse(`${named} is not JSON: ${(error as Error).message}`);
  }
  if (!isObject(parsed)) return refuse(`${named} is not a JSON object`);
  const pin = readPin(parsed.sluice);
  if (!pin.ok) return pin;
  const assets = parsed.assets;
  if (!isObject(assets)) {
    return refuse(`${named}'s assets is not an object: ${JSON.stringify(assets) ?? "missing"}`);
  }
  for (const archive of sluiceArchives) {
    const each = assets[archive];
    if (each === undefined) {
      return refuse(`${named}'s assets names no SHA-256 of ${archive}`);
    }
    if (typeof each !== "string" || !digest.test(each)) {
      return refuse(
        `${named}'s assets.${archive} is not a SHA-256 of 64 lowercase hexadecimal digits: ${JSON.stringify(each)}`,
      );
    }
  }
  const digests = {} as Record<SluiceArchive, string>;
  for (const archive of sluiceArchives) digests[archive] = assets[archive] as string;
  return accept({
    sluice: parsed.sluice as string,
    tag: pin.value.tag,
    version: pin.value.version,
    assets: digests,
  });
}
