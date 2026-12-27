# eks-gitops-platform

[![ci](https://github.com/AbdulWahabTanveer/eks-gitops-platform/actions/workflows/ci.yml/badge.svg)](https://github.com/AbdulWahabTanveer/eks-gitops-platform/actions/workflows/ci.yml)
[![prod](https://argocd.demos.bitsaway.com/api/badge?name=course-prod&revision=true&showAppName=true)](https://argocd.demos.bitsaway.com/applications/argocd/course-prod)

A small course site (Next.js, a Node API, Postgres) and everything it takes to run it with GitOps: a Helm chart, Argo CD, GitHub Actions, and the AWS side in both CDK and Terraform. I built it as a reference implementation, not for a client.

It's running, and you can look around without logging in:

- the site in [prod](https://course.demos.bitsaway.com) and [dev](https://course-dev.demos.bitsaway.com). The bar at the top says which build and pod answered.
- [Argo CD](https://argocd.demos.bitsaway.com), read-only
- [Grafana](https://grafana.demos.bitsaway.com), read-only

What you see there is k3s on one server, not EKS. Two EKS clusters with databases and NAT gateways would cost me around a thousand dollars a month to sit idle. The chart, the Argo CD setup and the pipeline are the same ones; the AWS code in [`infra/`](infra) is tested in CI and isn't deployed anywhere.

## From a commit to prod

Merging a change under `app/` builds both images once and commits the new tag to [`gitops/envs/dev/values.yaml`](gitops/envs/dev/values.yaml). Argo CD sees the commit and updates dev within a minute or so.

For prod I run the **promote** workflow. It opens a pull request that changes one line, the image tag, and lists the commits that come with it. Merging deploys it and reverting it rolls back. The pipeline has no cluster credentials at any point.

Inside a deploy, sync waves set the order: secrets, then the migration job, then the new pods. If a migration fails, the sync stops there and the old version keeps serving. [`migrate-job.yaml`](charts/course-platform/templates/migrate-job.yaml) and [`api.yaml`](charts/course-platform/templates/api.yaml) are the two templates worth reading.

## Where things are

`gitops/clusters/<cluster>/apps` is what each cluster runs, including Argo CD itself. `gitops/envs` is what differs between dev, staging and prod. `platform/` has the values for the third-party charts, and [`platform/live/bootstrap.sh`](platform/live/bootstrap.sh) sets up the live server from nothing.

## Try it

With Docker, kind, kubectl and Helm:

```bash
make kind-up      # builds the images, installs the chart with Postgres, runs a smoke test
make kind-open    # http://localhost:8080
make kind-down
```

`make test validate tf-validate` runs most of what CI runs. `make validate` renders the chart for every cluster and also renders Traefik, Grafana and the rest at their pinned versions with my values. I added that after a Traefik upgrade renamed a setting and I found out from a failed sync.

For AWS, pick one tool per account:

```bash
cd infra/cdk && npm ci && npx cdk bootstrap
npx cdk deploy --all -c stage=nonprod -c adminCidrs=<your-ip>/32 -c adminRoleArns=<admin-role-arn>
```

```bash
cd infra/terraform/envs/nonprod    # and envs/ci for the registries
terraform init -backend-config="bucket=<state-bucket>" && terraform apply
```

Then fill in the certificate ARN and host names in `gitops/clusters/eks-*/values`, and set the `AWS_ROLE_ARN` repository variable if releases should also push to ECR.

## Not finished

- On EKS with CDK, the database password rotates every 30 days, but the pods only read it at start. Someone has to restart them, and that should be automatic before anyone relies on it.
- The API encrypts its RDS connection but doesn't verify the server certificate.
- Network policies cover incoming traffic only. Pods can still call out to anything.
- The live server is one node with an in-cluster Postgres and no backups. The data is throwaway.

More on the choices in [docs/decisions.md](docs/decisions.md). Runbooks: [roll back](docs/runbooks/rollback.md), [change a database password](docs/runbooks/rotate-database-password.md).

MIT licensed.
