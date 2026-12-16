// The keyless signature of a run's statement with the workflow's own
// identity, as actions/attest signs, written on node:crypto with no
// sigstore library (run-signing). The statement is the in-toto statement
// of the subjects, the predicate type and the predicate that `sluice job
// sign` wrote; it is signed in a DSSE envelope with an ECDSA P-256 key made
// in memory for that one statement, whose certificate the instance's
// certificate authority issues for the job's identity token. The instance
// is the one GitHub uses for the repository: Sigstore's public-good one,
// whose transparency log witnesses the envelope, for a public repository,
// and GitHub's own, whose timestamp authority witnesses it, for any other
// (the-leading-host-records-a-pools-signed-result). The bundle is v0.3,
// with the leaf certificate alone, as sluice's hosts verify it.

import { createHash, generateKeyPairSync, sign as signBytes } from "node:crypto";
import type { KeyObject } from "node:crypto";
import { accept, type Checked, refuse } from "./checked.ts";
import { type IdentityRequest, isObject, type Visibility } from "./event.ts";
import { type Answered, answerOf, type System, succeeded } from "./system.ts";
import { masks } from "./workflow.ts";

/** The payload type a statement is signed under. */
export const inToto = "application/vnd.in-toto+json";
export const statementType = "https://in-toto.io/Statement/v1";
export const bundleType = "application/vnd.dev.sigstore.bundle.v0.3+json";

/** One subject of the statement: a key's name and its SHA-256. */
export interface Subject {
  readonly name: string;
  readonly digest: { readonly sha256: string };
}

export interface Statement {
  readonly _type: string;
  readonly subject: readonly Subject[];
  readonly predicateType: string;
  readonly predicate: Record<string, unknown>;
}

/** Reads `sluice job sign`'s subjects, one `<sha-256>  <name>` to a line, as sha256sum writes them. */
export function readSubjects(text: string): Checked<Subject[]> {
  const subjects: Subject[] = [];
  for (const line of text.split("\n")) {
    if (line.trim() === "") continue;
    const match = /^([0-9a-f]{64}) [ *](.+)$/.exec(line);
    if (match === null) {
      return refuse(
        `sluice job sign's subjects hold a line that is not <sha-256>  <name>: ${JSON.stringify(line)}`,
      );
    }
    subjects.push({ name: match[2] ?? "", digest: { sha256: match[1] ?? "" } });
  }
  return accept(subjects);
}

/** The statement of the subjects, the predicate type and the predicate, as `sluice job sign` wrote them. */
export function statementOf(
  subjects: readonly Subject[],
  predicateType: string,
  predicate: string,
): Checked<Statement> {
  if (subjects.length === 0) return refuse("sluice job sign wrote no subject to sign");
  const type = predicateType.trim();
  if (type === "") return refuse("sluice job sign wrote no predicate type");
  let parsed: unknown;
  try {
    parsed = JSON.parse(predicate);
  } catch (error) {
    return refuse(`sluice job sign's predicate.json is not JSON: ${(error as Error).message}`);
  }
  if (!isObject(parsed)) return refuse("sluice job sign's predicate.json is not a JSON object");
  return accept({
    _type: statementType,
    subject: subjects,
    predicateType: type,
    predicate: parsed,
  });
}

/** The statement's bytes, the envelope's payload. */
export function payloadOf(statement: Statement): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(statement));
}

/** DSSE's pre-authentication encoding of a payload under its type: what the envelope's signature signs. */
export function pae(payloadType: string, payload: Uint8Array): Uint8Array {
  const type = Buffer.from(payloadType, "utf8");
  const head = Buffer.from(`DSSEv1 ${type.length} ${payloadType} ${payload.length} `, "utf8");
  return new Uint8Array(Buffer.concat([head, payload]));
}

/** Signs bytes with the key, ECDSA over SHA-256 in DER, as Sigstore reads a signature. */
export function signWith(key: KeyObject, bytes: Uint8Array): Uint8Array {
  return new Uint8Array(signBytes("sha256", bytes, key));
}

