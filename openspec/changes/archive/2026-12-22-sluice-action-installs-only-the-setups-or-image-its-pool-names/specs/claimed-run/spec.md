# Spec Delta

## MODIFIED Requirements

### Requirement: Every refusal comes before the first act

The checks action SHALL read and refuse the event, its inputs, its pin of
sluice and the runner's machine before its first download, file or
process. Each input's refusals SHALL be one table of cases, each answer
compared as a snapshot (`wrong-input-is-one-table-of-cases-for-each-input`).

#### Scenario: A wrong pin and a wrong input together

- **WHEN** the event is a `pull_request` with no `system`, and `action/release.json` is malformed
- **THEN** the step fails on the first refusal in its order, and nothing is downloaded, written or run
