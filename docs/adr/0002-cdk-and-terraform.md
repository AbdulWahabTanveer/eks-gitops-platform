# 2. The infrastructure in both AWS CDK and Terraform

**Status:** accepted

## Context

Teams arrive with one tool already in use. Some have TypeScript developers and like CDK's types, tests and constructs; others have a Terraform estate, state in S3 and reviewers who read HCL.

## Decision

Keep two equivalent implementations of the same platform:

- `infra/cdk`: four stacks (Network, Cluster, Data, CI) with Jest assertion tests and cdk-nag AWS Solutions checks on every synth. Each accepted finding is acknowledged with a reason in `lib/nag.ts`.
- `infra/terraform`: a `platform` module and a `ci` module, used by `envs/nonprod`, `envs/prod` and `envs/ci`. Community modules (`terraform-aws-modules/vpc`, `eks`) are pinned and lock-filed; tflint and checkov run in CI, with skips explained inline.

Both create the same resources and point Argo CD at the same GitOps folder, so everything above the infrastructure is shared.

## Consequences

- A real team would pick one. Keeping both shows the trade-offs side by side and gives a client a starting point in whatever they already use.
- Differences that remain, deliberately: CDK rotates database passwords with a Secrets Manager rotation Lambda; Terraform uses a write-only password that never enters state and is rotated by bumping `db_password_version`.
- Terraform state uses S3 with native lockfiles (Terraform 1.10+), so there is no DynamoDB lock table.