export interface Envelope {
  readonly payload: string;
  readonly payloadType: string;
  readonly signatures: readonly { readonly sig: string; readonly keyid: string }[];
}

/** The DSSE envelope of a payload and the signature of its encoding. */
export function envelopeOf(payload: Uint8Array, signature: Uint8Array): Envelope {
  return {
    payload: Buffer.from(payload).toString("base64"),
    payloadType: inToto,
    signatures: [{ sig: Buffer.from(signature).toString("base64"), keyid: "" }],
  };
}

/** Where a repository of each visibility is signed and witnessed. */
export type Instance =
  | { readonly name: string; readonly fulcio: string; readonly rekor: string }
  | { readonly name: string; readonly fulcio: string; readonly timestamps: string };

export function instanceFor(visibility: Visibility): Instance {
  return visibility === "public"
    ? {
        name: "Sigstore's public-good instance",
        fulcio: "https://fulcio.sigstore.dev",
        rekor: "https://rekor.sigstore.dev",
      }
    : {
        name: "GitHub's Sigstore instance",
        fulcio: "https://fulcio.githubapp.com",
        timestamps: "https://timestamp.githubapp.com",
      };
}

/** The identity token's `sub` claim, which the proof of possession signs; undefined where it names none. */
export function subjectOfToken(jwt: string): string | undefined {
  try {
    const claims: unknown = JSON.parse(
      Buffer.from(jwt.split(".")[1] ?? "", "base64url").toString("utf8"),
    );
    return isObject(claims) && typeof claims.sub === "string" && claims.sub !== ""
      ? claims.sub
      : undefined;
  } catch {
    return undefined;
  }
}

/** The certificate authority's request: the identity token, the public key's PEM, and the signature of the token's sub. */
export function certificateRequest(
  token: string,
  publicKey: string,
  proof: Uint8Array,
): Record<string, unknown> {
  return {
    credentials: { oidcIdentityToken: token },
    publicKeyRequest: {
      publicKey: { algorithm: "ECDSA", content: publicKey },
      proofOfPossession: Buffer.from(proof).toString("base64"),
    },
  };
}

/** The certificate authority's answer: its chain of PEM certificates, the leaf first. */
export function readCertificateChain(answer: unknown): Checked<string[]> {
  const signed = isObject(answer)
    ? (answer.signedCertificateEmbeddedSct ?? answer.signedCertificateDetachedSct)
    : undefined;
  const chain = isObject(signed) && isObject(signed.chain) ? signed.chain.certificates : undefined;
  if (
    !Array.isArray(chain) ||
    chain.length === 0 ||
    !chain.every((each) => typeof each === "string" && each.includes("BEGIN CERTIFICATE"))
  ) {
    return refuse("its answer holds no chain of certificates");
  }
  return accept(chain as string[]);
}

/** A PEM certificate's DER bytes. */
export function derOf(pem: string): Uint8Array {
  const body = pem
    .replace(/-----BEGIN CERTIFICATE-----/, "")
    .replace(/-----END CERTIFICATE-----[\s\S]*$/, "")
    .replace(/\s+/g, "");
  return new Uint8Array(Buffer.from(body, "base64"));
}

/** The transparency log's request: a dsse entry 0.0.1 of the envelope, verified by the leaf certificate. */
export function logEntryRequest(envelope: Envelope, certificate: string): Record<string, unknown> {
  return {
    apiVersion: "0.0.1",
    kind: "dsse",
    spec: {
      proposedContent: {
        envelope: JSON.stringify(envelope),
        verifiers: [Buffer.from(certificate, "utf8").toString("base64")],
      },
    },
  };
}

/** A transparency log entry as a bundle holds it. */
export interface LogEntry {
  readonly logIndex: string;
  readonly logId: { readonly keyId: string };
  readonly kindVersion: { readonly kind: string; readonly version: string };
  readonly integratedTime: string;
  readonly inclusionPromise: { readonly signedEntryTimestamp: string };
  readonly inclusionProof: {
    readonly logIndex: string;
    readonly rootHash: string;
    readonly treeSize: string;
    readonly hashes: readonly string[];
    readonly checkpoint: { readonly envelope: string };
  };
  readonly canonicalizedBody: string;
}

