import assert from "node:assert/strict";
import { createHash, createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  derOf,
  instanceFor,
  pae,
  readCertificateChain,
  type Statement,
  signStatement,
} from "./sigstore.ts";
import type { HttpRequest } from "./system.ts";
import { FakeSystem } from "./system.fake.ts";

const cases = join(import.meta.dirname, "cases", "sigstore");
const read = (name: string) => readFileSync(join(cases, name), "utf8");
const identityAnswer = read("identity-answer.json");
const jwt = (JSON.parse(identityAnswer) as { value: string }).value;
const chain = readCertificateChain(JSON.parse(read("fulcio-answer.json")));
assert.ok(chain.ok);
const reply = Buffer.from(read("timestamp-answer.base64").trim(), "base64");

const identity = { url: "https://token.example/id?api-version=2.0", token: "id-bearer" };
const statement: Statement = {
  _type: "https://in-toto.io/Statement/v1",
  subject: [{ name: "cli:build", digest: { sha256: "a".repeat(64) } }],
  predicateType: "https://agentplot.github.io/sluice/run/v1",
  predicate: { run: { claim: "pool/github/4" } },
};

const bodyOf = (request: HttpRequest) =>
  JSON.parse(
    typeof request.body === "string"
      ? request.body
      : new TextDecoder().decode(request.body ?? new Uint8Array()),
  ) as Record<string, never>;

/** The services of an instance, each answering as the real one does, the authority checking the proof. */
function services(visibility: "public" | "private"): FakeSystem {
  const system = new FakeSystem();
  const instance = instanceFor(visibility);
  system.serve("GET", `${identity.url}&audience=sigstore`, { status: 200, bytes: identityAnswer });
  system.serve("POST", `${instance.fulcio}/api/v2/signingCert`, (request) => {
    const { publicKeyRequest } = bodyOf(request) as {
      publicKeyRequest: { publicKey: { content: string }; proofOfPossession: string };
    };
    const proved = verify(
      "sha256",
      Buffer.from("repo:acme/web:ref:refs/heads/main"),
      createPublicKey(publicKeyRequest.publicKey.content),
      Buffer.from(publicKeyRequest.proofOfPossession, "base64"),
    );
    return proved
      ? { status: 201, bytes: read("fulcio-answer.json") }
      : { status: 400, bytes: "the proof of possession does not verify" };
  });
  if ("rekor" in instance) {
    system.serve("POST", `${instance.rekor}/api/v1/log/entries`, {
      status: 201,
      bytes: read("rekor-answer.json"),
    });
  } else {
    system.serve("POST", `${instance.timestamps}/api/v1/timestamp`, {
      status: 201,
      headers: { "content-type": "application/timestamp-reply" },
      bytes: reply,
    });
  }
  return system;
}

/** Checks that the bundle's envelope verifies with the key the certificate request carried. */
function assertSigned(system: FakeSystem, bundle: Record<string, unknown>) {
  const asked = system.actsOf("request").find((each) => each.url.endsWith("/signingCert"));
  const { publicKeyRequest } = JSON.parse(new TextDecoder().decode(asked?.body)) as {
    publicKeyRequest: { publicKey: { content: string } };
  };
  const envelope = bundle.dsseEnvelope as {
    payload: string;
    payloadType: string;
    signatures: { sig: string }[];
  };
  const payload = Buffer.from(envelope.payload, "base64");
  assert.deepEqual(JSON.parse(payload.toString("utf8")), statement);
  assert.ok(
    verify(
      "sha256",
      pae(envelope.payloadType, payload),
      createPublicKey(publicKeyRequest.publicKey.content),
      Buffer.from(envelope.signatures[0]?.sig ?? "", "base64"),
    ),
  );
  const material = bundle.verificationMaterial as { certificate: { rawBytes: string } };
  assert.deepEqual(
    Buffer.from(material.certificate.rawBytes, "base64"),
    Buffer.from(derOf(chain.ok ? (chain.value[0] ?? "") : "")),
  );
}

