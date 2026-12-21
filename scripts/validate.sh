#!/usr/bin/env bash
# Renders the chart for every cluster and environment Argo CD deploys, and validates every manifest
# (rendered output, Argo CD apps, cluster config) against Kubernetes and CRD schemas.
# Used by CI and by `make validate`. Needs helm and kubeconform on PATH.
set -euo pipefail
shopt -s nullglob
cd "$(dirname "$0")/.."

K8S_VERSION="${K8S_VERSION:-1.35.0}"
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT
CRDS='https://raw.githubusercontent.com/datreeio/CRDs-catalog/main/{{.Group}}/{{.ResourceKind}}_{{.ResourceAPIVersion}}.json'

helm lint charts/course-platform --strict -f gitops/envs/prod/values.yaml -f gitops/clusters/live/values/prod.yaml

for cluster_dir in gitops/clusters/*/; do
  cluster="$(basename "$cluster_dir")"
  for values in "$cluster_dir"values/*.yaml; do
    env="$(basename "$values" .yaml)"
    helm template course charts/course-platform -n "course-$env" \
      -f "gitops/envs/$env/values.yaml" -f "$values" > "$OUT/$cluster-$env.yaml"
    echo "rendered $cluster/$env: $(grep -c '^kind:' "$OUT/$cluster-$env.yaml") objects"
  done
done

# Some CRDs (Auto Mode's IngressClassParams) are not in the public catalog; those are skipped, not failed.
kubeconform -strict -summary -kubernetes-version "$K8S_VERSION" \
  -schema-location default -schema-location "$CRDS" -ignore-missing-schemas \
  "$OUT" gitops/clusters/*/apps gitops/clusters/live/root.yaml platform/eks/cluster-config

# Every image tag Argo CD would deploy must be set (CI replaces the bootstrap tag on the first release).
grep -h 'tag:' gitops/envs/*/values.yaml
