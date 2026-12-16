// The one seam of the actions: every effect they have on the runner. Each
// module that decides takes values and returns values; checks-run.ts,
// checks-post.ts and sign-run.ts reach the runner only through a System.
// node-system.ts is the real profile, and system.fake.ts the fake that the
// unit tests use. One suite, system.seam.test.ts, holds both to the same
// answers (a-fake-is-proved-by-its-seams-suite-alone).

/** What a program answered: its exit code and what it printed. */
export interface Ran {
  /** The exit code, or 128 plus the signal's number where a signal ended it. */
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

/** How a program runs: its whole environment, and its working folder. */
export interface RunOptions {
  /** The program's whole environment: it inherits no other variable. */
  readonly env: Readonly<Record<string, string>>;
  readonly cwd?: string;
  /** Prints what the program prints to the run's log as it prints it, besides answering it. */
  readonly stream?: boolean;
}

/** One HTTP request, sent as it is: no redirect is followed. */
export interface HttpRequest {
  readonly method: string;
  readonly url: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string | Uint8Array;
}

/** An HTTP answer, whatever its status, or the error that kept one from coming. */
export type Answered =
  | {
      readonly reached: true;
      readonly status: number;
      /** The status's words, such as Not Found; empty where the server gave none. */
      readonly statusText: string;
      /** Each header by its name in lowercase. */
      readonly headers: Readonly<Record<string, string>>;
      readonly bytes: Uint8Array;
    }
  | {
      readonly reached: false;
      /** The error's words. */
      readonly error: string;
    };

/** An answer's status and its words, or the error's words, for a refusal. */
export function answerOf(answered: Answered): string {
  if (!answered.reached) return answered.error;
  return answered.statusText === ""
    ? `${answered.status}`
    : `${answered.status} ${answered.statusText}`;
}

/** Whether an answer came with a status of 2xx. */
export function succeeded(answered: Answered): boolean {
  return answered.reached && answered.status >= 200 && answered.status < 300;
}

export interface System {
  /** The runner's environment, as the step was given it. */
  environment(): Readonly<Record<string, string>>;

  /** A file's text, or undefined where no file is at the path. */
  readText(path: string): Promise<string | undefined>;

  /** A file's bytes, or undefined where no file is at the path. */
  readBytes(path: string): Promise<Uint8Array | undefined>;

  /** Each file under a folder, at any depth, by its path under it, sorted; none where the folder is not there. */
  listFiles(folder: string): Promise<string[]>;

  /** Sends one HTTP request, and answers what came back, following no redirect. */
  request(request: HttpRequest): Promise<Answered>;

  /**
   * Runs a program with an argument list, never through a shell. While it
   * runs, the step's SIGINT and SIGTERM are passed on to it.
   */
  run(program: string, args: readonly string[], options: RunOptions): Promise<Ran>;

  /** Makes a folder and its parents, the folder itself with the mode. */
  makeFolder(path: string, mode: number): Promise<void>;

  /** Makes a new folder of its own under the parent, with mode 0700, and answers its path. */
  makeUniqueFolder(parent: string, prefix: string): Promise<string>;

  /** Writes a file, which then has the mode whatever the umask. */
  writeFile(path: string, data: string | Uint8Array, mode: number): Promise<void>;

  /** Appends text to a file, making it where it is not: the runner's files among them. */
  appendFile(path: string, text: string): Promise<void>;

  /** Removes a folder and all it holds. A folder that is not there is no error. */
  removeFolder(path: string): Promise<void>;

  /** Prints one line to the run's log. */
  print(line: string): void;
}
