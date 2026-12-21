# Deploy and promote

## Dev (automatic)

Merging to `main` with a change under `app/` runs `release.yml`:

1. Builds `course-platform-api` and `course-platform-web` once, tagged `1.0.<run>-<sha>`, with SBOM and provenance.
2. Pushes them to GHCR (and to ECR if the `AWS_ROLE_ARN` variable is set).
3. Commits the new tag to `gitops/envs/dev/values.yaml`.

Argo CD notices within a minute. Watch it at `https://argocd.demos.bitsaway.com/applications/argocd/course-dev`, or:

```bash
kubectl -n argocd get application course-dev -w
kubectl -n course-dev rollout status deploy/course-course-platform-api
```

## Staging and prod (pull request)

Actions → **promote** → Run workflow, choosing `from` and `to`. It opens a pull request that changes one line (the image tag) and lists the commits included. Review it, merge it, and Argo CD deploys it.

Check afterwards:

- The app banner shows the new version in that environment.
- Grafana "Course Platform: service health": error ratio and p95 latency flat across the deploy marker.
- `kubectl -n course-prod get pods` all Ready, no restarts.
