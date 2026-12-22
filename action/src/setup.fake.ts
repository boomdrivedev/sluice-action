// What the unit tests of a pool's setups share: sluice's answers in the
// form the pinned sluice prints, their digests those of the fake's own
// bytes, and the programs of a Linux runner that installs them.

import { sha256 } from "./install.ts";
import type { Ran } from "./system.ts";
import type { FakeSystem } from "./system.fake.ts";

export const protoArchive = new TextEncoder().encode("proto's archive");
export const nixArchive = new TextEncoder().encode("Nix's archive");
export const cacheKey = "cache.nixos.org-1:6NCHdD59X431o0gWypbMrAURkbJ16ZPMQFGspcDShjY=";

/** The SHA-256 of devenv's NAR on every system of the fake, and as Nix writes it. */
export const devenvDigest = sha256(new TextEncoder().encode("devenv's NAR"));
export const devenvHash = "sha256:0narofdevenv";

/** The runners that setups are installed on, with each one's archives. */
export const runners = [
  {
    os: "Linux",
    arch: "X64",
    answer: { os: "linux", arch: "x86_64" },
    proto: "proto_cli-x86_64-unknown-linux-gnu",
    nix: "nix-2.36.0-x86_64-linux",
    devenv: "/nix/store/hjx1wsj7r5zgmzsj3fw9r5g4qafxhj45-devenv-2.4.0",
  },
  {
    os: "Linux",
    arch: "ARM64",
    answer: { os: "linux", arch: "aarch64" },
    proto: "proto_cli-aarch64-unknown-linux-gnu",
    nix: "nix-2.36.0-aarch64-linux",
    devenv: "/nix/store/ipsch3mipk0f177354gsnw59lrn40fhp-devenv-2.4.0",
  },
  {
    os: "macOS",
    arch: "ARM64",
    answer: { os: "macos", arch: "aarch64" },
    proto: "proto_cli-aarch64-apple-darwin",
    nix: "nix-2.36.0-aarch64-darwin",
    devenv: "/nix/store/gh411anz5b210m9az4f1n1pkb98mli35-devenv-2.4.0",
  },
] as const;

export const protoUrl = (inner: string) =>
  `https://github.com/moonrepo/proto/releases/download/v0.64.2/${inner}.tar.xz`;
export const nixUrl = (inner: string) =>
  `https://releases.nixos.org/nix/nix-2.36.0/${inner}.tar.xz`;

const proto = (sha = sha256(protoArchive)) => ({
  name: "proto",
  version: "0.64.2",
  archives: runners.map((each) => ({ ...each.answer, url: protoUrl(each.proto), sha256: sha })),
});
const nix = (sha = sha256(nixArchive)) => ({
  name: "nix",
  version: "2.36.0",
  archives: runners.map((each) => ({ ...each.answer, url: nixUrl(each.nix), sha256: sha })),
});
const devenv = {
  name: "devenv",
  version: "2.4.0",
  archives: runners.map((each) => ({
    ...each.answer,
    store_path: each.devenv,
    sha256: devenvDigest,
  })),
};

/** Each setup as the answer names it. */
export const setups = {
  proto: { name: "proto", given_by: null, installs: [proto()], entering: null },
  protoOf: (sha: string) => ({
    name: "proto",
    given_by: null,
    installs: [proto(sha)],
    entering: null,
  }),
  protoOfDevenv: { name: "proto", given_by: "devenv", installs: [], entering: null },
  nix: { name: "nix", given_by: null, installs: [nix()], entering: null },
  devenv: {
    name: "devenv",
    given_by: null,
    installs: [nix(), devenv],
    entering: ["devenv", "print-dev-env"],
  },
  mise: {
    name: "mise",
    given_by: null,
    installs: [
      {
        name: "mise",
        version: "2026.12.1",
        archives: runners.map((each) => ({
          ...each.answer,
          url: "https://example.com/mise.tar.xz",
          sha256: "a".repeat(64),
        })),
      },
    ],
    entering: null,
  },
};

/** `sluice job setup --json`'s answer for a pool that names a chain. */
export function answer(...setup: readonly unknown[]): Ran {
  return { code: 0, stdout: `${JSON.stringify({ pool: "github", setup })}\n`, stderr: "" };
}

/** Serves every archive, and gives the runner the programs that install a chain in the run's folder. */
export function serveSetups(system: FakeSystem, run: string): void {
  for (const each of runners) {
    system.serve("GET", protoUrl(each.proto), { status: 200, bytes: protoArchive });
    system.serve("GET", nixUrl(each.nix), { status: 200, bytes: nixArchive });
  }
  const passed = { code: 0, stdout: "", stderr: "" };
  system.programs.set("tar", () => passed);
  system.programs.set("test", (args, _options, fake) => ({
    ...passed,
    code: fake.folders.has(args[1] ?? "") ? 0 : 1,
  }));
  system.programs.set(`${run}/nix/release/install`, (_args, _options, fake) => {
    fake.placeFolder("/nix");
    return passed;
  });
  system.programs.set("nix-store", (args) => ({
    ...passed,
    stdout: args[0] === "--query" ? `${devenvHash}\n` : `${args[1]}\n`,
  }));
  system.programs.set("nix-hash", () => ({ ...passed, stdout: `${devenvDigest}\n` }));
}
