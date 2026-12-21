#!/usr/bin/env bash
# Stands up the live demo on one Ubuntu VPS that already runs other things (Docker apps behind nginx).
#
#   sudo DOMAIN=demos.example.com EMAIL=you@example.com ./platform/live/bootstrap.sh
#   (EMAIL is optional: without it the certificates are registered with no address for expiry notices.)
#
# What it does, and what it is careful not to touch:
#   - k3s with its own Traefik and ServiceLB off, so it never binds ports 80/443 (the host's nginx keeps them).
#   - kube-proxy NodePorts on 127.0.0.1 only; the host's nginx is the single way in, with TLS.
#   - kubelet reserves memory for everything else on the box, so the cluster is capped and the
#     kernel kills a pod before it kills a host process.
#   - Argo CD installed once with Helm; from then on Argo CD manages itself and everything else from Git.
#   - Database passwords are generated here, on the server, and never written to Git.
# Undo everything with platform/live/uninstall.sh.
set -euo pipefail

: "${DOMAIN:?set DOMAIN, e.g. demos.example.com}"
EMAIL="${EMAIL:-}"
K3S_VERSION="${K3S_VERSION:-v1.35.12+k3s1}"
HELM_VERSION="${HELM_VERSION:-v4.3.3}"
ARGOCD_CHART_VERSION="${ARGOCD_CHART_VERSION:-10.20.12}"
REPO_RAW="${REPO_RAW:-https://raw.githubusercontent.com/AbdulWahabTanveer/eks-gitops-platform/main}"
RESERVED_MEMORY="${RESERVED_MEMORY:-5Gi}"   # left for the host's own workloads
NODEPORT=30080
HOSTS=(course course-dev argocd grafana releases)
OWNER="${SUDO_USER:-root}"

log() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
[ "$(id -u)" -eq 0 ] || { echo "run with sudo"; exit 1; }

log "Preflight"
if ! command -v k3s >/dev/null && grep -q LISTEN <<<"$(ss -ltn "( sport = :$NODEPORT or sport = :6443 )")"; then
  echo "port $NODEPORT or 6443 is already in use"; exit 1
fi
for h in "${HOSTS[@]}"; do
  getent hosts "$h.$DOMAIN" >/dev/null || { echo "$h.$DOMAIN does not resolve yet; add the DNS record first"; exit 1; }
done
free -h | sed -n 2p

log "k3s $K3S_VERSION"
mkdir -p /etc/rancher/k3s
cat > /etc/rancher/k3s/config.yaml <<EOF
write-kubeconfig-mode: "0600"
disable: [traefik, servicelb]
secrets-encryption: true
kube-proxy-arg: ["nodeport-addresses=127.0.0.0/8"]
kubelet-arg:
  - "system-reserved=memory=${RESERVED_MEMORY},cpu=500m"
  - "eviction-hard=memory.available<300Mi,nodefs.available<10%"
  - "max-pods=60"
EOF
if ! command -v k3s >/dev/null || ! grep -q "${K3S_VERSION%%+*}" <<<"$(k3s --version)"; then
  curl -sfL https://get.k3s.io | INSTALL_K3S_VERSION="$K3S_VERSION" INSTALL_K3S_SKIP_START=false sh -
fi
until grep -q . <<<"$(k3s kubectl get node -o name 2>/dev/null)"; do sleep 2; done   # wait for the node to register
k3s kubectl wait --for=condition=Ready node --all --timeout=180s

# The API server and kubelet must not be reachable from the internet (they require client certs anyway).
# With ufw on, pods and services still need the host (a pod reaches the API server on the node's 6443),
# so their ranges are allowed first; ufw appends, so the denies that follow apply only to everyone else.
if command -v ufw >/dev/null && grep -q "Status: active" <<<"$(ufw status)"; then
  ufw allow from 10.42.0.0/16 to any comment "k3s pods" >/dev/null
  ufw allow from 10.43.0.0/16 to any comment "k3s services" >/dev/null
  ufw deny 6443/tcp >/dev/null; ufw deny 10250/tcp >/dev/null
