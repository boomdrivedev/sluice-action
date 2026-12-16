// The fake profile of the seam, which the unit tests use: a runner in
// memory. It keeps every file and folder in a table, answers each request
// by the route given for its method and address, and runs each program by
// the handler given for it. It records each act, so a test sees what a run
// did, in order. The seam suite, system.seam.test.ts, proves it against
// the real profile.

import { dirname } from "node:path";
import type { Answered, HttpRequest, Ran, RunOptions, System } from "./system.ts";

/** One act of a run on the runner, in the order it happened. */
export type Act =
  | {
      readonly kind: "request";
      readonly method: string;
      readonly url: string;
      readonly headers: Readonly<Record<string, string>>;
      readonly body: Uint8Array | undefined;
    }
  | {
      readonly kind: "run";
      readonly program: string;
      readonly args: readonly string[];
      readonly env: Readonly<Record<string, string>>;
      readonly cwd: string | undefined;
    }
  | { readonly kind: "signal"; readonly signal: string }
  | { readonly kind: "folder"; readonly path: string; readonly mode: number }
  | { readonly kind: "write"; readonly path: string; readonly mode: number }
  | { readonly kind: "append"; readonly path: string; readonly text: string }
  | { readonly kind: "remove"; readonly path: string };

/** A program of the fake: what it answers for its arguments and options. */
export type Program = (
  args: readonly string[],
  options: RunOptions,
  system: FakeSystem,
) => Ran | Promise<Ran>;

/** What a route of the fake answers: a status, its headers and its bytes. */
export interface Served {
  readonly status: number;
  readonly statusText?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly bytes?: string | Uint8Array;
}

/** A route of the fake: its answer, or what it answers for each request. */
export type Route = Served | ((request: HttpRequest, system: FakeSystem) => Served | Answered);

interface File {
  bytes: Uint8Array;
  mode: number;
}

export class FakeSystem implements System {
  readonly acts: Act[] = [];
  readonly printed: string[] = [];
  readonly files = new Map<string, File>();
  readonly folders = new Map<string, number>();
  readonly routes = new Map<string, Route>();
  readonly programs = new Map<string, Program>();
  private readonly env: Record<string, string>;
  private unique = 0;
  private running = 0;
  private readonly signals: string[] = [];
  private readonly waiting: ((signal: string) => void)[] = [];

  constructor(env: Readonly<Record<string, string>> = {}) {
    this.env = { ...env };
  }

  environment(): Readonly<Record<string, string>> {
    return { ...this.env };
  }

  /** Sets a variable of the runner's environment. */
  setEnv(name: string, value: string): void {
    this.env[name] = value;
  }

  /** Puts a file in place, as the runner would hold it before the step, with its folders. */
  place(path: string, data: string | Uint8Array, mode = 0o644): void {
    this.placeFolder(dirname(path));
    this.files.set(path, { bytes: bytesOf(data), mode });
  }

  /** Puts a folder in place, with its parents, as the runner would hold it before the step. */
  placeFolder(path: string, mode = 0o755): void {
    for (let parent = path; !this.folders.has(parent); parent = dirname(parent)) {
      this.folders.set(parent, parent === path ? mode : 0o755);
      if (parent === dirname(parent)) break;
    }
  }

  /** Serves an answer, or a handler's, to each request of a method at an address. */
  serve(method: string, url: string, route: Route): void {
    this.routes.set(`${method} ${url}`, route);
  }

  /** A file's text, read with no act recorded. */
  text(path: string): string | undefined {
    const file = this.files.get(path);
    return file === undefined ? undefined : new TextDecoder().decode(file.bytes);
  }

  /** A file's or a folder's mode, read with no act recorded. */
  modeOf(path: string): number | undefined {
    return this.files.get(path)?.mode ?? this.folders.get(path);
  }

  /** The acts of one kind, in order. */
  actsOf<K extends Act["kind"]>(kind: K): Extract<Act, { kind: K }>[] {
    return this.acts.filter((act): act is Extract<Act, { kind: K }> => act.kind === kind);
  }

  /** The step is given a signal: a running program gets it, as the real profile passes it on. */
  signal(signal: string): void {
    this.acts.push({ kind: "signal", signal });
    if (this.running === 0) return;
    const waiter = this.waiting.shift();
    if (waiter === undefined) this.signals.push(signal);
    else waiter(signal);
  }

  /** For a program's handler: the next signal the step passes on to it. */
  nextSignal(): Promise<string> {
    const signal = this.signals.shift();
    if (signal !== undefined) return Promise.resolve(signal);
    return new Promise((resolve) => this.waiting.push(resolve));
  }