const hex = (value: string) => Buffer.from(value, "hex").toString("base64");
const isHex = (value: unknown): value is string =>
  typeof value === "string" && /^([0-9a-f]{2})+$/.test(value);
const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

/** Reads the log's answer, one entry by its UUID, into the bundle's entry with its promise and its proof. */
export function readLogEntry(answer: unknown): Checked<LogEntry> {
  const entries = isObject(answer) ? Object.values(answer) : [];
  const entry = entries[0];
  if (entries.length !== 1 || !isObject(entry)) return refuse("its answer holds no one entry");
  const proof = isObject(entry.verification) ? entry.verification.inclusionProof : undefined;
  const promise = isObject(entry.verification)
    ? entry.verification.signedEntryTimestamp
    : undefined;
  if (typeof entry.body !== "string" || !isHex(entry.logID) || !isCount(entry.logIndex)) {
    return refuse("its entry holds no body, log id or index");
  }
  if (!isCount(entry.integratedTime)) return refuse("its entry holds no integrated time");
  if (typeof promise !== "string" || promise === "") {
    return refuse("its entry holds no signed entry timestamp");
  }
  if (
    !isObject(proof) ||
    !isCount(proof.logIndex) ||
    !isCount(proof.treeSize) ||
    !isHex(proof.rootHash) ||
    typeof proof.checkpoint !== "string" ||
    !Array.isArray(proof.hashes) ||
    !proof.hashes.every(isHex)
  ) {
    return refuse("its entry holds no inclusion proof");
  }
  let body: unknown;
  try {
    body = JSON.parse(Buffer.from(entry.body, "base64").toString("utf8"));
  } catch {
    body = undefined;
  }
  if (!isObject(body) || typeof body.kind !== "string" || typeof body.apiVersion !== "string") {
    return refuse("its entry's body names no kind and version");
  }
  return accept({
    logIndex: String(entry.logIndex),
    logId: { keyId: hex(entry.logID) },
    kindVersion: { kind: body.kind, version: body.apiVersion },
    integratedTime: String(entry.integratedTime),
    inclusionPromise: { signedEntryTimestamp: promise },
    inclusionProof: {
      logIndex: String(proof.logIndex),
      rootHash: hex(proof.rootHash),
      treeSize: String(proof.treeSize),
      hashes: (proof.hashes as string[]).map(hex),
      checkpoint: { envelope: proof.checkpoint },
    },
    canonicalizedBody: entry.body,
  });
}

/** The timestamp authority's request: the SHA-256 of the envelope's signature. */
export function timestampRequest(signature: Uint8Array): Record<string, unknown> {
  return {
    artifactHash: createHash("sha256").update(signature).digest("base64"),
    hashAlgorithm: "sha256",
  };
}

/** What witnesses the envelope: the log's entry, or the timestamp authority's DER reply. */
export type Witness =
  | { readonly kind: "log"; readonly entry: LogEntry }
  | { readonly kind: "timestamp"; readonly reply: Uint8Array };

/** The Sigstore bundle v0.3 of the envelope, the leaf certificate and its witness. */
export function bundleOf(
  certificate: Uint8Array,
  envelope: Envelope,
  witness: Witness,
): Record<string, unknown> {
  return {
    mediaType: bundleType,
    verificationMaterial: {
      certificate: { rawBytes: Buffer.from(certificate).toString("base64") },
      tlogEntries: witness.kind === "log" ? [witness.entry] : [],
      timestampVerificationData: {
        rfc3161Timestamps:
          witness.kind === "timestamp"
            ? [{ signedTimestamp: Buffer.from(witness.reply).toString("base64") }]
            : [],
      },
    },
    dsseEnvelope: envelope,
  };
}

