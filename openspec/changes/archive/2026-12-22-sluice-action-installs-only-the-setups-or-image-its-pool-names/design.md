# Design

## Context

`sluice job setup --json` of the pinned `sluice-aa6d00d` answers one JSON
document. For `setup = ["devenv", "proto"]` it is, with one archive of
three shown for each release:

```json
{"pool":"github","setup":[
  {"name":"devenv","given_by":null,"installs":[
    {"name":"nix","version":"2.36.0","archives":[
      {"os":"linux","arch":"x86_64","url":"https://releases.nixos.org/nix/nix-2.36.0/nix-2.36.0-x86_64-linux.tar.xz","sha256":"c4d1…"}]},
    {"name":"devenv","version":"2.4.0","archives":[
      {"os":"linux","arch":"x86_64","store_path":"/nix/store/hjx1…-devenv-2.4.0","sha256":"963b…"}]}],
   "entering":["devenv","print-dev-env"]},
  {"name":"proto","given_by":"devenv","installs":[],"entering":null}]}
```

What shapes the approach:

- `sluice job run` reads the same setup and enters the chain itself, in
  the checkout, in place of `[tests] toolchain`.
- sluice clears a run's environment but for `PATH`, `HOME`, `PROTO_HOME`
  and a few more. A `NIX_*` variable of the action's never reaches a check.
- An archive's `sha256` is of its bytes. A store path's is of its NAR.

Each fact below marked *proven* was run on 2026-12-21 in an
`ubuntu:24.04` container on linux/arm64, with Nix 2.36.0 and devenv 2.4.0
at the answer's addresses.

## Goals / Non-Goals

**Goals:** one install path for every setup, driven by the answer alone;
an install that leaves nothing on the runner.

