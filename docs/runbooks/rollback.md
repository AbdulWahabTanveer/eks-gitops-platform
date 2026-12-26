# Errors are up, or a release went bad

Check whether it started with a deploy: Argo CD, the environment's application, History. If it did, roll back first and look for the cause afterwards.

```bash
git log --oneline -5 -- gitops/envs/prod/values.yaml     # "deploy(prod): 1.0.N-sha"
git revert <commit> && git push                          # or Revert on the promotion PR
```

Argo CD brings the old pods back without dropping capacity.

Don't use Rollback in the Argo CD UI. It needs auto-sync off, and the ApplicationSet that owns these applications turns it back on, so the bad version returns.

Rolling back is safe across migrations as long as they only add things. A migration that drops or renames a column needs two releases: stop using it, then remove it.

## A migration failed

The sync is stuck and the old pods are serving, so there's time.

```bash
kubectl -n course-prod logs job/course-course-platform-migrate
```

## It wasn't a deploy

```bash
kubectl -n course-prod get pods,hpa
kubectl -n course-prod describe pod <pod>       # OOMKilled, failed probes
kubectl -n course-prod logs deploy/course-course-platform-api | jq 'select(.level=="error")'
```

Pods that are running but not ready usually can't reach Postgres: `/readyz` runs a query and `/healthz` doesn't. On EKS with CDK, check whether the [password just rotated](rotate-database-password.md).

Grafana's "Course Platform: service health" shows which route is failing.
