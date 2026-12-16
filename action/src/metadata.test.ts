// What GitHub and its Marketplace read of the two actions: the listed
// checks action at the tree's root and the sign action at sign/, each
// with its name, its one-line description, its inputs and outputs, and
// the Node 24 entries it runs (marketplace-action), so an edit that breaks
// the listing or a workflow's step fails before it lands
// (timbers-action-is-a-github-marketplace-action).

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { test } from "node:test";
import { parse } from "yaml";

const tree = join(import.meta.dirname, "..", "..");
const read = (path: string) =>
  parse(readFileSync(join(tree, path), "utf8")) as Record<string, unknown>;
const checks = read("action.yml");
const sign = read("sign/action.yml");

type Inputs = Record<string, Record<string, unknown>>;

// The job's own token, as an input's default names it: GitHub's expression,
// which the runner evaluates, written in the metadata as it is.
// biome-ignore lint/suspicious/noTemplateCurlyInString: GitHub's expression, and no template of TypeScript's.
const jobToken = "${{ github.token }}";

// The badge colors and the Feather icons that GitHub's action metadata
// supports, as GitHub's metadata syntax reference lists them.
const colors = new Set([
  "white",
  "black",
  "yellow",
  "blue",
  "green",
  "orange",
  "red",
  "purple",
  "gray-dark",
]);
const icons = new Set(
  `
  activity airplay alert-circle alert-octagon alert-triangle align-center align-justify
  align-left align-right anchor aperture archive arrow-down-circle arrow-down-left
  arrow-down-right arrow-down arrow-left-circle arrow-left arrow-right-circle arrow-right
  arrow-up-circle arrow-up-left arrow-up-right arrow-up at-sign award bar-chart-2 bar-chart
  battery-charging battery bell-off bell bluetooth bold book-open book bookmark box
  briefcase calendar camera-off camera cast check-circle check-square check chevron-down
  chevron-left chevron-right chevron-up chevrons-down chevrons-left chevrons-right
  chevrons-up circle clipboard clock cloud-drizzle cloud-lightning cloud-off cloud-rain
  cloud-snow cloud code command compass copy corner-down-left corner-down-right
  corner-left-down corner-left-up corner-right-down corner-right-up corner-up-left
  corner-up-right cpu credit-card crop crosshair database delete disc dollar-sign
  download-cloud download droplet edit-2 edit-3 edit external-link eye-off eye fast-forward
  feather file-minus file-plus file-text file film filter flag folder-minus folder-plus
  folder gift git-branch git-commit git-merge git-pull-request globe grid hard-drive hash
  headphones heart help-circle home image inbox info italic layers layout life-buoy link-2
  link list loader lock log-in log-out mail map-pin map maximize-2 maximize menu
  message-circle message-square mic-off mic minimize-2 minimize minus-circle minus-square
  minus monitor moon more-horizontal more-vertical move music navigation-2 navigation
  octagon package paperclip pause-circle pause percent phone-call phone-forwarded
  phone-incoming phone-missed phone-off phone-outgoing phone pie-chart play-circle play
  plus-circle plus-square plus pocket power printer radio refresh-ccw refresh-cw repeat
  rewind rotate-ccw rotate-cw rss save scissors search send server settings share-2 share
  shield-off shield shopping-bag shopping-cart shuffle sidebar skip-back skip-forward slash
  sliders smartphone speaker square star stop-circle sun sunrise sunset table tablet tag
  target terminal thermometer thumbs-down thumbs-up toggle-left toggle-right trash-2 trash
  trending-down trending-up triangle truck tv type umbrella underline unlock upload-cloud
  upload user-check user-minus user-plus user-x user users video-off video voicemail
  volume-1 volume-2 volume-x volume watch wifi-off wifi wind x-circle x-square x zap-off
  zap zoom-in zoom-out
`
    .trim()
    .split(/\s+/),
);

test("the checks action is listed as Sluice Checks, by boomdrivedev", () => {
  assert.equal(checks.name, "Sluice Checks");
  assert.equal(checks.author, "boomdrivedev");
});

test("the sign action is named Sluice Sign", () => {
  assert.equal(sign.name, "Sluice Sign");
});

test("each description is one line", () => {
  for (const metadata of [checks, sign]) {
    assert.equal(typeof metadata.description, "string");
    assert.doesNotMatch(metadata.description as string, /[\r\n]/);
  }
});

test("the branding is git-merge in blue, an icon and a color that GitHub supports", () => {
  assert.deepEqual(checks.branding, { icon: "git-merge", color: "blue" });
  assert.ok(icons.has("git-merge"));
  assert.ok(colors.has("blue"));
});

test("the checks action takes system, empty by default, and token, the job's by default", () => {
  const inputs = checks.inputs as Inputs;
  assert.deepEqual(Object.keys(inputs).sort(), ["system", "token"]);
  assert.equal(inputs.system?.required, false);
  assert.equal(inputs.system?.default, "");
  assert.equal(inputs.token?.required, false);
  assert.equal(inputs.token?.default, jobToken);
});

test("the checks action gives the output checkout", () => {
  assert.deepEqual(Object.keys(checks.outputs as Record<string, unknown>), ["checkout"]);
});

test("the sign action takes token alone, the job's by default, and gives no output", () => {
  const inputs = sign.inputs as Inputs;
  assert.deepEqual(Object.keys(inputs), ["token"]);
  assert.equal(inputs.token?.required, false);
  assert.equal(inputs.token?.default, jobToken);
  assert.equal(sign.outputs, undefined);
});

test("each action runs on Node 24, its main and post files of the tree", () => {
  for (const [file, metadata, main, post] of [
    ["action.yml", checks, "action/src/main.ts", "action/src/post.ts"],
    ["sign/action.yml", sign, "../action/src/sign-main.ts", "../action/src/sign-post.ts"],
  ] as const) {
    const runs = metadata.runs as Record<string, unknown>;
    assert.equal(runs.using, "node24", file);
    assert.equal(runs.main, main, file);
    assert.equal(runs.post, post, file);
    for (const step of [runs.main, runs.post]) {
      assert.ok(existsSync(join(tree, dirname(file), step as string)), `${file}: ${step}`);
    }
  }
});

// Folders that hold no file of the tree: git's, the dev dependencies', the
// shell's and moon's.
const outside = new Set([".git", "node_modules", ".devenv", ".moon"]);

function metadataFiles(folder: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (outside.has(entry.name)) continue;
    const path = join(folder, entry.name);
    if (entry.isDirectory()) found.push(...metadataFiles(path));
    else if (entry.name === "action.yml" || entry.name === "action.yaml") {
      found.push(relative(tree, path));
    }
  }
  return found;
}

test("the tree holds action.yml and sign/action.yml, and no other action metadata file", () => {
  assert.deepEqual(metadataFiles(tree).sort(), ["action.yml", "sign/action.yml"]);
});
