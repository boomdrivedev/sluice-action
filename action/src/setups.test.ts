import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { readSetups, setupsFile } from "./setups.ts";
import { table } from "./table.ts";

test("the tree pins proto 0.63.1, with a SHA-256 for each machine's archive", () => {
  const read = readSetups(readFileSync(setupsFile, "utf8"));
  assert.ok(read.ok);
  assert.deepEqual(read.value, {
    proto: {
      version: "0.63.1",
      assets: {
        "proto_cli-x86_64-unknown-linux-gnu.tar.xz":
          "f4712f107ab31403ca3454e3cefcc96433f8970dbedc3cb310624ca537a64ea0",
        "proto_cli-aarch64-unknown-linux-gnu.tar.xz":
          "8809a83ebd818aeb34d9144a55c1726dd959212bc745ed9c6c0f9367a153893b",
        "proto_cli-aarch64-apple-darwin.tar.xz":
          "8bfde4c862381eeb6e82d0858bb6215732cbd1e384e4eae45da8fa08095e0ffd",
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
