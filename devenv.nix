{
  pkgs,
  lib,
  ...
}:

let
  # proto's own release build: nixpkgs trails it by minor versions or more.
  # Linux takes the static musl build, so no loader needs patching.
  proto =
    let
      version = "0.63.1";
      target =
        {
          aarch64-darwin = "aarch64-apple-darwin";
          x86_64-darwin = "x86_64-apple-darwin";
          aarch64-linux = "aarch64-unknown-linux-musl";
          x86_64-linux = "x86_64-unknown-linux-musl";
        }
        .${pkgs.stdenv.hostPlatform.system}
          or (throw "proto ${version}: no release build for ${pkgs.stdenv.hostPlatform.system}");
      hashes = {
        aarch64-apple-darwin = "8bfde4c862381eeb6e82d0858bb6215732cbd1e384e4eae45da8fa08095e0ffd";
        x86_64-apple-darwin = "aaaff78c7125de1b765f00177f35da75ee16fb1363e07632ace27213ff5d893b";
        aarch64-unknown-linux-musl = "111f5b6a38d3979ebafbc095c8d91ef69c99d1f018addb3582179d4ab91b3441";
        x86_64-unknown-linux-musl = "8596b98ccd833d1203e71931ba25e866d3239f9d3859c922a035a7b830f29d17";
      };
    in
    pkgs.stdenvNoCC.mkDerivation {
      pname = "proto_cli";
      inherit version;
      src = pkgs.fetchurl {
        url = "https://github.com/moonrepo/proto/releases/download/v${version}/proto_cli-${target}.tar.xz";
        sha256 = hashes.${target};
      };
      sourceRoot = "proto_cli-${target}";
      installPhase = ''
        runHook preInstall
        install -Dm755 -t $out/bin proto proto-shim
        runHook postInstall
      '';
    };

  # OpenSpec, which writes this repository's changes and the Claude Code
  # skills and commands the tree tracks under .claude/: the release timber,
  # timber-action, flume, sluice and boomdrive pin, built as nixpkgs builds
  # its older one.
  # Bump the version, then each hash from the mismatch the build reports,
  # then write the skills and commands again with it: `openspec init
  # --tools claude --profile custom`, with the user's OpenSpec
  # configuration naming the family's ten workflows, propose, explore, new,
  # continue, apply, ff, sync, archive, bulk-archive and verify.
  openspecVersion = "1.14.3";
  openspec = pkgs.openspec.overrideAttrs (
    finalAttrs: _: {
      version = openspecVersion;
      src = pkgs.fetchFromGitHub {
        owner = "Fission-AI";
        repo = "OpenSpec";
        tag = "v${finalAttrs.version}";
        hash = "sha256-tdTX0nkDe/aNZgLckh6/B6BtoSb40w0Y5qzg+d1LjHU=";
      };
      pnpmDeps = pkgs.fetchPnpmDeps {
        inherit (finalAttrs) pname version src;
        pnpm = pkgs.pnpm_10;
        fetcherVersion = 3;
        hash = "sha256-fKm4sBdTDeQfIiE0k301jtRbiuJrBE7YIEBu8RZxuXI=";
      };
    }
  );

  # The linter root:lint runs over the tree's Nix: nixpkgs' build, pinned
  # by devenv.lock and asserted to be this version, so every host that
  # runs the gate runs the same. treefmt.nix's nixfmt and deadnix are from
  # the same nixpkgs.
  statix =
    assert pkgs.statix.version == "0.5.8-unstable-2026-07-17";
    pkgs.statix;

  # The linters of the actions and their workflows, each in a task of its
  # own and none inside treefmt: Biome over the TypeScript and JSON by
  # biome.json, which treefmt.nix's Biome lays out by too, and actionlint
  # over .github/workflows, the root's lint-actions, and over the README's
  # workflows, checked by hand. nixpkgs' builds, pinned
  # by devenv.lock and asserted to be these versions, as statix is.
  biome =
    assert pkgs.biome.version == "2.5.13";
    pkgs.biome;
  actionlint =
    assert pkgs.actionlint.version == "1.7.12";
    pkgs.actionlint;

  # The application toolchain .prototools pins, on PATH. proto's home is
  # this repository's, in the git common dir so every worktree shares it,
  # and only this repository's pins are read (no global .prototools).
  protoHome = ''
    PROTO_HOME="$(${lib.getExe pkgs.git} rev-parse --path-format=absolute --git-common-dir)/proto"
    export PROTO_HOME
  '';
  activate = ''
    ${protoHome}
    eval "$(${proto}/bin/proto activate bash --export --no-bin --config-mode upwards 2>/dev/null)"
  '';
in
{
  # The system tools are this file's, pinned by devenv.lock; the application
  # tools (moon and Node) are .prototools', installed by the
  # sluice-action:proto:install task on entering the shell and activated by
  # enterShell. Every moon command in this repository runs inside
  # `devenv shell`.
  packages = [
    pkgs.git
    proto
    # The changes and specs.
    openspec
    # The root's lint (moon.yml).
    statix
    # The action's lint (action/moon.yml), and actionlint over the
    # workflows (moon.yml's lint-actions) and the README's.
    biome
    actionlint
  ];

  # moon's task archives (.moon/cache/outputs) are a link into the git common
  # dir, so every worktree shares them; the rest of .moon/cache records the
  # checkout's absolute paths and stays its own. moon's home is the
  # repository's too, so no moon of the user's runs in a task.
  enterShell = ''
    if _moon_root="$(git rev-parse --show-toplevel 2>/dev/null)" &&
      _moon_common="$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null)"; then
      _moon_cache="$_moon_root/.moon/cache"
      [ -L "$_moon_cache" ] && rm -f "$_moon_cache"
      mkdir -p "$_moon_common/moon-outputs" "$_moon_cache"
      if [ ! -L "$_moon_cache/outputs" ]; then
        rm -rf "$_moon_cache/outputs"
        ln -s "$_moon_common/moon-outputs" "$_moon_cache/outputs"
      fi
      MOON_HOME="$_moon_common/moon-home"
      export MOON_HOME
    fi
    unset _moon_root _moon_common _moon_cache
    ${activate}
  '';

  # The tool versions .prototools lists, installed before enterShell
  # activates them. A task, not part of enterShell, so a script that only
  # sources the shell's environment never installs.
  tasks."sluice-action:proto:install" = {
    exec = ''
      cd "$(${lib.getExe pkgs.git} rev-parse --show-toplevel)"
      ${protoHome}
      ${proto}/bin/proto install --config-mode upwards
    '';
    before = [ "devenv:enterShell" ];
  };

  treefmt.enable = true;
  treefmt.config = {
    imports = [ ./treefmt.nix ];
    # The tree is found from where treefmt runs, by this file, rather than
    # devenv's evaluated root written into the wrapper: with that, a
    # wrapper evaluated elsewhere checks the other tree.
    projectRootFile = "devenv.nix";
  };
}
