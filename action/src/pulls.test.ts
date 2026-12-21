import assert from "node:assert/strict";
import { test } from "node:test";
import { baseOf, readBase } from "./pulls.ts";
import { FakeSystem } from "./system.fake.ts";
import { table } from "./table.ts";

const head = "4f2c9e1".padEnd(40, "0");
const of = { head, headBranch: "feature", headRepository: "acme/web" };
const api = { url: "https://api.github.com", repository: "acme/web", token: "ghs_ab" };
const pulls = `https://api.github.com/repos/acme/web/commits/${head}/pulls`;
const pull = (number: number, ref: string, repository: string, base: string) => ({
  number,
  state: "closed",
  head: { ref, repo: { full_name: repository } },
  base: { ref: base, repo: { full_name: "acme/web" } },
});

test("the base is the one of the pull requests of the head's branch and repository", () => {
  assert.deepEqual(
    baseOf(
      [
        pull(5, "other", "acme/web", "bolt/x"),
        pull(6, "feature", "fork/web", "bolt/y"),
        pull(7, "feature", "acme/web", "main"),
        pull(8, "feature", "ACME/Web", "main"),
        "not a pull request",
      ],
      of,
    ),
    { ok: true, value: "main" },
  );
});

test("the list is read with the token, a page at a time, and its pull requests counted together", async () => {
  const system = new FakeSystem({});
  const first = Array.from({ length: 100 }, (_, index) => pull(index, "other", "acme/web", "x"));
  system.serve("GET", `${pulls}?per_page=100&page=1`, {
    status: 200,
    bytes: JSON.stringify(first),
  });
  system.serve("GET", `${pulls}?per_page=100&page=2`, {
    status: 200,
    bytes: JSON.stringify([pull(200, "feature", "acme/web", "main")]),
  });
  assert.deepEqual(await readBase(system, api, of), { ok: true, value: "main" });
  const asked = system.actsOf("request");
  assert.equal(asked.length, 2);
  assert.equal(asked[0]?.headers.authorization, "Bearer ghs_ab");
});

test("a token without pull-requests: read is named by the refusal", async () => {
  const system = new FakeSystem({});
  system.serve("GET", `${pulls}?per_page=100&page=1`, {
    status: 403,
    statusText: "Forbidden",
    bytes: '{"message":"Resource not accessible by integration"}',
  });
  assert.deepEqual(await readBase(system, api, of), {
    ok: false,
    words: `the list of the pull requests of the head ${head} answered 403 Forbidden: {"message":"Resource not accessible by integration"}; the sign job's token needs the permission pull-requests: read, and sluice-action signs nothing of it`,
  });
});

test("the head's base's table of wrong cases", (t) => {
  for (const each of table("pulls")) {
    const { pulls } = JSON.parse(each.text) as { pulls: unknown[] };
    const answer = baseOf(pulls, of);
    assert.equal(answer.ok, false, each.name);
    t.assert.snapshot({ case: each.name, answer });
  }
});
