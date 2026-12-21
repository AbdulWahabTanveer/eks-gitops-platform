# Environments

| | dev | staging | prod |
|---|---|---|---|
| Updated by | every merge to main (release.yml) | promotion PR from dev | promotion PR from staging (from dev on the live demo) |
| Replicas | 1 | 2 | 2–6, HPA on CPU |
| Database (EKS) | RDS t4g.micro, single-AZ | RDS t4g.micro, single-AZ | RDS t4g.medium, Multi-AZ, deletion protection, 30-day backups |
| Cluster (EKS) | course-nonprod | course-nonprod | course-prod |
| Live demo | course-dev.demos.bitsaway.com | (EKS only) | course.demos.bitsaway.com |

Everything that differs is in `gitops/envs/<env>/values.yaml` (per environment) and `gitops/clusters/<cluster>/values/<env>.yaml` (per cluster). The chart is the same everywhere.
