// A download through the seam, which follows a redirect as a release's or
// an artifact's address answers one: up to five, each to an http or https
// address, and with no Authorization sent to a host other than the one
// the request named.

import { accept, type Checked, refuse } from "./checked.ts";
import { answerOf, type System, succeeded } from "./system.ts";

const redirects = new Set([301, 302, 303, 307, 308]);
const most = 5;

/** The bytes at an address, or the words that name the address and the answer it got. */
export async function download(
  system: System,
  url: string,
  headers: Readonly<Record<string, string>> = {},
): Promise<Checked<Uint8Array>> {
  let address = url;
  let sent: Record<string, string> = { ...headers };
  for (let hop = 0; hop <= most; hop += 1) {
    const answered = await system.request({ method: "GET", url: address, headers: sent });
    if (answered.reached && redirects.has(answered.status)) {
      const location = answered.headers.location ?? "";
      let next: URL;
      try {
        next = new URL(location, address);
      } catch {
        return refuse(
          `the download of ${url} was redirected to no address: ${JSON.stringify(location)}`,
        );
      }
      if (next.protocol !== "https:" && next.protocol !== "http:") {
        return refuse(`the download of ${url} was redirected to ${next.protocol} ${next.host}`);
      }
      if (next.host !== new URL(address).host) {
        sent = Object.fromEntries(
          Object.entries(sent).filter(([name]) => name.toLowerCase() !== "authorization"),
        );
      }
      address = next.href;
      continue;
    }
    if (!succeeded(answered)) return refuse(`the download of ${url} failed: ${answerOf(answered)}`);
    return accept(answered.reached ? answered.bytes : new Uint8Array());
  }
  return refuse(`the download of ${url} was redirected more than ${most} times`);
}
