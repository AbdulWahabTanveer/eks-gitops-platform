# 1. GitOps with Argo CD

**Status:** accepted

## Context

The team needs to know what runs in each environment, change it safely, and undo a bad change quickly. Pipelines that run `kubectl apply` or `helm upgrade` need cluster credentials in CI, and leave no clear record of the cluster's intended state.

## Decision

Git is the source of truth and Argo CD applies it. Each cluster has one root Application (`gitops/clusters/<cluster>/apps`) that manages everything else, including Argo CD itself. Environments come from an ApplicationSet, so adding one is one list entry and one values file.

CI builds images and edits `gitops/envs/<env>/values.yaml`. Promotion to staging and prod is a pull request that copies the tag from the environment before it. Rolling back is reverting that pull request.

## Consequences

- No cluster credentials in CI; the audit trail is the Git history.
- Drift is corrected automatically (`selfHeal`), so manual `kubectl edit` changes do not survive. Emergency changes go through a PR as well, or by pausing auto-sync on that Application.
- Argo CD becomes critical infrastructure: it is installed with resource limits and manages its own version through Git.
- Flux would work equally well; Argo CD was chosen for its UI, which helps teams new to GitOps (and lets this demo be inspected read-only).
