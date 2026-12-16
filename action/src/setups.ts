// The setups' pins, action/setups.json: the proto release that the checks
// action installs where the claimed run's pool names the setup proto, by
// its version and the SHA-256 of its archive for each machine a runner can
// be (pool-setup; a-pool-names-the-setup-of-its-machines). A change moves
// a pin.

import { join } from "node:path";
import { accept, type Checked, refuse } from "./checked.ts";

/** proto's archives: Linux with glibc on X64 or ARM64, and macOS on ARM64. */
export const protoArchives = [
  "proto_cli-x86_64-unknown-linux-gnu.tar.xz",
  "proto_cli-aarch64-unknown-linux-gnu.tar.xz",
  "proto_cli-aarch64-apple-darwin.tar.xz",
] as const;
export type ProtoArchive = (typeof protoArchives)[number];

export interface SetupPins {
  readonly proto: {
    /** proto's release, `<x.y.z>`. */
    readonly version: string;
    /** The SHA-256 of each archive by its name, in lowercase hexadecimal. */
    readonly assets: Readonly<Record<ProtoArchive, string>>;
  };
}

/** The setups' pins of the action's own tree. */
export const setupsFile: string = join(import.meta.dirname, "..", "setups.json");

const named = "action/setups.json";
const version = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/;
const digest = /^[0-9a-f]{64}$/;

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Reads the setups' pins, refusing the file and naming the key that is wrong. */
export function readSetups(text: string | undefined): Checked<SetupPins> {
  if (text === undefined) return refuse(`the action's tree holds no setups' pins, ${named}`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return refuse(`${named} is not JSON: ${(error as Error).message}`);
  }
  if (!isObject(parsed)) return refuse(`${named} is not a JSON object`);
  const proto = parsed.proto;
  if (!isObject(proto)) {
    return refuse(`${named}'s proto is not an object: ${JSON.stringify(proto) ?? "missing"}`);
  }
  if (typeof proto.version !== "string" || !version.test(proto.version)) {
    return refuse(
      `${named}'s proto.version is not a version <x.y.z>: ${JSON.stringify(proto.version) ?? "missing"}`,
    );
  }
  const assets = proto.assets;
  if (!isObject(assets)) {
    return refuse(
      `${named}'s proto.assets is not an object: ${JSON.stringify(assets) ?? "missing"}`,
    );
  }
  const digests = {} as Record<ProtoArchive, string>;
  for (const archive of protoArchives) {
    const each = assets[archive];
    if (each === undefined) {
      return refuse(`${named}'s proto.assets names no SHA-256 of ${archive}`);
    }
    if (typeof each !== "string" || !digest.test(each)) {
      return refuse(
        `${named}'s proto.assets.${archive} is not a SHA-256 of 64 lowercase hexadecimal digits: ${JSON.stringify(each)}`,
      );
    }
    digests[archive] = each;
  }
  return accept({ proto: { version: proto.version, assets: digests } });
}
