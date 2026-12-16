// Installs, for one run, the sluice that the pin names: the archive for the
// runner's machine, from that release or fix build on
// github.com/boomdrivedev/sluice, extracted only once its SHA-256 equals
// the pin's (sluice-install). sluice goes into the run's own bin/ folder,
// with sluice.version beside it for a release and none for a fix build
// (a-tool-reads-its-version-from-the-package-that-installed-it), and
// nothing goes on the job's PATH.

import { createHash } from "node:crypto";
import { join } from "node:path";
import { accept, type Checked, refuse } from "./checked.ts";
import { download } from "./download.ts";
import type { Machine } from "./machine.ts";
import { archiveUrl, type Release } from "./release.ts";
import type { Ran, System } from "./system.ts";

/** The SHA-256 of bytes, in lowercase hexadecimal. */
export function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** The words of a program that exited other than 0: its exit code and its standard error. */
export function exited(what: string, ran: Ran): string {
  const words = ran.stderr.trim();
  return words === "" ? `${what} exited ${ran.code}` : `${what} exited ${ran.code}: ${words}`;
}

/** The file beside sluice that names a release's version, as sluice reads it. */
export const versionFile = "sluice.version";

/** The programs each archive holds at its top. */
export const sluicePrograms = ["sluice", "wt-submit"] as const;

/**
 * Downloads the archive into the run's folder, checks its digest, and
 * extracts sluice's programs into the run's bin/ with the runner's tar,
 * which runs with `env`. Answers the path of sluice.
 */
export async function installSluice(
  system: System,
  release: Release,
  machine: Machine,
  folder: string,
  env: Readonly<Record<string, string>>,
): Promise<Checked<string>> {
  const archive = machine.sluice;
  const pinned = release.assets[archive];
  const url = archiveUrl(release.tag, archive);
  system.print(`sluice-action installs sluice ${release.sluice} from ${url}`);
  const fetched = await download(system, url);
  if (!fetched.ok) return fetched;
  const got = sha256(fetched.value);
  if (got !== pinned) {
    return refuse(
      `${archive} of sluice ${release.sluice} has the SHA-256 ${got} as downloaded, and action/release.json names ${pinned}, so no sluice is extracted`,
    );
  }
  const path = join(folder, archive);
  const bin = join(folder, "bin");
  await system.writeFile(path, fetched.value, 0o600);
  await system.makeFolder(bin, 0o700);
  const tar = await system.run("tar", ["-xzf", path, "-C", bin, ...sluicePrograms], { env });
  if (tar.code !== 0) return refuse(exited(`tar's extraction of ${archive}`, tar));
  if (release.version !== undefined) {
    await system.writeFile(join(bin, versionFile), `${release.version}\n`, 0o644);
  }
  return accept(join(bin, "sluice"));
}
