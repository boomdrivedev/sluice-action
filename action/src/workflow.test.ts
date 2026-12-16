import assert from "node:assert/strict";
import { test } from "node:test";
import { error, fileCommand, masks, pathCommand, warning } from "./workflow.ts";

/** Delimiters handed out in order, as a test names them. */
function delimiters(...each: string[]): () => string {
  return () => {
    const next = each.shift();
    if (next === undefined) throw new Error("no delimiter left");
    return next;
  };
}

test("a value is written in the delimited form", () => {
  assert.equal(
    fileCommand("checkout", "/home/runner/work/_temp/sluice/places/main-4", delimiters("D1")),
    "checkout<<D1\n/home/runner/work/_temp/sluice/places/main-4\nD1\n",
  );
});

test("an empty value is written as one empty line", () => {
  assert.equal(fileCommand("checkout", "", delimiters("D1")), "checkout<<D1\n\nD1\n");
});

test("a value holding a line break keeps every line", () => {
  assert.equal(
    fileCommand("SLUICE_CHECKOUT", "first\nsecond\r\nthird", delimiters("D1")),
    "SLUICE_CHECKOUT<<D1\nfirst\nsecond\r\nthird\nD1\n",
  );
});

test("a value holding the delimiter is written with another", () => {
  assert.equal(
    fileCommand("folder", "a line\nD1\nthe end", delimiters("D1", "D2")),
    "folder<<D2\na line\nD1\nthe end\nD2\n",
  );
});

test("each delimiter of the real form is new", () => {
  const first = fileCommand("folder", "/t");
  const second = fileCommand("folder", "/t");
  assert.match(first, /^folder<<ghadelimiter_[0-9a-f-]{36}\n\/t\nghadelimiter_[0-9a-f-]{36}\n$/);
  assert.notEqual(first, second);
});

test("a folder is one line of the job's PATH", () => {
  assert.deepEqual(pathCommand("/t/sluice-action-1/proto/shims"), {
    ok: true,
    value: "/t/sluice-action-1/proto/shims\n",
  });
});

test("a folder holding a line break is refused for the job's PATH", () => {
  assert.deepEqual(pathCommand("/t/a\nb"), {
    ok: false,
    words: 'the folder "/t/a\\nb" holds a line break, so it cannot go on PATH',
  });
});

test("each line of a value is masked, escaped as the runner reads it", () => {
  assert.deepEqual(masks("ghs_ab\n\n50%\r\nlast"), [
    "::add-mask::ghs_ab",
    "::add-mask::50%25",
    "::add-mask::last",
  ]);
});

test("an error and a warning keep their words on one line", () => {
  assert.equal(
    error("sluice job run exited 3:\nnothing"),
    "::error::sluice job run exited 3:%0Anothing",
  );
  assert.equal(warning("50% kept\r"), "::warning::50%25 kept%0D");
});