test("a public repository is signed through the public-good instance and entered in its log", async () => {
  const system = services("public");
  const signed = await signStatement(system, identity, instanceFor("public"), statement);
  assert.ok(signed.ok, signed.ok ? "" : signed.words);
  assert.deepEqual(
    system.actsOf("request").map((each) => `${each.method} ${each.url}`),
    [
      "GET https://token.example/id?api-version=2.0&audience=sigstore",
      "POST https://fulcio.sigstore.dev/api/v2/signingCert",
      "POST https://rekor.sigstore.dev/api/v1/log/entries",
    ],
  );
  const [asked] = system.actsOf("request");
  assert.equal(asked?.headers.authorization, "Bearer id-bearer");
  assert.ok(
    system.printed.some(
      (line) => line.startsWith("::add-mask::") && line.includes(jwt.slice(0, 20)),
    ),
  );
  assertSigned(system, signed.value);
  const material = signed.value.verificationMaterial as { tlogEntries: { kindVersion: unknown }[] };
  assert.deepEqual(material.tlogEntries[0]?.kindVersion, { kind: "dsse", version: "0.0.1" });
});

test("a private repository is signed through GitHub's instance and timestamped, with no log entry", async () => {
  const system = services("private");
  const signed = await signStatement(system, identity, instanceFor("private"), statement);
  assert.ok(signed.ok, signed.ok ? "" : signed.words);
  assert.deepEqual(
    system.actsOf("request").map((each) => `${each.method} ${each.url}`),
    [
      "GET https://token.example/id?api-version=2.0&audience=sigstore",
      "POST https://fulcio.githubapp.com/api/v2/signingCert",
      "POST https://timestamp.githubapp.com/api/v1/timestamp",
    ],
  );
  assertSigned(system, signed.value);
  const envelope = signed.value.dsseEnvelope as { signatures: { sig: string }[] };
  const stamped = system.actsOf("request").at(-1);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(stamped?.body)), {
    artifactHash: createHash("sha256")
      .update(Buffer.from(envelope.signatures[0]?.sig ?? "", "base64"))
      .digest("base64"),
    hashAlgorithm: "sha256",
  });
  const material = signed.value.verificationMaterial as {
    tlogEntries: unknown[];
    timestampVerificationData: { rfc3161Timestamps: { signedTimestamp: string }[] };
  };
  assert.deepEqual(material.tlogEntries, []);
  assert.equal(
    material.timestampVerificationData.rfc3161Timestamps[0]?.signedTimestamp,
    reply.toString("base64"),
  );
});

test("an identity token the runner refuses fails naming the service and its answer", async () => {
  const system = services("public");
  system.serve("GET", `${identity.url}&audience=sigstore`, {
    status: 403,
    statusText: "Forbidden",
  });
  assert.deepEqual(await signStatement(system, identity, instanceFor("public"), statement), {
    ok: false,
    words:
      "the runner's identity token service refused the identity token: it answered 403 Forbidden",
  });
  assert.equal(system.actsOf("request").length, 1);
});

test("a certificate authority that refuses the token fails naming it and 401", async () => {
  const system = services("public");
  system.serve("POST", "https://fulcio.sigstore.dev/api/v2/signingCert", {
    status: 401,
    statusText: "Unauthorized",
    bytes: '{"code":16,"message":"There was an error processing the identity token"}',
  });
  assert.deepEqual(await signStatement(system, identity, instanceFor("public"), statement), {
    ok: false,
    words:
      'the certificate authority of Sigstore\'s public-good instance, https://fulcio.sigstore.dev answered 401 Unauthorized: {"code":16,"message":"There was an error processing the identity token"}',
  });
  assert.equal(system.actsOf("request").length, 2);
});

test("a transparency log that refuses the entry fails naming it and its answer", async () => {
  const system = services("public");
  system.serve("POST", "https://rekor.sigstore.dev/api/v1/log/entries", {
    status: 500,
    statusText: "Internal Server Error",
  });
  assert.deepEqual(await signStatement(system, identity, instanceFor("public"), statement), {
    ok: false,
    words:
      "the transparency log of Sigstore's public-good instance, https://rekor.sigstore.dev answered 500 Internal Server Error",
  });
});

test("a timestamp authority that refuses fails naming it and its answer", async () => {
  const system = services("private");
  system.serve("POST", "https://timestamp.githubapp.com/api/v1/timestamp", () => ({
    reached: false,
    error: "fetch failed: connect ETIMEDOUT",
  }));
  assert.deepEqual(await signStatement(system, identity, instanceFor("private"), statement), {
    ok: false,
    words:
      "the timestamp authority of GitHub's Sigstore instance, https://timestamp.githubapp.com answered fetch failed: connect ETIMEDOUT",
  });
});

test("no request carries the private key", async () => {
  const system = services("public");
  await signStatement(system, identity, instanceFor("public"), statement);
  for (const each of system.actsOf("request")) {
    assert.doesNotMatch(new TextDecoder().decode(each.body ?? new Uint8Array()), /PRIVATE KEY/);
  }
  assert.deepEqual(system.actsOf("write"), []);
});
