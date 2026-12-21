#!/usr/bin/env bash
# Renders every third-party chart an Argo CD Application installs (Traefik, Argo CD, Prometheus, Grafana,
# External Secrets...) at its pinned version, with the same value files Argo CD passes it, then validates
# the output. A values key a chart no longer accepts fails here, in CI, instead of as a failed sync on a
# cluster: Traefik 43 moving `service.type` to `service.spec.type` is the bug that prompted this.
# Used by CI and by `make validate`. Needs helm, yq (v4), kubeconform and git on PATH.
set -euo pipefail
shopt -s nullglob
cd "$(dirname "$0")/.."

K8S_VERSION="${K8S_VERSION:-1.35.0}"
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT
CRDS='https://raw.githubusercontent.com/datreeio/CRDs-catalog/main/{{.Group}}/{{.ResourceKind}}_{{.ResourceAPIVersion}}.json'
# Monitoring CRDs exist on every cluster that runs these charts, so templates guarded by them render too.
API_VERSIONS=(--api-versions monitoring.coreos.com/v1 --api-versions external-secrets.io/v1)
SELF_REPO="https://github.com/AbdulWahabTanveer/eks-gitops-platform.git"

rendered=0
for app in gitops/clusters/*/apps/*.yaml; do
  cluster="$(basename "$(dirname "$(dirname "$app")")")"
  # Works for both `source:` and `sources:`; only sources that name a chart are third-party charts.
  count="$(yq '[(.spec.sources // [.spec.source])[] | select(has("chart"))] | length' "$app")"
  for ((i = 0; i < count; i++)); do
    src="[(.spec.sources // [.spec.source])[] | select(has(\"chart\"))][$i]"
    repo="$(yq "$src.repoURL" "$app")"
    chart="$(yq "$src.chart" "$app")"
    version="$(yq "$src.targetRevision" "$app")"
    release="$(yq "$src.helm.releaseName // \"$chart\"" "$app")"
    namespace="$(yq '.spec.destination.namespace' "$app")"

    args=()
    # `$values/...` points into the repo the `ref: values` source names: usually this one, but an app
    # copied in from another demo (argo-rollouts) reads its values from that demo's repo, at its revision.
    root="."
    ref_repo="$(yq '[(.spec.sources // [])[] | select(.ref == "values")][0].repoURL // ""' "$app")"
    if [[ -n "$ref_repo" && "${ref_repo%.git}" != "${SELF_REPO%.git}" ]]; then
      ref_rev="$(yq '[(.spec.sources // [])[] | select(.ref == "values")][0].targetRevision // "HEAD"' "$app")"
      root="$OUT/refs/$(basename "${ref_repo%.git}")-$ref_rev"
      if [[ ! -d "$root" ]]; then
        git clone --quiet --depth 1 --branch "$ref_rev" "$ref_repo" "$root" \
          || { echo "::error file=$app::cannot fetch $ref_repo at $ref_rev"; exit 1; }
      fi
    fi
    while IFS= read -r file; do
      [[ -z "$file" ]] && continue
      path="$root/${file#\$values/}"
      [[ -f "$path" ]] || { echo "::error file=$app::value file $file does not exist in ${ref_repo:-this repo}"; exit 1; }
      args+=(-f "$path")
    done < <(yq "$src.helm.valueFiles[]" "$app")
    if [[ "$(yq "$src.helm | has(\"valuesObject\")" "$app")" == "true" ]]; then
      yq "$src.helm.valuesObject" "$app" > "$OUT/inline-$cluster-$release-object.yaml"
      args+=(-f "$OUT/inline-$cluster-$release-object.yaml")
    fi
    if [[ "$(yq "$src.helm | has(\"values\")" "$app")" == "true" ]]; then
      yq "$src.helm.values" "$app" > "$OUT/inline-$cluster-$release-string.yaml"
      args+=(-f "$OUT/inline-$cluster-$release-string.yaml")
    fi

    target="$OUT/$cluster-$release.yaml"
    if ! helm template "$release" "$chart" --repo "$repo" --version "$version" -n "$namespace" \
      --kube-version "$K8S_VERSION" "${API_VERSIONS[@]}" "${args[@]}" > "$target" 2> "$OUT/err"; then
      echo "::error file=$app::$chart $version does not render with these values"
      cat "$OUT/err"
      exit 1
    fi
    echo "rendered $cluster/$release ($chart $version): $(grep -c '^kind:' "$target") objects"
    rendered=$((rendered + 1))
  done
done

[[ "$rendered" -gt 0 ]] || { echo "no third-party charts found: is the apps layout still gitops/clusters/*/apps?"; exit 1; }

# Chart CRDs are large and their schemas are not all in the public catalog: unknown kinds are skipped, not failed.
kubeconform -strict -summary -kubernetes-version "$K8S_VERSION" \
  -schema-location default -schema-location "$CRDS" -ignore-missing-schemas \
  $(ls "$OUT"/*.yaml | grep -v '/inline-')