else
  for p in 6443 10250; do
    rule=(INPUT -p tcp --dport "$p" ! -s 127.0.0.0/8 ! -i cni0 -j DROP)
    iptables -C "${rule[@]}" 2>/dev/null || iptables -I "${rule[@]}"
  done
fi

log "kubectl access for $OWNER"
home="$(getent passwd "$OWNER" | cut -d: -f6)"
install -d -m 700 -o "$OWNER" "$home/.kube"
install -m 600 -o "$OWNER" /etc/rancher/k3s/k3s.yaml "$home/.kube/config"
export KUBECONFIG=/etc/rancher/k3s/k3s.yaml

log "helm $HELM_VERSION"
if ! command -v helm >/dev/null || ! grep -q "$HELM_VERSION" <<<"$(helm version --short)"; then
  tmp="$(mktemp -d)"
  curl -fsSL "https://get.helm.sh/helm-${HELM_VERSION}-linux-amd64.tar.gz" | tar xz -C "$tmp"
  install -m 755 "$tmp/linux-amd64/helm" /usr/local/bin/helm; rm -rf "$tmp"
fi

log "Namespaces and database credentials (generated here, never in Git)"
for env in dev prod; do
  ns="course-$env"
  kubectl get ns "$ns" >/dev/null 2>&1 || kubectl create ns "$ns"
  if ! kubectl -n "$ns" get secret course-db >/dev/null 2>&1; then
    kubectl -n "$ns" create secret generic course-db \
      --from-literal=PGHOST=course-course-platform-postgres --from-literal=PGPORT=5432 \
      --from-literal=PGDATABASE=courses --from-literal=PGUSER=courses \
      --from-literal=PGPASSWORD="$(openssl rand -hex 24)"
  fi
done

log "Argo CD (once; Git manages it from here)"
curl -fsSL "$REPO_RAW/platform/live/argocd.yaml" -o /tmp/argocd-values.yaml
helm upgrade --install argocd argo-cd --repo https://argoproj.github.io/argo-helm --version "$ARGOCD_CHART_VERSION" \
  -n argocd --create-namespace -f /tmp/argocd-values.yaml --wait --timeout 10m
kubectl apply -f "$REPO_RAW/gitops/clusters/live/root.yaml"

log "nginx and TLS for ${HOSTS[*]/%/.$DOMAIN}"
site=/etc/nginx/sites-available/$DOMAIN
{
  echo "# Managed by eks-gitops-platform/platform/live/bootstrap.sh"
  # Defined once per nginx; skip it if another site on the host already has it.
  # shellcheck disable=SC2016  # the $ signs are literal nginx variables
  grep -rqsE 'map[[:space:]]+\$http_upgrade[[:space:]]+\$connection_upgrade' /etc/nginx --exclude="$DOMAIN" ||
    echo "map \$http_upgrade \$connection_upgrade { default upgrade; '' close; }"
  for h in "${HOSTS[@]}"; do cat <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $h.$DOMAIN;
    location / {
        proxy_pass http://127.0.0.1:$NODEPORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection \$connection_upgrade;
        proxy_read_timeout 300s;
        proxy_buffering off;
    }
}
EOF
  done
} > "$site"
ln -sf "$site" "/etc/nginx/sites-enabled/$DOMAIN"
# Never leave the host's nginx with a config it cannot load.
nginx -t || { rm -f "/etc/nginx/sites-enabled/$DOMAIN"; echo "nginx rejected the new site; removed it"; exit 1; }
systemctl reload nginx
domains=(); for h in "${HOSTS[@]}"; do domains+=(-d "$h.$DOMAIN"); done
if [ -n "$EMAIL" ]; then contact=(-m "$EMAIL"); else contact=(--register-unsafely-without-email); fi
certbot --nginx --non-interactive --agree-tos --redirect "${contact[@]}" --cert-name "course.$DOMAIN" "${domains[@]}"

log "Done. Argo CD is syncing everything from Git:"
kubectl -n argocd get applications 2>/dev/null || true
for h in "${HOSTS[@]}"; do echo "  https://$h.$DOMAIN"; done
