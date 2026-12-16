import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { accept, refuse } from "../src/checked.ts";
import { table } from "../src/table.ts";
import { digestsOf, pinFindings, pinTarget, renderRelease } from "./pin-rules.ts";

const bytes = (text: string) => new TextEncoder().encode(text);
const manifest = JSON.stringify({ name: "sluice-action", private: true, type: "module" });

test("a pin of a version or a fix build has no finding", () => {
  const digests = {
    "sluice-x86_64-linux.tar.gz": "a".repeat(64),
    "sluice-aarch64-linux.tar.gz": "b".repeat(64),
    "sluice-aarch64-darwin.tar.gz": "c".repeat(64),
  };
  for (const sluice of ["0.135.0", "sluice-e181483"]) {
    assert.deepEqual(pinFindings(renderRelease(sluice, digests), manifest), []);
  }
});

// Each case is the pin and the manifest as a tree would hold them: `release`
// as JSON, or none where the tree holds no pin, and `manifest` as JSON or
// `manifest_text` as raw text.
interface PinCase {
  readonly release?: unknown;
  readonly manifest?: unknown;
  readonly manifest_text?: string;
}

test("the gate's table of wrong pins", (t) => {
  for (const each of table("pin")) {
    const { release, manifest, manifest_text } = JSON.parse(each.text) as PinCase;
    const findings = pinFindings(
      release === undefined ? undefined : JSON.stringify(release),
      manifest_text ?? JSON.stringify(manifest),
    );
    assert.notDeepEqual(findings, [], each.name);
    t.assert.snapshot({ case: each.name, findings });
  }
});

test("a move takes a version as its tag, and a fix build as it is", () => {
  assert.deepEqual(pinTarget("0.135.0"), accept({ sluice: "0.135.0", tag: "v0.135.0" }));
  assert.deepEqual(
    pinTarget("sluice-0a1b2c3"),
    accept({ sluice: "sluice-0a1b2c3", tag: "sluice-0a1b2c3" }),
  );
});

test("a move to another form, or to 0.0.0, is refused before any download", () => {
  for (const sluice of ["latest", "v0.135.0", "0.0.0", "sluice-0a1b2c", ""]) {
    const target = pinTarget(sluice);
    assert.equal(target.ok, false, sluice);
    assert.match(target.ok ? "" : target.words, /^the pin is not a sluice version/);
  }
});

test("a move writes each archive's SHA-256 as downloaded", () => {
  const digests = digestsOf(
    { sluice: "sluice-0a1b2c3", tag: "sluice-0a1b2c3" },
    {
      "sluice-x86_64-linux.tar.gz": accept(bytes("x64")),
      "sluice-aarch64-linux.tar.gz": accept(bytes("arm64")),
      "sluice-aarch64-darwin.tar.gz": accept(bytes("darwin")),
    },
  );
  assert.ok(digests.ok);
  assert.equal(
    renderRelease("sluice-0a1b2c3", digests.value),
    `{
  "sluice": "sluice-0a1b2c3",
  "assets": {
    "sluice-x86_64-linux.tar.gz": "${digests.value["sluice-x86_64-linux.tar.gz"]}",
    "sluice-aarch64-linux.tar.gz": "${digests.value["sluice-aarch64-linux.tar.gz"]}",
    "sluice-aarch64-darwin.tar.gz": "${digests.value["sluice-aarch64-darwin.tar.gz"]}"
  }
}
`,
  );
  assert.equal(
    digests.value["sluice-aarch64-darwin.tar.gz"],
    createHash("sha256").update("darwin").digest("hex"),
  );
});

test("a release with no ARM64 Linux archive is refused, naming it", () => {
  const url =
    "https://github.com/boomdrivedev/sluice/releases/download/v0.135.0/sluice-aarch64-linux.tar.gz";
  assert.deepEqual(
    digestsOf(
      { sluice: "0.135.0", tag: "v0.135.0" },
      {
        "sluice-x86_64-linux.tar.gz": accept(bytes("x64")),
        "sluice-aarch64-linux.tar.gz": refuse(`the download of ${url} failed: 404 Not Found`),
        "sluice-aarch64-darwin.tar.gz": accept(bytes("darwin")),
      },
    ),
    refuse(
      `sluice's release v0.135.0 lacks an archive the pin names: sluice-aarch64-linux.tar.gz (the download of ${url} failed: 404 Not Found)`,
    ),
  );
});