  async readText(path: string): Promise<string | undefined> {
    return this.text(path);
  }

  async readBytes(path: string): Promise<Uint8Array | undefined> {
    const file = this.files.get(path);
    return file === undefined ? undefined : new Uint8Array(file.bytes);
  }

  async listFiles(folder: string): Promise<string[]> {
    const prefix = `${folder}/`;
    return [...this.files.keys()]
      .filter((path) => path.startsWith(prefix))
      .map((path) => path.slice(prefix.length))
      .sort();
  }

  async request(request: HttpRequest): Promise<Answered> {
    // A server reads each header's name in lowercase, as the real profile's does.
    const headers: Record<string, string> = {};
    for (const [name, value] of Object.entries(request.headers ?? {})) {
      headers[name.toLowerCase()] = value;
    }
    const body = request.body === undefined ? undefined : bytesOf(request.body);
    this.acts.push({ kind: "request", method: request.method, url: request.url, headers, body });
    const route = this.routes.get(`${request.method} ${request.url}`);
    if (route === undefined) {
      return {
        reached: true,
        status: 404,
        statusText: "Not Found",
        headers: {},
        bytes: new Uint8Array(),
      };
    }
    const served = typeof route === "function" ? route({ ...request, headers }, this) : route;
    if ("reached" in served) return served;
    const answerHeaders: Record<string, string> = {};
    for (const [name, value] of Object.entries(served.headers ?? {})) {
      answerHeaders[name.toLowerCase()] = value;
    }
    return {
      reached: true,
      status: served.status,
      statusText: served.statusText ?? "",
      headers: answerHeaders,
      bytes: bytesOf(served.bytes ?? ""),
    };
  }

  async run(program: string, args: readonly string[], options: RunOptions): Promise<Ran> {
    this.acts.push({
      kind: "run",
      program,
      args: [...args],
      env: { ...options.env },
      cwd: options.cwd,
    });
    const handler = this.programs.get(program);
    if (handler === undefined) {
      return { code: 127, stdout: "", stderr: `spawn ${program} ENOENT\n` };
    }
    this.running += 1;
    let ran: Ran;
    try {
      ran = await handler([...args], options, this);
    } finally {
      this.running -= 1;
      this.signals.length = 0;
    }
    if (options.stream) {
      for (const each of [ran.stdout, ran.stderr]) {
        if (each !== "") this.printed.push(...each.replace(/\n$/, "").split("\n"));
      }
    }
    return ran;
  }

  async makeFolder(path: string, mode: number): Promise<void> {
    this.acts.push({ kind: "folder", path, mode });
    for (let parent = dirname(path); !this.folders.has(parent); parent = dirname(parent)) {
      if (parent === dirname(parent)) break;
      this.folders.set(parent, 0o755);
    }
    this.folders.set(path, mode);
  }

  async makeUniqueFolder(parent: string, prefix: string): Promise<string> {
    this.within(parent);
    this.unique += 1;
    const path = `${parent}/${prefix}${this.unique}`;
    this.acts.push({ kind: "folder", path, mode: 0o700 });
    this.folders.set(path, 0o700);
    return path;
  }

  async writeFile(path: string, data: string | Uint8Array, mode: number): Promise<void> {
    this.within(dirname(path));
    this.acts.push({ kind: "write", path, mode });
    this.files.set(path, { bytes: bytesOf(data), mode });
  }

  async appendFile(path: string, text: string): Promise<void> {
    this.within(dirname(path));
    this.acts.push({ kind: "append", path, text });
    const before = this.files.get(path);
    const added = bytesOf(text);
    if (before === undefined) {
      this.files.set(path, { bytes: added, mode: 0o644 });
      return;
    }
    const bytes = new Uint8Array(before.bytes.length + added.length);
    bytes.set(before.bytes);
    bytes.set(added, before.bytes.length);
    before.bytes = bytes;
  }

  async removeFolder(path: string): Promise<void> {
    this.acts.push({ kind: "remove", path });
    const within = (each: string) => each === path || each.startsWith(`${path}/`);
    for (const each of [...this.files.keys()]) if (within(each)) this.files.delete(each);
    for (const each of [...this.folders.keys()]) if (within(each)) this.folders.delete(each);
  }

  print(line: string): void {
    this.printed.push(line);
  }

  /** Refuses as the runner does where a folder is not there. */
  private within(folder: string): void {
    if (!this.folders.has(folder)) {
      throw Object.assign(new Error(`ENOENT: no such file or directory, '${folder}'`), {
        code: "ENOENT",
      });
    }
  }
}

function bytesOf(data: string | Uint8Array): Uint8Array {
  return typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
}
