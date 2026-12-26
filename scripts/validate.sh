#!/usr/bin/env bash
# Renders our chart for every cluster and environment and checks everything against the schemas.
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

# Kinds with no schema in the public catalog are skipped.
kubeconform -strict -summary -kubernetes-version "$K8S_VERSION" \
  -schema-location default -schema-location "$CRDS" -ignore-missing-schemas \
  "$OUT" gitops/clusters/*/apps gitops/clusters/live/root.yaml platform/eks/cluster-config

# Fails if an environment has no tag at all.
grep -h 'tag:' gitops/envs/*/values.yaml
