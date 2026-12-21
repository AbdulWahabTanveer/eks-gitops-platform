# Changelog

## Unreleased

- CI renders every third-party chart Argo CD installs, at its pinned version and with our value files, and validates the output (`scripts/validate-addons.sh`). A values key a chart dropped, like Traefik 43's `service.type`, now fails CI instead of an Argo CD sync.

## 1.0.0

- Course platform app (Next.js, Node.js API, Postgres) with migrations, metrics and graceful shutdown.
- Helm chart with probes, PDBs, HPA, topology spread, network policies, External Secrets and migration Job.
- Argo CD GitOps for two EKS clusters and the live k3s demo.
- Infrastructure in AWS CDK (with tests and cdk-nag) and Terraform (with tflint and checkov).
- CI, release-to-dev and promotion-by-PR workflows.
