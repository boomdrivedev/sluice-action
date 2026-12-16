import assert from "node:assert/strict";
import { test } from "node:test";
import { download } from "./download.ts";
import { FakeSystem } from "./system.fake.ts";

const asset =
  "https://github.com/boomdrivedev/sluice/releases/download/v0.135.0/sluice-x86_64-linux.tar.gz";
const stored =
  "https://release-assets.githubusercontent.com/github-production-release-asset/1?sig=x";

test("a download follows the release's redirect to the bytes", async () => {
  const system = new FakeSystem();
  system.serve("GET", asset, { status: 302, headers: { Location: stored } });
  system.serve("GET", stored, { status: 200, bytes: "sluice" });
  const got = await download(system, asset);
  assert.ok(got.ok);
  assert.equal(new TextDecoder().decode(got.value), "sluice");
  assert.deepEqual(
    system.actsOf("request").map((each) => each.url),
    [asset, stored],
  );
});

test("a redirect to another host is sent no Authorization, and one to the same host is", async () => {
  const system = new FakeSystem();
  const api = "https://api.github.com/repos/o/r/actions/artifacts/7/zip";
  const moved = "https://api.github.com/repos/o/r/actions/artifacts/7/zip2";
  system.serve("GET", api, {
    status: 302,
    headers: { location: "/repos/o/r/actions/artifacts/7/zip2" },
  });
  system.serve("GET", moved, { status: 302, headers: { location: stored } });
  system.serve("GET", stored, { status: 200, bytes: "zip" });
  const got = await download(system, api, { Authorization: "Bearer ghs_ab", Accept: "*/*" });
  assert.ok(got.ok);
  const requests = system.actsOf("request");
  assert.equal(requests[0]?.headers.authorization, "Bearer ghs_ab");
  assert.equal(requests[1]?.headers.authorization, "Bearer ghs_ab");
  assert.deepEqual(requests[2]?.headers, { accept: "*/*" });
});

test("an answer of 404 names the address and 404", async () => {
  const got = await download(new FakeSystem(), asset);
  assert.deepEqual(got, { ok: false, words: `the download of ${asset} failed: 404 Not Found` });
});

test("an address no server answers names the error", async () => {
  const system = new FakeSystem();
  system.serve("GET", asset, () => ({
    reached: false,
    error: "fetch failed: getaddrinfo ENOTFOUND",
  }));
  const got = await download(system, asset);
  assert.deepEqual(got, {
    ok: false,
    words: `the download of ${asset} failed: fetch failed: getaddrinfo ENOTFOUND`,
  });
});

test("more than five redirects, and a redirect to another scheme, are refused", async () => {
  const system = new FakeSystem();
  system.serve("GET", asset, { status: 302, headers: { location: asset } });
  const loop = await download(system, asset);
  assert.equal(loop.ok, false);
  assert.match(loop.ok ? "" : loop.words, /redirected more than 5 times$/);
  assert.equal(system.actsOf("request").length, 6);
  const other = new FakeSystem();
  other.serve("GET", asset, { status: 302, headers: { location: "file:///etc/passwd" } });
  const file = await download(other, asset);
  assert.match(file.ok ? "" : file.words, /redirected to file: $/);
});
