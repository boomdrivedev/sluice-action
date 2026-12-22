# Spec Delta

## MODIFIED Requirements

### Requirement: Everything the action wrote goes with the job

The post step SHALL remove the run's own folder, with sluice, proto's
home, the clone, the report and every file that the action wrote,
whatever came before. Where the main step installed Nix, it SHALL then
remove `/nix`, after the release, and fail naming it where it cannot. It
SHALL remove no `/nix` that the main step did not make. It SHALL save no
Actions cache.

#### Scenario: After a run that installed proto

- **WHEN** the post step ends, with any outcome
- **THEN** the run's folder no longer exists, and no Actions cache entry was saved by the action

#### Scenario: After a run that installed Nix

- **WHEN** the main step installed Nix, or failed while it did
- **THEN** the post step releases the checkout first, and `/nix` no longer exists once it ends

#### Scenario: A runner whose Nix is its own

- **WHEN** the main step refused the pool's `nix` because `/nix` already existed
- **THEN** the post step leaves `/nix` as it was
