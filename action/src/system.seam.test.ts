// The seam suite: the same answers of the real profile, node-system.ts, and
// of the fake, system.fake.ts. The fake has no tests of its own
// (a-fake-is-proved-by-its-seams-suite-alone).

import assert from "node:assert/strict";
import { mkdtemp, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { NodeSystem } from "./node-system.ts";
import type { RunOptions, System } from "./system.ts";
import { FakeSystem } from "./system.fake.ts";

/** What the suite needs of a profile beside its System. */
interface Profile {
  readonly system: System;
  /** An empty folder the suite writes in. */
  readonly scratch: string;
  /** A program that prints each argument on a line, then SEAM_WORD, HOME and its folder, prints `to stderr` on its standard error, and exits with SEAM_EXIT. */
  readonly echo: { readonly program: string; readonly args: readonly string[] };
  /** A program that writes `ready` to the file its one argument names, then waits for a signal, prints `got <signal>` and exits 7. */
  readonly waiter: { readonly program: string; readonly args: readonly string[] };
  /** Addresses that serve the suite's bytes, redirect to them, echo a request, answer 404, and reach no server. */
  readonly addresses: {
    readonly found: string;
    readonly moved: string;
    readonly echo: string;
    readonly missing: string;
    readonly unreachable: string;
  };
  setEnv(name: string, value: string): void;
  modeOf(path: string): Promise<number | undefined>;
  /** Waits until the waiter has written its file. */
  ready(file: string): Promise<void>;
  /** Gives the step a signal. */
  signal(signal: NodeJS.Signals): void;
  close(): Promise<void>;
}

const served = new TextEncoder().encode("sluice's bytes\n");

const echoes = `
for (const argument of process.argv.slice(2)) console.log(argument);
console.log("WORD=" + (process.env.SEAM_WORD ?? "-"));
console.log("HOME=" + (process.env.HOME ?? "-"));
console.log("CWD=" + process.cwd());
process.stderr.write("to stderr\\n");
process.exitCode = Number(process.env.SEAM_EXIT ?? "0");
`;

const waits = `
import { writeFileSync } from "node:fs";
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    console.log("got " + signal);
    process.exit(7);
  });
}
writeFileSync(process.argv[2], "ready");
setInterval(() => {}, 1000);
`;

async function realProfile(): Promise<Profile> {
  const scratch = await realpath(await mkdtemp(join(tmpdir(), "sluice-action-seam-")));
  const echo = join(scratch, "echo.mjs");
  const waiter = join(scratch, "wait.mjs");
  await writeFile(echo, echoes);
  await writeFile(waiter, waits);
  const server = createServer((request, response) => {
    if (request.url === "/asset") {
      response.writeHead(200, { "content-type": "application/octet-stream", "x-seam": "found" });
      response.end(served);
    } else if (request.url === "/moved") {
      response.writeHead(302, { location: "/asset" });
      response.end();
    } else if (request.url === "/echo") {
      const chunks: Buffer[] = [];
      request.on("data", (chunk: Buffer) => chunks.push(chunk));
      request.on("end", () => {
        response.writeHead(201, "Created");
        response.end(
          `${request.method} ${request.headers["x-seam"]} ${Buffer.concat(chunks).toString()}`,
        );
      });
    } else {
      response.writeHead(404, "Not Found");
      response.end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  // A port that no server listens on: one a server held, then let go.
  const closed = createServer();
  await new Promise<void>((resolve) => closed.listen(0, "127.0.0.1", resolve));
  const closedPort = (closed.address() as AddressInfo).port;
  await new Promise<void>((resolve) => closed.close(() => resolve()));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const set: string[] = [];
  return {
    system: new NodeSystem(),
    scratch: join(scratch, "space"),
    echo: { program: process.execPath, args: [echo] },
    waiter: { program: process.execPath, args: [waiter] },
    addresses: {
      found: `${origin}/asset`,
      moved: `${origin}/moved`,
      echo: `${origin}/echo`,
      missing: `${origin}/missing`,
      unreachable: `http://127.0.0.1:${closedPort}/asset`,
    },
    setEnv(name, value) {
      process.env[name] = value;
      set.push(name);
    },
    async modeOf(path) {
      try {
        return (await stat(path)).mode & 0o777;
      } catch {
        return undefined;
      }
    },
    async ready(file) {
      for (let tries = 0; tries < 200; tries += 1) {
        if ((await readFile(file, "utf8").catch(() => "")) === "ready") return;
        await sleep(25);
      }
      throw new Error(`the waiter never wrote ${file}`);
    },
    signal(signal) {
      process.kill(process.pid, signal);
    },
    async close() {
      for (const name of set) delete process.env[name];
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await rm(scratch, { recursive: true, force: true });
    },
  };
}

async function fakeProfile(): Promise<Profile> {
  const fake = new FakeSystem();
  fake.placeFolder("/scratch");
  fake.programs.set("/bin/echo-seam", (args, options: RunOptions) => ({
    code: Number(options.env.SEAM_EXIT ?? "0"),
    stdout: [
      ...args,
      `WORD=${options.env.SEAM_WORD ?? "-"}`,
      `HOME=${options.env.HOME ?? "-"}`,
      `CWD=${options.cwd ?? "-"}`,
      "",
    ].join("\n"),
    stderr: "to stderr\n",
  }));
  fake.programs.set("/bin/wait-seam", async (args, _options, system) => {
    await system.writeFile(args[0] ?? "", "ready", 0o644);
    const signal = await system.nextSignal();
    return { code: 7, stdout: `got ${signal}\n`, stderr: "" };
  });
  const origin = "http://127.0.0.1:1";
  fake.serve("GET", `${origin}/asset`, {
    status: 200,
    headers: { "Content-Type": "application/octet-stream", "X-Seam": "found" },
    bytes: served,
  });
  fake.serve("GET", `${origin}/moved`, { status: 302, headers: { Location: "/asset" } });
  fake.serve("POST", `${origin}/echo`, (request) => ({
    status: 201,
    statusText: "Created",
    bytes: `${request.method} ${request.headers?.["x-seam"]} ${String(request.body)}`,
  }));
  fake.serve("GET", "http://127.0.0.1:2/asset", () => ({
    reached: false,
    error: "fetch failed: connect ECONNREFUSED 127.0.0.1:2",
  }));
  return {
    system: fake,
    scratch: "/scratch/space",
    echo: { program: "/bin/echo-seam", args: [] },
    waiter: { program: "/bin/wait-seam", args: [] },
    addresses: {
      found: `${origin}/asset`,
      moved: `${origin}/moved`,
      echo: `${origin}/echo`,
      missing: `${origin}/missing`,
      unreachable: "http://127.0.0.1:2/asset",
    },
    setEnv: (name, value) => fake.setEnv(name, value),
    modeOf: async (path) => fake.modeOf(path),
    ready: async (file) => {
      for (let tries = 0; tries < 100 && fake.text(file) !== "ready"; tries += 1) await sleep(1);
    },
    signal: (signal) => fake.signal(signal),
    close: async () => {},
  };
}

for (const [name, make] of [
  ["the runner", realProfile],
  ["the fake", fakeProfile],
] as const) {
  describe(`System on ${name}`, () => {
    let profile: Profile;
    let system: System;
    before(async () => {
      profile = await make();
      system = profile.system;
      await system.makeFolder(profile.scratch, 0o700);
    });
    after(async () => profile.close());

    const echo = (args: readonly string[], options: RunOptions) =>
      system.run(profile.echo.program, [...profile.echo.args, ...args], options);

    test("a program gets each argument as given, through no shell", async () => {
      const args = ["one", "two words", "$HOME", "a;b", "*", ""];
      const ran = await echo(args, { env: {} });
      assert.equal(ran.code, 0);
      assert.deepEqual(ran.stdout.split("\n").slice(0, args.length), args);
    });

    test("a program gets the environment given and no other variable", async () => {
      const ran = await echo([], { env: { SEAM_WORD: "given" } });
      assert.match(ran.stdout, /^WORD=given$/m);
      assert.match(ran.stdout, /^HOME=-$/m);
    });

    test("a program answers its exit code and its standard error", async () => {
      const ran = await echo([], { env: { SEAM_EXIT: "3" } });
      assert.equal(ran.code, 3);
      assert.equal(ran.stderr, "to stderr\n");
    });

    test("a program runs in the folder given", async () => {
      const ran = await echo([], { env: {}, cwd: profile.scratch });
      assert.match(ran.stdout, new RegExp(`^CWD=${profile.scratch}$`, "m"));
    });

    test("a streamed program still answers what it printed", async () => {
      const ran = await echo(["streamed"], { env: {}, stream: true });
      assert.equal(ran.code, 0);
      assert.match(ran.stdout, /^streamed$/m);
      assert.equal(ran.stderr, "to stderr\n");
    });

    test("a program that is not there answers 127", async () => {
      const ran = await system.run(join(profile.scratch, "no-such-program"), [], { env: {} });
      assert.equal(ran.code, 127);
      assert.match(ran.stderr, /ENOENT/);
    });

    for (const signal of ["SIGINT", "SIGTERM"] as const) {
      test(`the step's ${signal} is passed on to a running program`, async () => {
        const file = join(profile.scratch, `ready-${signal}`);
        const running = system.run(profile.waiter.program, [...profile.waiter.args, file], {
          env: {},
        });
        await profile.ready(file);
        profile.signal(signal);
        const ran = await running;
        assert.equal(ran.code, 7);
        assert.equal(ran.stdout, `got ${signal}\n`);
      });
    }

    test("a request answers its status, its headers and its bytes", async () => {
      const answered = await system.request({ method: "GET", url: profile.addresses.found });
      assert.ok(answered.reached);
      assert.equal(answered.status, 200);
      assert.equal(answered.headers["x-seam"], "found");
      assert.deepEqual(answered.bytes, served);
    });

    test("a redirect is answered as it is, and not followed", async () => {
      const answered = await system.request({ method: "GET", url: profile.addresses.moved });
      assert.ok(answered.reached);
      assert.equal(answered.status, 302);
      assert.equal(answered.headers.location, "/asset");
    });

    test("a request's method, headers and body reach the server", async () => {
      const answered = await system.request({
        method: "POST",
        url: profile.addresses.echo,
        headers: { "X-Seam": "sent" },
        body: "the body",
      });
      assert.ok(answered.reached);
      assert.equal(answered.status, 201);
      assert.equal(answered.statusText, "Created");
      assert.equal(new TextDecoder().decode(answered.bytes), "POST sent the body");
    });

    test("an address that answers 404 is answered with 404", async () => {
      const answered = await system.request({ method: "GET", url: profile.addresses.missing });
      assert.ok(answered.reached);
      assert.equal(answered.status, 404);
      assert.equal(answered.statusText, "Not Found");
    });

    test("an address no server answers is answered with the error", async () => {
      const answered = await system.request({ method: "GET", url: profile.addresses.unreachable });
      assert.equal(answered.reached, false);
      assert.match(answered.reached ? "" : answered.error, /ECONNREFUSED/);
    });

    test("a file is written with its mode, over a file of another mode", async () => {
      const path = join(profile.scratch, "credential");
      await system.writeFile(path, "before", 0o644);
      await system.writeFile(path, "ghs_ab", 0o600);
      assert.equal(await system.readText(path), "ghs_ab");
      assert.equal(await profile.modeOf(path), 0o600);
    });

    test("a file's bytes are read as written", async () => {
      const path = join(profile.scratch, "bytes");
      const bytes = new Uint8Array([0, 1, 254, 255]);
      await system.writeFile(path, bytes, 0o600);
      assert.deepEqual(await system.readBytes(path), bytes);
    });

    test("a file in a folder that is not there is refused", async () => {
      await assert.rejects(system.writeFile(join(profile.scratch, "no", "file"), "x", 0o600), {
        code: "ENOENT",
      });
    });

    test("a folder is made with its parents and its mode", async () => {
      const path = join(profile.scratch, "made", "proto");
      await system.makeFolder(path, 0o700);
      assert.equal(await profile.modeOf(path), 0o700);
    });

    test("each unique folder is new, under its parent, with mode 0700", async () => {
      const first = await system.makeUniqueFolder(profile.scratch, "run-");
      const second = await system.makeUniqueFolder(profile.scratch, "run-");
      assert.notEqual(first, second);
      for (const folder of [first, second]) {
        assert.ok(folder.startsWith(join(profile.scratch, "run-")), folder);
        assert.equal(await profile.modeOf(folder), 0o700);
      }
    });

    test("a folder's files are listed at every depth, sorted, and none where it is not there", async () => {
      const folder = join(profile.scratch, "listed");
      await system.makeFolder(join(folder, "b", "c"), 0o700);
      await system.writeFile(join(folder, "b", "c", "report.json"), "{}", 0o600);
      await system.writeFile(join(folder, "a"), "a", 0o600);
      await system.writeFile(join(folder, "b", "why"), "why", 0o600);
      assert.deepEqual(await system.listFiles(folder), ["a", "b/c/report.json", "b/why"]);
      assert.deepEqual(await system.listFiles(join(profile.scratch, "absent")), []);
    });

    test("text is appended to a file, which is made where it is not", async () => {
      const path = join(profile.scratch, "output");
      await system.appendFile(path, "checkout=/w\n");
      await system.appendFile(path, "folder=/t\n");
      assert.equal(await system.readText(path), "checkout=/w\nfolder=/t\n");
    });

    test("a folder is removed with all it holds, and again with no error", async () => {
      const folder = join(profile.scratch, "removed");
      await system.makeFolder(join(folder, "clone"), 0o700);
      await system.writeFile(join(folder, "clone", "config"), "ghs_ab", 0o600);
      await system.removeFolder(folder);
      await system.removeFolder(folder);
      assert.equal(await system.readText(join(folder, "clone", "config")), undefined);
      assert.equal(await profile.modeOf(folder), undefined);
    });

    test("a file that is not there reads as undefined", async () => {
      assert.equal(await system.readText(join(profile.scratch, "absent")), undefined);
      assert.equal(await system.readBytes(join(profile.scratch, "absent")), undefined);
    });

    test("the environment holds each variable the step was given", () => {
      profile.setEnv("SLUICE_ACTION_SEAM", "given");
      assert.equal(system.environment().SLUICE_ACTION_SEAM, "given");
    });
  });
}
