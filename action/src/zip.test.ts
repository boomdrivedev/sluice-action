import assert from "node:assert/strict";
import { test } from "node:test";
import { FakeSystem } from "./system.fake.ts";
import { table } from "./table.ts";
import { readZip, unzipInto, writeZip, zipFolder } from "./zip.ts";

const text = (bytes: Uint8Array | undefined) => new TextDecoder().decode(bytes);

test("a folder with nested files is zipped and unzipped as it was", async () => {
  const system = new FakeSystem();
  system.place("/t/run/out/report.json", '{"checks":["cli:build"]}');
  system.place("/t/run/out/proof/cli-build/output.txt", "built\n".repeat(1000));
  system.place("/t/run/out/why", "");
  system.place("/t/run/out/bytes", new Uint8Array([0, 255, 1, 254]));
  const zip = await zipFolder(system, "/t/run/out");
  assert.ok(zip !== undefined);
  system.placeFolder("/t/sign");
  const unzipped = await unzipInto(system, zip, "/t/sign/report-1");
  assert.deepEqual(unzipped, {
    ok: true,
    value: ["bytes", "proof/cli-build/output.txt", "report.json", "why"],
  });
  assert.equal(
    text(await system.readBytes("/t/sign/report-1/report.json")),
    '{"checks":["cli:build"]}',
  );
  assert.equal(
    text(await system.readBytes("/t/sign/report-1/proof/cli-build/output.txt")),
    "built\n".repeat(1000),
  );
  assert.equal(text(await system.readBytes("/t/sign/report-1/why")), "");
  assert.deepEqual(
    await system.readBytes("/t/sign/report-1/bytes"),
    new Uint8Array([0, 255, 1, 254]),
  );
  assert.equal(system.modeOf("/t/sign/report-1"), 0o700);
});

test("a folder that holds no file is zipped as nothing", async () => {
  const system = new FakeSystem();
  system.placeFolder("/t/run/out");
  assert.equal(await zipFolder(system, "/t/run/out"), undefined);
});

test("each entry is deflated, and the same entries make the same archive", () => {
  const entries = [{ name: "report.json", bytes: new TextEncoder().encode("{}".repeat(500)) }];
  const zip = writeZip(entries);
  assert.ok(zip.length < 200);
  assert.deepEqual(writeZip(entries), zip);
  assert.deepEqual(readZip(zip), { ok: true, value: entries });
});

// Each case is an archive as a download hands it, base64-encoded, with how
// it was made.
test("the archive's table of wrong cases", (t) => {
  for (const each of table("zip")) {
    const { base64 } = JSON.parse(each.text) as { base64: string };
    const answer = readZip(new Uint8Array(Buffer.from(base64, "base64")));
    assert.equal(answer.ok, false, each.name);
    t.assert.snapshot({ case: each.name, answer });
  }
});

test("a wrong archive writes no file", async () => {
  const system = new FakeSystem();
  system.placeFolder("/t/sign");
  const [climbs] = table("zip").filter((each) => each.name === "a-path-that-climbs-out");
  const { base64 } = JSON.parse(climbs?.text ?? "{}") as { base64: string };
  const got = await unzipInto(
    system,
    new Uint8Array(Buffer.from(base64, "base64")),
    "/t/sign/report-1",
  );
  assert.equal(got.ok, false);
  assert.deepEqual(system.acts, []);
});
