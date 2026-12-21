# eks-gitops-platform

A production-style platform for a web application on **AWS EKS**, deployed with **Helm** and **Argo CD**, with the infrastructure written twice: in **AWS CDK** (TypeScript) and in **Terraform**. It ships with a small course platform (Next.js, Node.js, Postgres) so there is something real to deploy, scale, break and roll back.

[![ci](https://github.com/AbdulWahabTanveer/eks-gitops-platform/actions/workflows/ci.yml/badge.svg)](https://github.com/AbdulWahabTanveer/eks-gitops-platform/actions/workflows/ci.yml)
[![prod](https://argocd.demos.bitsaway.com/api/badge?name=course-prod&revision=true&showAppName=true)](https://argocd.demos.bitsaway.com/applications/argocd/course-prod)
[![dev](https://argocd.demos.bitsaway.com/api/badge?name=course-dev&revision=true&showAppName=true)](https://argocd.demos.bitsaway.com/applications/argocd/course-dev)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

This is a reference project: a working example of how I set up delivery for a team, not a product.

## See it running

The same chart and GitOps flow run live on a single-node k3s cluster (the EKS version is in `infra/`; see [ADR 0005](docs/adr/0005-live-demo-on-k3s.md) for why the public demo is not on EKS).

| | |
|---|---|
| App, prod | https://course.demos.bitsaway.com |
| App, dev | https://course-dev.demos.bitsaway.com |
| Argo CD (read-only, no login) | https://argocd.demos.bitsaway.com |
| Grafana (read-only, no login) | https://grafana.demos.bitsaway.com |

The bar under the app's header shows which build, commit and pod served the page. Merge a change and watch it move from dev to prod.

## What it covers

| Area | How |
|---|---|
| Infrastructure as code | [`infra/cdk`](infra/cdk): VPC, EKS, RDS, ECR, GitHub OIDC in TypeScript, with assertion tests and cdk-nag. [`infra/terraform`](infra/terraform): the same platform as a reusable module with `nonprod` and `prod` roots. |
| EKS | Kubernetes 1.35 on **EKS Auto Mode**, envelope-encrypted Secrets (KMS), all control-plane logs, private node networking, a public API endpoint limited to admin CIDRs, and access entries instead of the `aws-auth` ConfigMap. |
| GitOps | Argo CD app-of-apps per cluster, an ApplicationSet per environment, sync waves (secrets, then the database, then migrations, then the app), and Argo CD managing its own upgrades. |
| Helm | One chart for every environment: probes, graceful shutdown, PodDisruptionBudgets, HPA, topology spread, restricted security context, default-deny NetworkPolicies, and a migration Job that blocks a bad release. |
| CI/CD | GitHub Actions: tests against real Postgres, chart rendering and schema validation for every cluster and environment, a kind cluster end-to-end test, Trivy and checkov scans, images tagged by commit, dev deployed on merge, prod promoted by pull request. |
| Environments | dev, staging and prod: dev updates on every merge, staging and prod by a reviewed PR. Rollback is `git revert`. |
| Secrets | Nothing secret in Git. RDS credentials are generated into Secrets Manager and synced by External Secrets with EKS Pod Identity. Terraform writes the password as write-only, so it is not in state. |
| Security | GitHub to AWS with OIDC (no stored keys), immutable ECR tags with scan on push, non-root read-only containers, network policies, `rds.force_ssl`, flow logs. |
| Observability | Prometheus RED metrics from the API, recording rules, a provisioned Grafana dashboard, alert rules with runbook links, JSON logs. |

## Ten-minute tour for reviewers

1. [`docs/architecture.md`](docs/architecture.md): the diagrams.
2. [`charts/course-platform/templates/api.yaml`](charts/course-platform/templates/api.yaml) and [`migrate-job.yaml`](charts/course-platform/templates/migrate-job.yaml): what "production-ready" means here.
3. [`infra/cdk/lib/cluster-stack.ts`](infra/cdk/lib/cluster-stack.ts) and its tests in [`infra/cdk/test/platform.test.ts`](infra/cdk/test/platform.test.ts).
4. [`infra/terraform/modules/platform/main.tf`](infra/terraform/modules/platform/main.tf): the same thing in Terraform.
5. [`gitops/`](gitops): what Argo CD deploys where.
6. [`.github/workflows/`](.github/workflows): how a commit gets to prod.
7. [`docs/adr/`](docs/adr): the decisions and what they cost.

## Repository layout

```
app/api                 Node.js API: courses, enrolments, /metrics, graceful shutdown, migrations
app/web                 Next.js front end (server-rendered, standalone image)
charts/course-platform  The Helm chart every environment uses
gitops/envs/<env>       What changes per environment (image tag, replicas, autoscaling)
gitops/clusters/<name>  What each cluster runs: an app-of-apps root and per-cluster values
platform/eks            Add-on values and cluster config for EKS (External Secrets, monitoring, ALB class)
platform/live           The live demo: k3s bootstrap, Traefik, Prometheus, Grafana, Argo CD values
infra/cdk               AWS CDK (TypeScript): Network, Cluster, Data and CI stacks
infra/terraform         Terraform: platform and ci modules, nonprod / prod / ci roots
scripts/validate.sh     Renders and schema-checks every manifest (used by CI and `make validate`)
docs/                   Architecture, ADRs, runbooks, costs
```

## How a change reaches production

```mermaid
flowchart LR
  PR[Pull request] -->|ci.yml: tests, scans, kind e2e| Main[merge to main]
  Main -->|release.yml| Img[images tagged 1.0.N-sha<br/>GHCR / ECR]
  Img -->|commit tag to gitops/envs/dev| Dev[Argo CD syncs dev]
  Dev -->|promote.yml opens a PR| Review[review + merge]
  Review --> Prod[Argo CD syncs prod]
  Prod -.->|bad release| Revert[git revert the promotion PR]
  Revert -.-> Prod
```

No pipeline holds cluster credentials. CI only writes to Git and the registry; Argo CD pulls.

## Run it locally

Needs Docker, [kind](https://kind.sigs.k8s.io), kubectl and Helm.

```bash
make kind-up      # kind cluster, build both images, install the chart with in-cluster Postgres, run helm test
make kind-open    # port-forward the web app to http://localhost:8080
make kind-down
```

Checks CI runs, locally:

```bash
make test         # API tests (set DATABASE_URL for the Postgres integration test) and CDK assertions
make validate     # render and schema-check every cluster/environment combination
make tf-validate  # terraform fmt + validate in Docker
```

## Deploy to AWS

Both paths create the same thing. Pick one per account.

**CDK**

```bash
cd infra/cdk && npm ci
npx cdk bootstrap
npx cdk deploy --all -c stage=nonprod -c adminCidrs=203.0.113.10/32 -c adminRoleArns=arn:aws:iam::<account>:role/<admin-role>
```

**Terraform**

```bash
cd infra/terraform/envs/ci      && terraform init -backend-config="bucket=<state-bucket>" && terraform apply
cd ../nonprod                   && terraform init -backend-config="bucket=<state-bucket>" && terraform apply
```

Then point Argo CD at the cluster's folder (both tools do this for you): `gitops/clusters/eks-nonprod/apps`. Set the ACM certificate ARN and host names in `gitops/clusters/eks-*/values/*.yaml`, and the `AWS_ROLE_ARN` repository variable (an output of the CI stack) so releases also push to ECR. Costs are in [`docs/cost.md`](docs/cost.md).

## Run the live demo on your own server

[`platform/live/bootstrap.sh`](platform/live/bootstrap.sh) puts the whole thing on one Ubuntu VPS that already runs other software: k3s without its own load balancer, NodePorts on 127.0.0.1 only, memory reserved for the host, and the host's nginx terminating TLS. [`uninstall.sh`](platform/live/uninstall.sh) removes it.

## Docs

- [Architecture](docs/architecture.md)
- Decisions: [GitOps with Argo CD](docs/adr/0001-gitops-with-argo-cd.md) · [CDK and Terraform](docs/adr/0002-cdk-and-terraform.md) · [EKS Auto Mode](docs/adr/0003-eks-auto-mode.md) · [Secrets](docs/adr/0004-secrets.md) · [Live demo on k3s](docs/adr/0005-live-demo-on-k3s.md)
- Runbooks: [Deploy and promote](docs/runbooks/deploy-and-promote.md) · [Roll back](docs/runbooks/rollback.md) · [Rotate a database password](docs/runbooks/rotate-database-password.md) · [Incident checklist](docs/runbooks/incident-checklist.md)
- [Environments](docs/environments.md) · [Costs](docs/cost.md)

## Contributing

Issues and pull requests are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md). Security reports: [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © Abdul Wahab Tanveer
