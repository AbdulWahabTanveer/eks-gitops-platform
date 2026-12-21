# Roll back

## The fast way: revert in Git

The release that broke things arrived through a commit that changed `gitops/envs/<env>/values.yaml`. Revert it:

```bash
git log --oneline -- gitops/envs/prod/values.yaml | head   # find "deploy(prod): 1.0.N-sha"
git revert <commit> && git push                            # or press "Revert" on the promotion PR
```

Argo CD rolls the Deployments back to the previous image, keeping capacity (`maxUnavailable: 0`). Expect 1 to 2 minutes.

## Faster, during an incident: Argo CD history

In the Argo CD UI, open the Application → History and Rollback → pick the last healthy revision. Argo CD pauses auto-sync when you do this, so **follow up with the Git revert** and re-enable auto-sync, or the next commit will roll forward again.

## If a database migration was involved

Migrations only add (new tables or nullable columns, backfills done in code), so the previous version keeps working against the new schema and rolling back the image is safe. A migration that drops or renames something ships in two releases: first stop using it, then remove it.

If a migration fails, the sync stops at wave 0 and the old pods keep serving. Read the Job's logs:

```bash
kubectl -n course-prod logs job/course-course-platform-migrate
```
