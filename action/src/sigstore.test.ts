import assert from "node:assert/strict";
import { generateKeyPairSync, verify, X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  bundleOf,
  certificateRequest,
  derOf,
  envelopeOf,
  inToto,
  instanceFor,
  logEntryRequest,
  pae,
  payloadOf,
  readCertificateChain,
  readLogEntry,
  readSubjects,
  type Statement,
  signWith,
  statementOf,
  subjectOfToken,
  timestampRequest,
} from "./sigstore.ts";

// The fixed answers: a chain made once by openssl, a log entry, a
// timestamp authority's reply, and what `sluice job sign` writes.
const cases = join(import.meta.dirname, "cases", "sigstore");
const read = (name: string) => readFileSync(join(cases, name), "utf8");
const json = (name: string): unknown => JSON.parse(read(name));
const fulcio = json("fulcio-answer.json");
const chain = readCertificateChain(fulcio);
assert.ok(chain.ok);
const [leaf] = chain.value;
const signature = new TextEncoder().encode("a fixed signature");

function statement(): Statement {
  const subjects = readSubjects(read("subjects"));
  assert.ok(subjects.ok);
  const made = statementOf(subjects.value, read("predicate-type"), read("predicate.json"));
  assert.ok(made.ok);
  return made.value;
}

test("the statement holds sluice job sign's subjects, predicate type and predicate", (t) => {
  t.assert.snapshot(statement());
});

test("a subject line of another form, and a sign with no subject, are refused", () => {
  assert.equal(readSubjects("abc  cli:build\n").ok, false);
  assert.deepEqual(readSubjects("\n"), { ok: true, value: [] });
  assert.deepEqual(statementOf([], read("predicate-type"), "{}"), {
    ok: false,
    words: "sluice job sign wrote no subject to sign",
  });
  const subjects = readSubjects(read("subjects"));
  assert.ok(subjects.ok);
  assert.equal(statementOf(subjects.value, "x", "[]").ok, false);
});

test("DSSE's encoding is its version, the type and the payload, each with its length", () => {
  assert.equal(
    new TextDecoder().decode(
      pae("http://example.com/HelloWorld", new TextEncoder().encode("hello world")),
    ),
    "DSSEv1 29 http://example.com/HelloWorld 11 hello world",
  );
});

test("the envelope's signature is checked with the public key, over the encoding of its payload", () => {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const payload = payloadOf(statement());
  const envelope = envelopeOf(payload, signWith(privateKey, pae(inToto, payload)));
  const signed = Buffer.from(envelope.signatures[0]?.sig ?? "", "base64");
  const carried = Buffer.from(envelope.payload, "base64");
  assert.deepEqual(JSON.parse(carried.toString("utf8")), statement());
  assert.ok(verify("sha256", pae(envelope.payloadType, carried), publicKey, signed));
  assert.ok(!verify("sha256", pae(envelope.payloadType, Buffer.from("other")), publicKey, signed));
});

test("a public repository signs through the public-good instance, and any other through GitHub's", () => {
  assert.deepEqual(instanceFor("public"), {
    name: "Sigstore's public-good instance",
    fulcio: "https://fulcio.sigstore.dev",
    rekor: "https://rekor.sigstore.dev",
  });
  for (const visibility of ["private", "internal"] as const) {
    assert.deepEqual(instanceFor(visibility), {
      name: "GitHub's Sigstore instance",
      fulcio: "https://fulcio.githubapp.com",
      timestamps: "https://timestamp.githubapp.com",
    });
  }
});

test("the certificate request proves possession over the token's sub", (t) => {
  const token = (json("identity-answer.json") as { value: string }).value;
  assert.equal(subjectOfToken(token), "repo:acme/web:ref:refs/heads/main");
  assert.equal(subjectOfToken("no.token"), undefined);
  t.assert.snapshot(
    certificateRequest(token, read("leaf.pub.pem"), new TextEncoder().encode("a proof")),
  );
});

test("the certificate authority's chain is read, embedded or detached, the leaf first", () => {
  const detached = readCertificateChain(json("fulcio-answer-detached.json"));
  assert.deepEqual(detached, chain);
  assert.equal(chain.value.length, 2);
  assert.deepEqual(readCertificateChain({ signedCertificateEmbeddedSct: {} }), {
    ok: false,
    words: "its answer holds no chain of certificates",
  });
  assert.deepEqual(Buffer.from(derOf(leaf ?? "")), new X509Certificate(leaf ?? "").raw);
});

test("the log entry request is a dsse entry of the envelope, verified by the leaf", (t) => {
  const envelope = envelopeOf(payloadOf(statement()), signature);
  t.assert.snapshot(logEntryRequest(envelope, leaf ?? ""));
});

test("the log's answer becomes the bundle's entry, with its promise and its proof", (t) => {
  const entry = readLogEntry(json("rekor-answer.json"));
  assert.ok(entry.ok);
  t.assert.snapshot(entry.value);
});

test("a log answer with no inclusion proof, or no one entry, is refused", () => {
  const answer = json("rekor-answer.json") as Record<string, Record<string, unknown>>;
  const [uuid, entry] = Object.entries(answer)[0] ?? [];
  const verification = entry?.verification as Record<string, unknown>;
  assert.deepEqual(
    readLogEntry({
      [uuid ?? ""]: { ...entry, verification: { ...verification, inclusionProof: undefined } },
    }),
    { ok: false, words: "its entry holds no inclusion proof" },
  );
  assert.deepEqual(readLogEntry({}), { ok: false, words: "its answer holds no one entry" });
});

test("the timestamp request is the SHA-256 of the envelope's signature", (t) => {
  t.assert.snapshot(timestampRequest(signature));
});

test("a public repository's bundle holds the leaf, the log's entry, and the envelope", (t) => {
  const entry = readLogEntry(json("rekor-answer.json"));
  assert.ok(entry.ok);
  const envelope = envelopeOf(payloadOf(statement()), signature);
  t.assert.snapshot(bundleOf(derOf(leaf ?? ""), envelope, { kind: "log", entry: entry.value }));
});

test("a private repository's bundle holds the leaf, the timestamp, no log entry, and the envelope", (t) => {
  const reply = new Uint8Array(Buffer.from(read("timestamp-answer.base64").trim(), "base64"));
  const envelope = envelopeOf(payloadOf(statement()), signature);
  const bundle = bundleOf(derOf(leaf ?? ""), envelope, { kind: "timestamp", reply });
  t.assert.snapshot(bundle);
  assert.deepEqual((bundle.verificationMaterial as { tlogEntries: unknown[] }).tlogEntries, []);
});
