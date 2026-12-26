#!/usr/bin/env bash
# Renders every third-party chart Argo CD installs, at its pinned version and with our value files.
# I wrote it after Traefik 43 moved `service.type` to `service.spec.type` and I only found out when the
# live sync failed. Needs helm, yq v4, kubeconform and git.
set -euo pipefail
shopt -s nullglob
cd "$(dirname "$0")/.."

K8S_VERSION="${K8S_VERSION:-1.35.0}"
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT
CRDS='https://raw.githubusercontent.com/datreeio/CRDs-catalog/main/{{.Group}}/{{.ResourceKind}}_{{.ResourceAPIVersion}}.json'
# So templates that check for these CRDs render too.
API_VERSIONS=(--api-versions monitoring.coreos.com/v1 --api-versions external-secrets.io/v1)
SELF_REPO="https://github.com/AbdulWahabTanveer/eks-gitops-platform.git"

rendered=0
for app in gitops/clusters/*/apps/*.yaml; do
  cluster="$(basename "$(dirname "$(dirname "$app")")")"
  count="$(yq '[(.spec.sources // [.spec.source])[] | select(has("chart"))] | length' "$app")"
  for ((i = 0; i < count; i++)); do
    src="[(.spec.sources // [.spec.source])[] | select(has(\"chart\"))][$i]"
    repo="$(yq "$src.repoURL" "$app")"
    chart="$(yq "$src.chart" "$app")"
    version="$(yq "$src.targetRevision" "$app")"
    release="$(yq "$src.helm.releaseName // \"$chart\"" "$app")"
    namespace="$(yq '.spec.destination.namespace' "$app")"

    args=()
    # `$values/` is usually this repo, but argo-rollouts reads its values from zero-downtime-releases.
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

# Not every CRD is in the public catalog, so kinds without a schema are skipped.
kubeconform -strict -summary -kubernetes-version "$K8S_VERSION" \
  -schema-location default -schema-location "$CRDS" -ignore-missing-schemas \
  $(ls "$OUT"/*.yaml | grep -v '/inline-')
