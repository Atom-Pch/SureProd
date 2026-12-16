#!/usr/bin/env bash
set -euo pipefail

# Shared K3s bootstrap script for Ubuntu 24.04 (both Multipass dev and AWS EC2 prod).
# Safe to run as EC2 user_data (root) or via `sudo ./scripts/install-k3s.sh`.

export DEBIAN_FRONTEND=noninteractive

# Pinned version (Dec 2026 latest stable, supported by Kyverno v1.20)
K3S_VERSION="v1.37.3+k3s1"

echo "==> Updating apt packages & installing prerequisites..."
apt-get update -y
apt-get install -y --no-install-recommends curl ca-certificates git jq

# On AWS EC2 Ubuntu AMIs, ensure SSM Agent is active for keyless Session Manager access.
if command -v snap >/dev/null 2>&1 && snap list amazon-ssm-agent >/dev/null 2>&1; then
  echo "==> Ensuring amazon-ssm-agent is running..."
  snap start --enable amazon-ssm-agent || true
fi

if ! command -v k3s >/dev/null 2>&1; then
  echo "==> Installing K3s ${K3S_VERSION} (Traefik disabled to save RAM; Cloudflare Tunnel handles prod ingress)..."
  curl -sfL https://get.k3s.io | INSTALL_K3S_VERSION="${K3S_VERSION}" INSTALL_K3S_EXEC="server --disable traefik" sh -
else
  echo "==> K3s already installed."
fi

echo "==> Waiting for K3s node to become Ready..."
for i in $(seq 1 30); do
  if /usr/local/bin/k3s kubectl get nodes 2>/dev/null | grep -q " Ready"; then
    echo "==> K3s node is Ready!"
    break
  fi
  sleep 5
done

if [[ ! -d /opt/sureprod ]]; then
  echo "==> Cloning SureProd repository to /opt/sureprod..."
  git clone --depth 1 https://github.com/Atom-Pch/SureProd.git /opt/sureprod
fi

echo "==> Bootstrap complete."
/usr/local/bin/k3s kubectl get nodes
