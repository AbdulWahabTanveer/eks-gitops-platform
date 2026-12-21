#!/usr/bin/env bash
# Removes everything bootstrap.sh added: the nginx site and its certificates, the firewall rules, and k3s.
#   sudo DOMAIN=demos.example.com ./platform/live/uninstall.sh
set -euo pipefail
: "${DOMAIN:?set DOMAIN}"
[ "$(id -u)" -eq 0 ] || { echo "run with sudo"; exit 1; }

rm -f "/etc/nginx/sites-enabled/$DOMAIN" "/etc/nginx/sites-available/$DOMAIN"
nginx -t && systemctl reload nginx
certbot delete --non-interactive --cert-name "course.$DOMAIN" 2>/dev/null || true

for p in 6443 10250; do iptables -D INPUT -p tcp --dport "$p" ! -s 127.0.0.0/8 ! -i cni0 -j DROP 2>/dev/null || true; done
if command -v ufw >/dev/null && grep -q "Status: active" <<<"$(ufw status)"; then ufw delete deny 6443/tcp || true; ufw delete deny 10250/tcp || true
  ufw delete allow from 10.42.0.0/16 to any || true; ufw delete allow from 10.43.0.0/16 to any || true; fi

[ -x /usr/local/bin/k3s-uninstall.sh ] && /usr/local/bin/k3s-uninstall.sh
echo "Removed. Docker, nginx and everything else on the host are untouched."
