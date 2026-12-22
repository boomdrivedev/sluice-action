import assert from "node:assert/strict";
import { test } from "node:test";
import { machineFor } from "./machine.ts";

test("Linux on X64 takes sluice's x86_64 Linux archive, and is linux on x86_64 in its answer", () => {
  const machine = machineFor("Linux", "X64");
  assert.ok(machine.ok);
  assert.equal(machine.value.sluice, "sluice-x86_64-linux.tar.gz");
  assert.deepEqual(machine.value.answer, { os: "linux", arch: "x86_64" });
});

test("Linux on ARM64 takes sluice's aarch64 Linux archive, and is linux on aarch64 in its answer", () => {
  const machine = machineFor("Linux", "ARM64");
  assert.ok(machine.ok);
  assert.equal(machine.value.sluice, "sluice-aarch64-linux.tar.gz");
  assert.deepEqual(machine.value.answer, { os: "linux", arch: "aarch64" });
});

test("macOS on ARM64 takes sluice's aarch64 macOS archive, and is macos on aarch64 in its answer", () => {
  const machine = machineFor("macOS", "ARM64");
  assert.ok(machine.ok);
  assert.equal(machine.value.sluice, "sluice-aarch64-darwin.tar.gz");
  assert.deepEqual(machine.value.answer, { os: "macos", arch: "aarch64" });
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
