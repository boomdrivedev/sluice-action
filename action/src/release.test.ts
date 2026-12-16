import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { readRelease, releaseFile } from "./release.ts";
import { table } from "./table.ts";

const digest = "a".repeat(64);
const assets = {
  "sluice-x86_64-linux.tar.gz": digest,
  "sluice-aarch64-linux.tar.gz": digest,
  "sluice-aarch64-darwin.tar.gz": digest,
};

test("the pin is the action's own release.json", () => {
  assert.equal(releaseFile, join(import.meta.dirname, "..", "release.json"));
  assert.ok(existsSync(releaseFile));
});

test("a version names the release tagged v<x.y.z>, which its install writes", () => {
  assert.deepEqual(readRelease(JSON.stringify({ sluice: "0.135.0", assets })), {
    ok: true,
    value: { sluice: "0.135.0", tag: "v0.135.0", version: "0.135.0", assets },
  });
});

test("a fix build is named by its prerelease's tag, as it is, with no version", () => {
  for (const sluice of ["sluice-e181483", `sluice-${"0123456789abcdef".repeat(2)}01234567`]) {
    assert.deepEqual(readRelease(JSON.stringify({ sluice, assets })), {
      ok: true,
      value: { sluice, tag: sluice, version: undefined, assets },
    });
  }
});

test("a tree with no pin is refused", () => {
  assert.deepEqual(readRelease(undefined), {
    ok: false,
    words: "the action's tree holds no pin, action/release.json",
  });
});

// Each case is action/release.json as a tree would hold it.
test("the pin's table of wrong cases", (t) => {
  for (const each of table("release")) {
    const answer = readRelease(each.text);
    assert.equal(answer.ok, false, each.name);
    t.assert.snapshot({ case: each.name, answer });
  }
});
