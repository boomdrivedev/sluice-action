import assert from "node:assert/strict";
import { mkdtemp, readFile, realpath, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import {
  handOverSetup,
  layout,
  makeRunFolder,
  readRunState,
  removeRunFolder,
  saveSetup,
  saveState,
  stateNames,
} from "./folder.ts";
import { NodeSystem } from "./node-system.ts";

/** The real profile in a scratch folder, given the step's environment. */
class ScratchSystem extends NodeSystem {
  readonly env: Record<string, string>;
  constructor(env: Record<string, string>) {
    super();
    this.env = env;
  }
  override environment(): Readonly<Record<string, string>> {
    return { ...this.env };
  }
}

/** The STATE_* variables the runner gives the post step from $GITHUB_STATE's file commands. */
function stateOf(text: string): Record<string, string> {
  const env: Record<string, string> = {};
  const lines = text.split("\n");
  for (let index = 0; index < lines.length; index += 1) {
    const match = /^([^<=]+)<<(.+)$/.exec(lines[index] ?? "");
    if (match === null) continue;
    const [, name, delimiter] = match;
    const value: string[] = [];
    for (index += 1; lines[index] !== delimiter; index += 1) value.push(lines[index] ?? "");
    env[`STATE_${name}`] = value.join("\n");
  }
  return env;
}

let scratch: string;
before(async () => {
  scratch = await realpath(await mkdtemp(join(tmpdir(), "sluice-action-folder-")));
});
after(async () => rm(scratch, { recursive: true, force: true }));

test("the run's folder is the action's own under RUNNER_TEMP, with mode 0700, saved for the post step", async () => {
  const state = join(scratch, "state-1");
  const system = new ScratchSystem({ RUNNER_TEMP: scratch, GITHUB_STATE: state });
  const made = await makeRunFolder(system);
  assert.ok(made.ok);
  assert.match(made.value.root, new RegExp(`^${scratch}/sluice-action-[^/]+$`));
  assert.equal((await stat(made.value.root)).mode & 0o777, 0o700);
  assert.deepEqual(made.value, layout(made.value.root));
  assert.deepEqual(stateOf(await readFile(state, "utf8")), {
    STATE_folder: made.value.root,
  });
});

test("the post step reads back the folder, each fact and a chain's folders in their order", async () => {
  const state = join(scratch, "state-2");
  const system = new ScratchSystem({ RUNNER_TEMP: scratch, GITHUB_STATE: state });
  const made = await makeRunFolder(system);
  assert.ok(made.ok);
  await saveState(system, stateNames.sluice, join(made.value.bin, "sluice"));
  await saveState(system, stateNames.artifact, "sluice-run-linux-x64");
  await saveState(system, stateNames.ownMachine, "true");
  // proto's folders, then devenv's, then Nix's: the latest setup's first.
  const setup = {
    path: [
      join(made.value.proto, "shims"),
      join(made.value.proto, "bin"),
      "/nix/store/ipsch3mipk0f177354gsnw59lrn40fhp-devenv-2.4.0/bin",
      join(made.value.nix, "home", ".nix-profile", "bin"),
    ],
    protoHome: made.value.proto,
  };
  await saveSetup(system, setup);
  await saveState(system, stateNames.nix, "true");
  const read = readRunState({ RUNNER_TEMP: scratch, ...stateOf(await readFile(state, "utf8")) });
  assert.deepEqual(read, {
    ok: true,
    value: {
      folder: made.value,
      sluice: join(made.value.bin, "sluice"),
      artifact: "sluice-run-linux-x64",
      ownMachine: true,
      setup,
      nix: true,
    },
  });
});

test("a main step that saved only its folder installed no sluice, no setup and no Nix, and passed no --own-machine", () => {
  const root = join(scratch, "sluice-action-x");
  assert.deepEqual(readRunState({ RUNNER_TEMP: scratch, STATE_folder: root }), {
    ok: true,
    value: {
      folder: layout(root),
      sluice: undefined,
      artifact: undefined,
      ownMachine: false,
      setup: { path: [], protoHome: undefined },
      nix: false,
    },
  });
});

test("a main step that saved no folder leaves the post step nothing", () => {
  assert.deepEqual(readRunState({ RUNNER_TEMP: scratch }), { ok: true, value: undefined });
});

test("a folder that is not the action's own under RUNNER_TEMP is refused", () => {
  for (const root of [
    "/home/runner",
    join(scratch, "other"),
    join(scratch, "sluice-action-x", "y"),
  ]) {
    const read = readRunState({ RUNNER_TEMP: scratch, STATE_folder: root });
    assert.equal(read.ok, false, root);
  }
});

test("the post step removes the run's folder with all it holds, and leaves another folder", async () => {
  const state = join(scratch, "state-3");
  const system = new ScratchSystem({ RUNNER_TEMP: scratch, GITHUB_STATE: state });
  const made = await makeRunFolder(system);
  assert.ok(made.ok);
  await system.makeFolder(made.value.clone, 0o700);
  await system.writeFile(join(made.value.clone, "config"), "ghs_ab", 0o600);
  const post = new ScratchSystem({
    RUNNER_TEMP: scratch,
    ...stateOf(await readFile(state, "utf8")),
  });
  await removeRunFolder(post);
  await assert.rejects(stat(made.value.root), { code: "ENOENT" });

  const outside = new ScratchSystem({ RUNNER_TEMP: scratch, STATE_folder: scratch });
  await removeRunFolder(outside);
  assert.ok((await stat(scratch)).isDirectory());
});

test("a runner with no RUNNER_TEMP or no GITHUB_STATE is refused before any folder is made", async () => {
  const runners: Record<string, string>[] = [
    { GITHUB_STATE: join(scratch, "s") },
    { RUNNER_TEMP: scratch },
  ];
  for (const env of runners) {
    const made = await makeRunFolder(new ScratchSystem(env));
    assert.equal(made.ok, false);
  }
});

test("a failed setup is handed over as its step and then its why", async () => {
  const written: string[] = [];
  class RecordingSystem extends ScratchSystem {
    override async writeFile(path: string, data: string | Uint8Array, mode: number) {
      written.push(path);
      await super.writeFile(path, data, mode);
    }
  }
  const state = join(scratch, "state-4");
  const system = new RecordingSystem({ RUNNER_TEMP: scratch, GITHUB_STATE: state });
  const made = await makeRunFolder(system);
  assert.ok(made.ok);
  const { out } = made.value;
  await handOverSetup(system, made.value, "sluice job setup exited 1: no pool other\non GitHub");
  assert.deepEqual(written, [join(out, "step"), join(out, "why")]);
  assert.equal(await readFile(join(out, "step"), "utf8"), "setup");
  assert.equal(
    await readFile(join(out, "why"), "utf8"),
    "could not start: sluice job setup exited 1: no pool other\non GitHub",
  );
  assert.equal((await stat(out)).mode & 0o777, 0o700);
  for (const path of written) assert.equal((await stat(path)).mode & 0o777, 0o600, path);
});
