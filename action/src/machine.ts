// The runner's machine picks the archive of sluice that the actions
// download, for Linux on X64 or ARM64 and macOS on ARM64, the runners
// sluice publishes an archive for (sluice-install), and the archive of
// each setup, by sluice's own words for the system in the answer of
// `sluice job setup` (pool-setup). Any other runner is refused before
// anything is downloaded.

import { accept, type Checked, refuse } from "./checked.ts";
import type { SluiceArchive } from "./release.ts";

export interface Machine {
  /** The runner as `RUNNER_OS` and `RUNNER_ARCH` name it. */
  readonly system: string;
  readonly arch: string;
  readonly sluice: SluiceArchive;
  /** The runner as an archive of `sluice job setup`'s answer names it. */
  readonly answer: { readonly os: "linux" | "macos"; readonly arch: "x86_64" | "aarch64" };
}

export const machines: readonly Machine[] = [
  {
    system: "Linux",
    arch: "X64",
    sluice: "sluice-x86_64-linux.tar.gz",
    answer: { os: "linux", arch: "x86_64" },
  },
  {
    system: "Linux",
    arch: "ARM64",
    sluice: "sluice-aarch64-linux.tar.gz",
    answer: { os: "linux", arch: "aarch64" },
  },
  {
    system: "macOS",
    arch: "ARM64",
    sluice: "sluice-aarch64-darwin.tar.gz",
    answer: { os: "macos", arch: "aarch64" },
  },
];

/** The machine of the runner that `RUNNER_OS` and `RUNNER_ARCH` name. */
export function machineFor(system: string | undefined, arch: string | undefined): Checked<Machine> {
  const machine = machines.find((each) => each.system === system && each.arch === arch);
  if (machine !== undefined) return accept(machine);
  const named = (value: string | undefined, what: string) =>
    value === undefined || value === "" ? `an unnamed ${what}` : value;
  return refuse(
    `sluice-action runs on Linux on X64 or ARM64, or macOS on ARM64, the runners sluice publishes an archive for, and this runner is ${named(system, "system")} on ${named(arch, "machine")}`,
  );
}
