import assert from "node:assert/strict";
import { test } from "node:test";
import { type Folders, isWithheld, programVariables, withheld } from "./variables.ts";

/** A small generator of the runner's variables, seeded so a failure repeats. */
function generator(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  const pick = <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)] as T;
  const word = () =>
    Array.from({ length: 1 + Math.floor(next() * 8) }, () =>
      pick([..."ABCDEFGHIJKLMNOPQRSTUVWXYZ_0123456789"]),
    ).join("");
  const value = () =>
    Array.from({ length: Math.floor(next() * 12) }, () => pick([..."ab:/=_ \n%$ghs"])).join("");
  const name = () =>
    pick([
      () => pick(withheld),
      () => `INPUT_${word()}`,
      () => `STATE_${word()}`,
      () => pick(["PATH", "HOME", "GITHUB_SHA", "RUNNER_TEMP", "PROTO_HOME", "ACTIONS_STEP_DEBUG"]),
      () => word(),
    ])();
  return { next, pick, value, name };
}

test("every program sees the runner's variables less the withheld, with the run's bin, then the setups' folders in order, first on PATH", () => {
  for (let seed = 1; seed <= 500; seed += 1) {
    const random = generator(seed);
    const runner: Record<string, string> = {};
    for (let count = Math.floor(random.next() * 20); count > 0; count -= 1) {
      runner[random.name()] = random.value();
    }
    const folders = random.pick([
      {},
      { bin: "/t/run/bin" },
      { bin: "/t/run/bin", path: [] },
      { bin: "/t/run/bin", path: ["/t/run/nix/bin"] },
      { path: ["/t/run/proto/shims", "/t/run/proto/bin"], protoHome: "/t/run/proto" },
      {
        bin: "/t/run/bin",
        path: ["/t/run/proto/shims", "/t/run/proto/bin", "/nix/store/d/bin", "/t/run/nix/bin"],
        protoHome: "/t/run/proto",
      },
    ] as Folders[]);
    const env = programVariables(runner, folders);

    for (const name of Object.keys(env)) {
      assert.ok(!isWithheld(name), `seed ${seed}: ${name} reached a program`);
    }
    for (const [name, value] of Object.entries(runner)) {
      if (isWithheld(name) || name === "PATH") continue;
      if (name === "PROTO_HOME" && folders.protoHome !== undefined) continue;
      assert.equal(env[name], value, `seed ${seed}: ${name}`);
    }
    const first = [...(folders.bin === undefined ? [] : [folders.bin]), ...(folders.path ?? [])];
    const path = runner.PATH ?? "";
    const expected = [...first, ...(path === "" ? [] : [path])].join(":");
    assert.equal(env.PATH ?? "", expected, `seed ${seed}: PATH`);
    // Where no setup gives a PROTO_HOME, the job's own stands, or none.
    assert.equal(env.PROTO_HOME, folders.protoHome ?? runner.PROTO_HOME, `seed ${seed}`);
  }
});

test("the input token and the runtime token reach no program", () => {
  const env = programVariables({
    PATH: "/usr/bin",
    INPUT_TOKEN: "ghs_ab",
    ACTIONS_RUNTIME_TOKEN: "runtime",
    ACTIONS_RESULTS_URL: "https://results.example/",
    ACTIONS_ID_TOKEN_REQUEST_URL: "https://token.example/",
    ACTIONS_ID_TOKEN_REQUEST_TOKEN: "id",
    GITHUB_SHA: "9a1c0de",
  });
  assert.deepEqual(env, { PATH: "/usr/bin", GITHUB_SHA: "9a1c0de" });
  assert.ok(!Object.values(env).includes("ghs_ab"));
});
