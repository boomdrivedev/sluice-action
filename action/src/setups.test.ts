import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { readSetups, setupsFile } from "./setups.ts";
import { table } from "./table.ts";

test("the tree pins proto 0.64.2, with a SHA-256 for each machine's archive", () => {
  const read = readSetups(readFileSync(setupsFile, "utf8"));
  assert.ok(read.ok);
  assert.deepEqual(read.value, {
    proto: {
      version: "0.64.2",
      assets: {
        "proto_cli-x86_64-unknown-linux-gnu.tar.xz":
          "2148571ecd36f85fb76a671515dccd73d187cc628c487d987b27f645d964c8a2",
        "proto_cli-aarch64-unknown-linux-gnu.tar.xz":
          "9259e0b72944ab1780fcbe9149dc806865e85b857e83332d7e8442e0f5409aa1",
        "proto_cli-aarch64-apple-darwin.tar.xz":
          "5bbcae319320c61aecf4a3a2f448b30e86b239ba4bca256677262048846e1fab",
      },
    },
  });
});

test("a tree with no setups' pins is refused", () => {
  assert.deepEqual(readSetups(undefined), {
    ok: false,
    words: "the action's tree holds no setups' pins, action/setups.json",
  });
});

// Each case is action/setups.json as a tree would hold it.
test("the setups' pins' table of wrong cases", (t) => {
  for (const each of table("setups")) {
    const answer = readSetups(each.text);
    assert.equal(answer.ok, false, each.name);
    t.assert.snapshot({ case: each.name, answer });
  }
});
