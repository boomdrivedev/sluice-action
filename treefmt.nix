{ pkgs, ... }:
{
  settings = {
    # treefmt formats alone: the linters run in tasks of their own, the
    # root's lint among them. A tracked file no formatter claims and no
    # exclude names fails the check: a new file type is decided in the
    # change that adds it.
    on-unmatched = "fatal";

    # What no formatter owns, each with its reason.
    excludes = [
      # Prose: no formatter here rewraps it.
      "*.md"
      # Written by devenv in its own layout.
      "*.lock"
      # Git's own list of what it ignores.
      ".gitignore"
      # Empty markers that keep OpenSpec's directories in the tree.
      "*.gitkeep"
      # The drawing of the structure: root:lint-structure checks its format with
      # LikeC4's own formatter.
      "*.c4"
      # Caches.
      ".devenv/**"
      ".moon/cache/**"
      ".structure/**"
      # npm's own layout, which npm writes and rewrites.
      "action/package-lock.json"
      # The snapshots `node --test` writes beside each test, in its own
      # layout, compared byte for byte.
      "action/**/*.snapshot"
      # The tables of wrong cases: each case is an input as a tool would be
      # handed it, wrong layout among it
      # (wrong-input-is-one-table-of-cases-for-each-input).
      "action/src/cases/**"
      # The pool's two workflows, kept as `sluice init actions` writes them:
      # yamlfmt moves the comments that open and close the room for the
      # repository's own steps, and sluice then reads the workflow as one it
      # does not write.
      ".github/workflows/sluice.yml"
      ".github/workflows/sluice-pr.yml"
    ];

    formatter = {
      deadnix = {
        pipeline = "nix";
        priority = 1;
      };
      nixfmt = {
        pipeline = "nix";
        priority = 2;
      };
      # .prototools is TOML under a name with no extension.
      taplo.includes = [ ".prototools" ];
      # Biome lays out the TypeScript and JSON by the settings biome.json
      # holds, the ones action:lint lints by, so the two never differ.
      # Biome reads biome.json from the tree's root, where treefmt runs it,
      # and leaves out what its `files.includes` leaves out. Biome is the
      # package devenv.nix puts in the shell.
      biome = {
        command = "${pkgs.biome}/bin/biome";
        options = [
          "format"
          "--write"
          "--no-errors-on-unmatched"
        ];
        includes = [
          "*.ts"
          "*.json"
        ];
      };
    };
  };

  programs = {
    deadnix.enable = true;
    nixfmt.enable = true;
    taplo.enable = true;
    yamlfmt = {
      enable = true;
      settings.formatter = {
        type = "basic";
        retain_line_breaks_single = true;
      };
    };
  };
}
