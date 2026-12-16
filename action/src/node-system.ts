// The real profile of the seam: Node's own modules on the runner.

import { spawn } from "node:child_process";
import type { Dirent } from "node:fs";
import {
  appendFile,
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { constants } from "node:os";
import { join, relative } from "node:path";
import type { Answered, HttpRequest, Ran, RunOptions, System } from "./system.ts";

/** The step's signals that a running program is given too. */
const passedOn = ["SIGINT", "SIGTERM"] as const;

export class NodeSystem implements System {
  environment(): Readonly<Record<string, string>> {
    const environment: Record<string, string> = {};
    for (const [name, value] of Object.entries(process.env)) {
      if (value !== undefined) environment[name] = value;
    }
    return environment;
  }

  async readText(path: string): Promise<string | undefined> {
    const bytes = await this.readBytes(path);
    return bytes === undefined ? undefined : new TextDecoder().decode(bytes);
  }

  async readBytes(path: string): Promise<Uint8Array | undefined> {
    try {
      return new Uint8Array(await readFile(path));
    } catch (error) {
      if (isCode(error, "ENOENT")) return undefined;
      throw error;
    }
  }

  async listFiles(folder: string): Promise<string[]> {
    let entries: Dirent[];
    try {
      entries = await readdir(folder, { encoding: "utf8", recursive: true, withFileTypes: true });
    } catch (error) {
      if (isCode(error, "ENOENT")) return [];
      throw error;
    }
    return entries
      .filter((entry) => entry.isFile())
      .map((entry) => relative(folder, join(entry.parentPath, entry.name)))
      .sort();
  }

  async request(request: HttpRequest): Promise<Answered> {
    let response: Response;
    try {
      response = await fetch(request.url, {
        method: request.method,
        headers: { ...request.headers },
        ...(request.body === undefined ? {} : { body: request.body }),
        redirect: "manual",
      });
    } catch (error) {
      return { reached: false, error: wordsOf(error) };
    }
    const headers: Record<string, string> = {};
    response.headers.forEach((value, name) => {
      headers[name.toLowerCase()] = value;
    });
    try {
      return {
        reached: true,
        status: response.status,
        statusText: response.statusText,
        headers,
        bytes: new Uint8Array(await response.arrayBuffer()),
      };
    } catch (error) {
      return { reached: false, error: wordsOf(error) };
    }
  }

  run(program: string, args: readonly string[], options: RunOptions): Promise<Ran> {
    return new Promise((resolve) => {
      const child = spawn(program, [...args], {
        env: { ...options.env },
        ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
        shell: false,
        stdio: ["ignore", "pipe", "pipe"],
      });
      const forward = (signal: NodeJS.Signals) => {
        child.kill(signal);
      };
      for (const signal of passedOn) process.on(signal, forward);
      const stdout: Buffer[] = [];
      const stderr: Buffer[] = [];
      const text = (chunks: Buffer[]) => Buffer.concat(chunks).toString("utf8");
      let settled = false;
      const settle = (ran: Ran) => {
        if (settled) return;
        settled = true;
        for (const signal of passedOn) process.off(signal, forward);
        resolve(ran);
      };
      child.stdout.on("data", (chunk: Buffer) => {
        stdout.push(chunk);
        if (options.stream) process.stdout.write(chunk);
      });
      child.stderr.on("data", (chunk: Buffer) => {
        stderr.push(chunk);
        if (options.stream) process.stderr.write(chunk);
      });
      // A program that never started answers as a shell does, 127.
      child.on("error", (error) => {
        if (child.pid === undefined)
          settle({ code: 127, stdout: "", stderr: `${wordsOf(error)}\n` });
      });
      child.on("close", (code, signal) => {
        const signalled = signal === null ? 1 : 128 + (constants.signals[signal] ?? 0);
        settle({ code: code ?? signalled, stdout: text(stdout), stderr: text(stderr) });
      });
    });
  }

  async makeFolder(path: string, mode: number): Promise<void> {
    await mkdir(path, { recursive: true, mode });
    await chmod(path, mode);
  }

  async makeUniqueFolder(parent: string, prefix: string): Promise<string> {
    const folder = await mkdtemp(join(parent, prefix));
    await chmod(folder, 0o700);
    return folder;
  }

  async writeFile(path: string, data: string | Uint8Array, mode: number): Promise<void> {
    await writeFile(path, data, { mode });
    await chmod(path, mode);
  }

  async appendFile(path: string, text: string): Promise<void> {
    await appendFile(path, text, "utf8");
  }

  async removeFolder(path: string): Promise<void> {
    await rm(path, { recursive: true, force: true });
  }

  print(line: string): void {
    process.stdout.write(`${line}\n`);
  }
}

function isCode(error: unknown, code: string): boolean {
  return error instanceof Error && (error as NodeJS.ErrnoException).code === code;
}

function wordsOf(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const cause = error.cause instanceof Error ? `: ${error.cause.message}` : "";
  return `${error.message}${cause}`;
}
