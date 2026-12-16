#!/usr/bin/env bash
set -euo pipefail

# Installs the SureProd DevSecOps platform (Argo CD, Kyverno, Falco modern eBPF)
# onto a single-node K3s cluster (Multipass dev or AWS EC2 prod).
# Usage: ./scripts/install-platform.sh [dev|prod]

ENV_NAME="${1:-dev}"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# Pinned platform versions (Dec 2026 — latest or latest-1)
HELM_VERSION="v3.22.2"
ARGOCD_CHART_VERSION="10.20.12"
KYVERNO_CHART_VERSION="3.10.0"   # App v1.20.0 (matches CI Kyverno CLI)
FALCO_CHART_VERSION="9.2.2"
ESO_CHART_VERSION="2.15.0"

export KUBECONFIG="${KUBECONFIG:-/etc/rancher/k3s/k3s.yaml}"

if ! command -v kubectl >/dev/null 2>&1; then
  echo "ERROR: kubectl not found. Install K3s first." >&2
  exit 1
fi

if ! command -v helm >/dev/null 2>&1; then
  echo "==> Installing Helm ${HELM_VERSION}..."
  curl -fsSL https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-3 | DESIRED_VERSION="${HELM_VERSION}" bash
fi

echo "==> Adding Helm repositories..."
helm repo add argo https://argoproj.github.io/argo-helm >/dev/null
helm repo add kyverno https://kyverno.github.io/kyverno/ >/dev/null
helm repo add falcosecurity https://falcosecurity.github.io/charts >/dev/null
if [[ "${ENV_NAME}" == "prod" ]]; then
  helm repo add external-secrets https://charts.external-secrets.io >/dev/null
fi
helm repo update >/dev/null

echo "==> Installing Argo CD (chart ${ARGOCD_CHART_VERSION}, minimal footprint)..."
helm upgrade --install argocd argo/argo-cd \
  --version "${ARGOCD_CHART_VERSION}" \
  --namespace argocd --create-namespace \
  --set configs.params."server\.insecure"=true \
  --set dex.enabled=false \
  --set notifications.enabled=false \
  --set applicationSet.enabled=false \
  --set redis.resources.requests.memory=64Mi \
  --set server.resources.requests.memory=128Mi \
  --set controller.resources.requests.memory=256Mi \
  --set repoServer.resources.requests.memory=128Mi \
  --wait --timeout 5m

echo "==> Installing Kyverno (chart ${KYVERNO_CHART_VERSION}, single-node profile)..."
helm upgrade --install kyverno kyverno/kyverno \
  --version "${KYVERNO_CHART_VERSION}" \
  --namespace kyverno --create-namespace \
  --set admissionController.replicas=1 \
  --set backgroundController.replicas=1 \
  --set cleanupController.replicas=1 \
  --set reportsController.replicas=1 \
  --wait --timeout 5m

echo "==> Installing Falco (chart ${FALCO_CHART_VERSION}, modern eBPF + Falcosidekick UI)..."
helm upgrade --install falco falcosecurity/falco \
  --version "${FALCO_CHART_VERSION}" \
  --namespace falco --create-namespace \
  -f "${REPO_ROOT}/k8s/platform/falco/values.yaml" \
  --wait --timeout 5m

if [[ "${ENV_NAME}" == "prod" ]]; then
  echo "==> Installing External Secrets Operator (chart ${ESO_CHART_VERSION}, AWS SSM Parameter Store)..."
  helm upgrade --install external-secrets external-secrets/external-secrets \
    --version "${ESO_CHART_VERSION}" \
    --namespace external-secrets --create-namespace \
    --set installCRDs=true \
    --set resources.requests.cpu=50m \
    --set resources.requests.memory=128Mi \
    --set webhook.resources.requests.cpu=50m \
    --set webhook.resources.requests.memory=128Mi \
    --set certController.resources.requests.cpu=50m \
    --set certController.resources.requests.memory=128Mi \
    --wait --timeout 5m
fi

echo "==> Bootstrapping Argo CD Applications (${ENV_NAME})..."
kubectl apply -f "${REPO_ROOT}/k8s/platform/argocd/app-kyverno-policies.yaml"
if [[ "${ENV_NAME}" == "prod" ]]; then
  kubectl apply -f "${REPO_ROOT}/k8s/platform/argocd/app-external-secrets-store.yaml"
  kubectl apply -f "${REPO_ROOT}/k8s/platform/argocd/app-cloudflared.yaml"
fi
if [[ -f "${REPO_ROOT}/k8s/platform/argocd/app-stub-app-${ENV_NAME}.yaml" ]]; then
  kubectl apply -f "${REPO_ROOT}/k8s/platform/argocd/app-stub-app-${ENV_NAME}.yaml"
else
  echo "NOTE: k8s/platform/argocd/app-stub-app-${ENV_NAME}.yaml not found yet; skipping."
fi

echo ""
echo "==> Platform install complete!"
echo "Argo CD initial admin password:"
kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath="{.data.password}" | base64 -d
echo ""
