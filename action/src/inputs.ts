// The actions' own inputs, which the runner hands a step as INPUT_<NAME>
// variables with their defaults filled in. The checks action takes system
// on a pull request alone, since a dispatch's claim names its system, and
// both take token. A refusal names the input, and never the token's value.

import { accept, type Checked, refuse } from "./checked.ts";
import { type ChecksEvent, eventWord } from "./event.ts";

/** The variable that names an input, as the runner sets it. */
export function inputVariable(name: string): string {
  return `INPUT_${name.replace(/ /g, "_").toUpperCase()}`;
}

/** An input's value as the runner gives it, trimmed; empty where it is not given. */
export function input(env: Readonly<Record<string, string>>, name: string): string {
  return (env[inputVariable(name)] ?? "").trim();
}

/** The input token, refused where it is empty. */
export function readToken(env: Readonly<Record<string, string>>): Checked<string> {
  const token = input(env, "token");
  if (token === "") {
    return refuse(
      "the input token is empty, and authorizes the action's clone and sluice's fetches",
    );
  }
  return accept(token);
}

export interface ChecksInputs {
  readonly token: string;
  /** On a pull request, the system its head runs as. */
  readonly system: string | undefined;
}

/** Reads the checks action's inputs for the event it runs. */
export function readChecksInputs(
  env: Readonly<Record<string, string>>,
  event: ChecksEvent,
): Checked<ChecksInputs> {
  const system = eventWord(input(env, "system"), "the input system");
  if (!system.ok) return system;
  if (event.kind === "dispatch" && system.value !== undefined) {
    return refuse(
      `the input system names ${system.value} on a dispatch, whose claim names its system: give the input system on a pull request alone`,
    );
  }
  if (event.kind === "pull_request" && system.value === undefined) {
    return refuse(
      "the pull request's run names no system: the input system is empty, and names the system the head runs as, such as linux-x64",
    );
  }
  const token = readToken(env);
  if (!token.ok) return token;
  return accept({ token: token.value, system: system.value });
}
