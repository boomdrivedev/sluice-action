import assert from "node:assert/strict";
import { test } from "node:test";
import { machineFor } from "./machine.ts";

test("Linux on X64 takes sluice's and proto's x86_64 Linux archives", () => {
  const machine = machineFor("Linux", "X64");
  assert.ok(machine.ok);
  assert.equal(machine.value.sluice, "sluice-x86_64-linux.tar.gz");
  assert.equal(machine.value.proto, "proto_cli-x86_64-unknown-linux-gnu.tar.xz");
});

test("Linux on ARM64 takes sluice's and proto's aarch64 Linux archives", () => {
  const machine = machineFor("Linux", "ARM64");
  assert.ok(machine.ok);
  assert.equal(machine.value.sluice, "sluice-aarch64-linux.tar.gz");
  assert.equal(machine.value.proto, "proto_cli-aarch64-unknown-linux-gnu.tar.xz");
});

test("macOS on ARM64 takes sluice's and proto's aarch64 macOS archives", () => {
  const machine = machineFor("macOS", "ARM64");
  assert.ok(machine.ok);
  assert.equal(machine.value.sluice, "sluice-aarch64-darwin.tar.gz");
  assert.equal(machine.value.proto, "proto_cli-aarch64-apple-darwin.tar.xz");
});

test("a Windows runner is refused, naming Windows and X64", () => {
  assert.deepEqual(machineFor("Windows", "X64"), {
    ok: false,
    words:
      "sluice-action runs on Linux on X64 or ARM64, or macOS on ARM64, the runners sluice publishes an archive for, and this runner is Windows on X64",
  });
});

test("a macOS runner on X64, and a runner that names neither, are refused", () => {
  const intel = machineFor("macOS", "X64");
  assert.equal(intel.ok, false);
  assert.match(intel.ok ? "" : intel.words, /this runner is macOS on X64$/);
  const unnamed = machineFor(undefined, "");
  assert.match(
    unnamed.ok ? "" : unnamed.words,
    /this runner is an unnamed system on an unnamed machine$/,
  );
});