/** What an answer of a service said, for a refusal: its status and the start of its body. */
function saidBy(answered: Answered): string {
  if (!answered.reached) return answered.error;
  const body = new TextDecoder().decode(answered.bytes.subarray(0, 300)).trim();
  return body === "" ? answerOf(answered) : `${answerOf(answered)}: ${body}`;
}

function jsonAnswer(answered: Answered): unknown {
  if (!answered.reached) return undefined;
  try {
    return JSON.parse(new TextDecoder().decode(answered.bytes));
  } catch {
    return undefined;
  }
}

/** Asks the runner for the job's identity token for Sigstore, and masks it. */
export async function identityToken(
  system: System,
  request: IdentityRequest,
): Promise<Checked<string>> {
  const service = "the runner's identity token service";
  const asked = await system.request({
    method: "GET",
    url: `${request.url}&audience=sigstore`,
    headers: { Authorization: `Bearer ${request.token}`, Accept: "application/json" },
  });
  const answer = jsonAnswer(asked);
  const token = isObject(answer) ? answer.value : undefined;
  if (!succeeded(asked) || typeof token !== "string" || token === "") {
    return refuse(`${service} refused the identity token: it answered ${saidBy(asked)}`);
  }
  for (const line of masks(token)) system.print(line);
  return accept(token);
}

/**
 * Signs a statement keylessly with the job's identity: an identity token,
 * a key made in memory for this one statement, its certificate, the
 * envelope, then the log's entry or the timestamp. Each refusal names the
 * service and its answer, and no key outlives the call.
 */
export async function signStatement(
  system: System,
  request: IdentityRequest,
  instance: Instance,
  statement: Statement,
): Promise<Checked<Record<string, unknown>>> {
  const token = await identityToken(system, request);
  if (!token.ok) return token;
  const sub = subjectOfToken(token.value);
  if (sub === undefined)
    return refuse("the job's identity token names no sub to prove possession over");

  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const pem = publicKey.export({ type: "spki", format: "pem" }).toString();
  const proof = signWith(privateKey, new TextEncoder().encode(sub));
  const authority = `the certificate authority of ${instance.name}, ${instance.fulcio}`;
  const issued = await system.request({
    method: "POST",
    url: `${instance.fulcio}/api/v2/signingCert`,
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(certificateRequest(token.value, pem, proof)),
  });
  if (!succeeded(issued)) return refuse(`${authority} answered ${saidBy(issued)}`);
  const chain = readCertificateChain(jsonAnswer(issued));
  if (!chain.ok) return refuse(`${authority}: ${chain.words}`);
  const leaf = chain.value[0] ?? "";

  const payload = payloadOf(statement);
  const signature = signWith(privateKey, pae(inToto, payload));
  const envelope = envelopeOf(payload, signature);

  if ("rekor" in instance) {
    const log = `the transparency log of ${instance.name}, ${instance.rekor}`;
    const entered = await system.request({
      method: "POST",
      url: `${instance.rekor}/api/v1/log/entries`,
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(logEntryRequest(envelope, leaf)),
    });
    if (!succeeded(entered)) return refuse(`${log} answered ${saidBy(entered)}`);
    const entry = readLogEntry(jsonAnswer(entered));
    if (!entry.ok) return refuse(`${log}: ${entry.words}`);
    return accept(bundleOf(derOf(leaf), envelope, { kind: "log", entry: entry.value }));
  }
  const authorityOfTime = `the timestamp authority of ${instance.name}, ${instance.timestamps}`;
  const stamped = await system.request({
    method: "POST",
    url: `${instance.timestamps}/api/v1/timestamp`,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(timestampRequest(signature)),
  });
  if (!succeeded(stamped) || !stamped.reached || stamped.bytes.length === 0) {
    return refuse(`${authorityOfTime} answered ${saidBy(stamped)}`);
  }
  return accept(bundleOf(derOf(leaf), envelope, { kind: "timestamp", reply: stamped.bytes }));
}