**Non-Goals:** a warm machine that keeps an installed setup (point 8 of
the decision, a CodeBuild pool's); a Nix daemon; a `nix.conf`, since a
setup takes no options.

## Decisions

### 1. The answer is read strictly, and holds every fact of a release

`readSetupAnswer` in `sluice.ts` answers, for each setup, `name`,
`givenBy` and `installs`: each a `name`, a `version` and `archives`, each
an `os`, an `arch`, a `sha256` and either a `url` or a `storePath`. It
refuses a digest that is not 64 lowercase hexadecimal digits, a `url`
that is not `https:` or whose last segment is no plain file name, a
`store_path` that is not one path right under `/nix/store/`, and an
archive with both or neither. Those values reach `tar` and `nix-store` as
arguments. It ignores `entering` and keys it does not know, so a later
sluice may add one.

`machine.ts` gives each runner sluice's words for it, `os` and `arch`, in
place of proto's archive.

*Not taken:* the action reads `.prototools` for proto's version. sluice
reads it, and refuses a version it holds no release of.

### 2. What the action knows is how to install, never what

`setup.ts` holds two ways to install an archive, by the release's name,
`proto` and `nix`, and one way to install any store path. A store path
needs no name, so devenv has none in the action. One pass over the whole
answer refuses what cannot be installed before the first download.

*Not taken:* one generic extraction. proto's archive is two programs, and
Nix's needs its store registered.

### 3. Nix is a single-user install by the release's own installer

The action extracts the checked archive into `<run>/nix/release` and runs
its `install --no-daemon --no-channel-add --no-modify-profile` with
`HOME=<run>/nix/home`. The installer makes `/nix` with `sudo`, owned by
the runner's user, and links its profile under that `HOME`. So the
runner's own home stays as it was, and `nix` is at
`<run>/nix/home/.nix-profile/bin` (*proven*).

The runner's user owns the store, so Nix trusts devenv's own settings and
needs no `trusted-users`. `devenv print-dev-env` evaluated, built and
entered a tree's shell under it in 26 s, with sluice's `NIX_CONFIG` and no
other `NIX_*` variable (*proven*).

*Not taken:* the multi-user install. It adds a daemon, 32 users and
`/etc/nix`, none of which a run's own machine needs, and each would have
to be removed. *Not taken:* an outside install action, or Nix's `curl`
script, which checks no digest of the answer.

### 4. A store path is checked by its signature, then by its digest

The action runs `nix-store --realise <path>` with `--option substituters
https://cache.nixos.org`, `--option trusted-public-keys` with that
cache's one key, and `--option require-sigs true`. Options of a command
win over every settings file. It runs with no `NIX_*` variable of the
runner's. A path under another key is refused by Nix, and the command
exits other than 0 (*proven*).

It then reads `nix-store --query --hash <path>`, turns it to hexadecimal
with `nix-hash --type sha256 --to-base16`, and compares it with the
answer's. For devenv on linux-arm64 the two are equal (*proven*), and the
cache's narinfo names the answer's digest for all three systems. The
signature covers the whole closure, and the digest ties the path to
sluice's list. The path's `bin` then goes on `PATH`, and `nix-env`
installs nothing.

### 5. The environment grows with the chain, and the job gets it last

`installSetups` folds over the chain with one value: the folders for
`PATH`, the latest setup's first, and `PROTO_HOME` where the chain names
proto. Each install's programs run with the value so far. Only once every
setup is checked does the action write `$GITHUB_ENV` and `$GITHUB_PATH`,
so a chain that fails half way changes neither.

A proto that devenv gives gets the same `PROTO_HOME`, `shims` and `bin`
as an installed one. sluice's equipping then writes the shims with the
shell's proto into the run's own folder, and nothing goes into
`~/.proto`.

The post step needs the same value for `sluice job release`. The state
`proto` is replaced by `path`, the folders one to a line, and
`proto_home`.

*Not taken:* the action runs each entering command and exports what it
prints. sluice enters the chain in the checkout, which does not exist yet
when the action installs.

### 6. `/nix` is the run's, or the step refuses

Nix's store has one place, `/nix`, outside the run's folder. Before any
download, a chain that installs Nix is refused where `test -e /nix`
passes. The main step then saves the state `nix` before the installer
starts, so a half-made `/nix` is known too. The post step removes it by
`sudo rm -rf /nix` only where that state is saved, after the release and
the run's folder.

*Not taken:* using a `/nix` that is there. The action could not say that
its Nix is the answer's release. *Not taken:* leaving `/nix` on a runner
that GitHub hosts. One rule for every runner is simpler, and the removal
takes seconds.

### 7. nix and devenv are refused on macOS

On macOS the release's installer makes a daemon, users and a volume. No
pool waits on it, and the scope is Linux on X64 and ARM64.

### 8. The live checks ask the pinned sluice

`action/scripts/live-answer.ts` installs the pinned sluice for the host
and runs `sluice job setup --branch main --json` in a scratch repository
whose policy names a pool on GitHub with the setup asked for, with a bare
clone as `origin` and a `HOME` of its own. The pinned sluice answered so,
offline, in under a second (*proven*). So the live checks install what a
run installs, and no digest is written in this tree again.

`action:live-rust` keeps its check of the Rust. It no longer hashes the
other systems' archives: the list's owner checks its own list.

`action:live-devenv` needs Linux. On a Linux host that holds no `/nix` it
runs there. Elsewhere it runs itself in a container of the pinned Node's
image for `linux/arm64` and `linux/amd64`, at once, with the tree mounted
read-only. Each image is Docker's own of one system,
`arm64v8/node:<version>` and `amd64/node:<version>`, since a tag of `node`
is one system's at a time on a host. Where the engine emulates a system,
the container's `nix.conf` has `filter-syscalls = false`: the emulator
loads no seccomp filter. GitHub's runners emulate nothing.

### 9. No claim is proposed

The decisions above guide this action alone, and the claims that they
apply stand in Boom.

## Risks / Trade-offs

- [A pool that names no setup loses proto] → The action's version goes to
  a repository only when its workflow names it. boomdrive's and crew's
  policies name a setup first (proposal.md, Impact).
- [Nix's build sandbox needs user namespaces, which Ubuntu 24.04 limits]
  → Nix falls back to no sandbox where the kernel refuses one. The run's
  own machine holds what the sandbox would. The container of
  `action:live-devenv` is not GitHub's image, so the first run of the
  cloud's archive pool is the proof there.
- [`cache.nixos.org` loses devenv's path] → The step fails naming the
  path. A newer devenv in sluice's crate is the fix.
- [A self-hosted runner with its own Nix cannot serve a pool that names
  nix] → The refusal names `/nix`. No family pool uses one.
- [Each run downloads Nix and devenv, about 70 MB packed and their
  closure] → Accepted: no cache is saved that a later run restores.

## Migration Plan

1. This change lands. The pin of sluice stays `sluice-aa6d00d`, whose
   answer it reads.
2. boomdrive's and crew's pools name their setup, and
   boomdrive-cloud's archive pool names `["devenv", "proto"]`.
3. Each repository's workflows take the action's new commit or version.

To go back, a workflow names the commit before. Those before this change
refuse the setups that `sluice-aa6d00d` answers, so a pool that names a
setup goes back only to a commit that pins an older sluice.
