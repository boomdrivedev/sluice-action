// The runner's machine picks both archives the actions download: sluice's
// and proto's, for Linux on X64 or ARM64 and macOS on ARM64, the runners
// sluice publishes an archive for (sluice-install). Any other runner is
// refused before anything is downloaded.

import { accept, type Checked, refuse } from "./checked.ts";
import type { SluiceArchive } from "./release.ts";
import type { ProtoArchive } from "./setups.ts";

export interface Machine {
  /** The runner as `RUNNER_OS` and `RUNNER_ARCH` name it. */
  readonly system: string;
  readonly arch: string;
  readonly sluice: SluiceArchive;
  readonly proto: ProtoArchive;
}

export const machines: readonly Machine[] = [
  {
    system: "Linux",
    arch: "X64",
    sluice: "sluice-x86_64-linux.tar.gz",
    proto: "proto_cli-x86_64-unknown-linux-gnu.tar.xz",
  },
  {
    system: "Linux",
    arch: "ARM64",
    sluice: "sluice-aarch64-linux.tar.gz",
    proto: "proto_cli-aarch64-unknown-linux-gnu.tar.xz",
  },
  {
    system: "macOS",
    arch: "ARM64",
    sluice: "sluice-aarch64-darwin.tar.gz",
    proto: "proto_cli-aarch64-apple-darwin.tar.xz",
  },
];

/** The archives for the runner that `RUNNER_OS` and `RUNNER_ARCH` name. */
export function machineFor(system: string | undefined, arch: string | undefined): Checked<Machine> {
  const machine = machines.find((each) => each.system === system && each.arch === arch);
  if (machine !== undefined) return accept(machine);
  const named = (value: string | undefined, what: string) =>
    value === undefined || value === "" ? `an unnamed ${what}` : value;
  return refuse(
    `sluice-action runs on Linux on X64 or ARM64, or macOS on ARM64, the runners sluice publishes an archive for, and this runner is ${named(system, "system")} on ${named(arch, "machine")}`,
  );
}
