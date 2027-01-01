# SureProd

[![App CI](https://github.com/Atom-Pch/SureProd/actions/workflows/app-ci.yml/badge.svg)](https://github.com/Atom-Pch/SureProd/actions/workflows/app-ci.yml)
[![Infra CI](https://github.com/Atom-Pch/SureProd/actions/workflows/infra-ci.yml/badge.svg)](https://github.com/Atom-Pch/SureProd/actions/workflows/infra-ci.yml)
[![K8s Validation](https://github.com/Atom-Pch/SureProd/actions/workflows/k8s-validate.yml/badge.svg)](https://github.com/Atom-Pch/SureProd/actions/workflows/k8s-validate.yml)

**SureProd** is an end-to-end **Zero-Trust DevSecOps** homelab and cloud reference architecture built on **AWS**, **K3s**, **OpenTofu**, **GitHub Actions**, **Argo CD**, **Kyverno (CEL)**, **Falco (modern eBPF)**, **External Secrets Operator**, and **Cloudflare Zero Trust** — engineered to run production-grade Kubernetes security controls under a strict **\$30/month AWS budget**.

Rather than focusing on application complexity, the workload is intentionally a minimal, hardened Go HTTP service (`stub-app`) so every engineering decision spotlights **supply-chain integrity, policy-as-code, zero-trust networking, keyless identity, GitOps delivery, runtime threat detection, and cloud FinOps**.

## Live Demo

- **Public App:** [https://sureprod.xyz](https://sureprod.xyz) *(HTML status UI in browsers; JSON via `curl` or `/api`, `/healthz`, `/readyz`, `/version`)*
- **Admin UIs (Zero-Trust SSO):** `https://argocd.sureprod.xyz` & `https://falco.sureprod.xyz` *(protected by Cloudflare Access)*

> **Availability Notice:** To stay comfortably under \$30/month, AWS EventBridge Scheduler automatically starts the production EC2 node at **09:00** and stops it at **18:00 (UTC+7)** daily. Outside those hours, a Cloudflare Worker at the edge serves a custom offline status page with a link back to this repo; GitOps changes merged at night automatically reconcile when the cluster boots at 09:00.

---

## Architecture Overview

```mermaid
flowchart LR
    subgraph Local["Local Dev (Windows + Multipass Ubuntu 24.04 x86_64)"]
        DevK3s["K3s + Argo CD + Kyverno + Falco eBPF"]
    end

    subgraph CI["GitHub Actions (Shift-Left CI/CD)"]
        AppCI["Gitleaks + Semgrep + Go Test\nBuild + Trivy + Syft SBOM\nKeyless Cosign Sign -> GHCR"]
        K8sCI["Kustomize + Kyverno CLI\n+ Trivy K8s Scan"]
        InfraCI["OpenTofu Validate + Trivy IaC\nKeyless AWS OIDC Plan / Apply"]
    end

    subgraph AWS["AWS us-east-2 (Zero Inbound Ports)"]
        SSM["AWS SSM Parameter Store\n& Session Manager"]
        Sched["EventBridge Scheduler\n09:00 Start / 18:00 Stop"]
        Trail["AWS CloudTrail\nManagement Audit Trail"]
        subgraph EC2["EC2 t3a.large (Ubuntu 24.04 x86_64, K3s)"]
            Argo["Argo CD GitOps"]
            Kyv["Kyverno v1.20 CEL\nValidating + ImageValidating"]
            Falco["Falco modern eBPF\n+ Falcosidekick UI"]
            ESO["External Secrets Operator\n(IMDSv2 IAM Role)"]
            App["stub-app\n(Distroless, Non-Root, RO Rootfs)"]
            CFD["cloudflared\n(Outbound Tunnel Only)"]
        end
    end

    subgraph Edge["Cloudflare Zero Trust Edge"]
        Public["https://sureprod.xyz\n(Worker Proxy + Offline Fallback)"]
        Access["argocd / falco.sureprod.xyz\n(Cloudflare Access SSO)"]
    end

    DevK3s -->|Git PR / Push| CI
    InfraCI -->|OIDC| AWS
    AppCI -->|Signed Digest| GHCR["GHCR + Sigstore Rekor"]
    Argo -->|Reconcile| App
    GHCR -->|Verify Signature| Kyv
    SSM -->|Sync SecureStrings| ESO
    ESO --> CFD
    Sched -->|Start / Stop| EC2
    CFD <-->|Outbound QUIC 7844| Edge
    Public --> App
    Access --> Argo
    Access --> Falco
```

---

## Defense-in-Depth Security Controls

| Layer | Control / Tooling | Implementation Highlights |
|---|---|---|
| **Shift-Left Code & Secrets** | Gitleaks, Semgrep, `go vet` / `go test -race` | Blocks leaked secrets and SAST findings (`p/golang`, `p/dockerfile`, `p/secrets`) on every PR before container build. |
| **Container & Supply Chain** | Multi-stage Go + Distroless Debian 13, Trivy, Syft, Cosign (Sigstore) | Static Go binary on `gcr.io/distroless/static-debian13:nonroot` (no shell/package manager). Trivy scans on PRs; `main` publishes to GHCR, signs immutable digests keyless via OIDC + Rekor, and attaches an SPDX JSON SBOM attestation. |
| **IaC & Manifest Gates** | OpenTofu, Trivy IaC, Kustomize, Kyverno CLI | Validates OpenTofu formatting/config, renders all Kustomize overlays, and evaluates Kyverno CEL policies in CI before merge. |
| **Admission Control** | Kyverno `v1.20.0` (`policies.kyverno.io/v1`) + PSA `restricted` | Native CEL `ValidatingPolicy` enforces `runAsNonRoot`, `readOnlyRootFilesystem`, `allowPrivilegeEscalation: false`, and `drop: [ALL]`. `ImageValidatingPolicy` cryptographically verifies Cosign keyless signatures against `app-ci.yml@refs/heads/main` and blocks unsigned images. |
| **Runtime Detection** | Falco (`modern_ebpf`) + Falcosidekick UI | Kernel-level eBPF syscall monitoring (zero kernel header builds) with custom `CRITICAL` rule alerting on `/etc/shadow` and Kubernetes service-account token reads. |
| **Zero-Trust Ingress & Access** | Cloudflare Tunnel, Cloudflare Access, AWS SSM Session Manager | EC2 Security Group has **zero inbound rules** (no SSH 22, no HTTP/HTTPS, no K8s API 6443) and scoped outbound egress. Admin shell uses keyless SSM Session Manager; internal UIs sit behind Cloudflare Access SSO. |
| **Keyless Identity & Secrets** | GitHub OIDC, AWS IAM, External Secrets Operator, AWS SSM Parameter Store | **Zero static AWS keys** anywhere. GitHub OIDC separates `plan` (repo branches only — fork PRs blocked) from `apply` (`main` only) pinned to immutable `@<id>` repo subjects. In-cluster ESO reads SSM `SecureString` secrets via IMDSv2 (`hop_limit = 2`) with `kms:Decrypt` conditioned on `kms:ViaService`. |
| **Cloud Audit & Guardrails** | AWS CloudTrail, AWS Budgets, OpenTofu S3 Native Locking | Free-tier multi-region CloudTrail with log file validation (30-day S3 retention), \$30/month AWS Budget alert (80% actual / 100% forecasted), and native S3 `.tflock` locking (`use_lockfile = true`). |
| **Network Segmentation** | Kubernetes `NetworkPolicy` | Default-deny ingress/egress in `stub-app` and `cloudflared`; `cloudflared` egress restricted strictly to CoreDNS, Cloudflare Edge (`7844`/`443`), `stub-app:8080`, `argocd:8080`, and `falco:2802`. |

---

## Dev / Prod Parity & GitOps Promotion

To avoid tool drift and enable offline/nighttime development while AWS prod is stopped, local development mirrors production across OS, architecture, kernel, and Kubernetes distribution:

- **Architecture & Kernel Parity:** Both local dev (Windows Hyper-V **Multipass** Ubuntu 24.04 x86_64 VM) and AWS prod (`t3a.large` Ubuntu 24.04 x86_64) run identical x86_64 binaries, real Linux kernels capable of running **Falco `modern_ebpf`**, and the exact same bootstrap scripts ([install-k3s.sh](scripts/install-k3s.sh) and [install-platform.sh](scripts/install-platform.sh)).
- **Kustomize Environment Separation:**
  - `k8s/apps/stub-app/base/` defines shared hardened manifests (`Namespace`, `Deployment`, `Service`, `NetworkPolicy`).
  - `k8s/apps/stub-app/overlays/dev/` sets `APP_ENV=dev`, exposes `NodePort: 30080` locally, and injects a non-sensitive mock secret.
  - `k8s/apps/stub-app/overlays/prod/` sets `APP_ENV=prod`, keeps `Service` as `ClusterIP` (reached only via `cloudflared`), and syncs runtime config from AWS SSM Parameter Store via `ExternalSecret`.
- **Automated Reconciliation:** Merging a change to `main` builds and signs the new image digest in GitHub Actions; **Argo CD** reconciles changes automatically (or immediately upon the 09:00 AM scheduled boot).

---

## Cost Engineering (<\$30/month on AWS)

Production runs in **`us-east-2`** on a scheduled **8 GiB RAM `t3a.large`** (plenty of headroom for K3s, Argo CD, Kyverno, Falco + Falcosidekick UI, ESO, and `cloudflared`):

| Resource | Configuration | Est. Monthly Cost |
|---|---|---|
| EC2 Compute (`t3a.large`) | 9 hrs/day (`09:00–18:00` daily, ~280 hrs/mo) | ~$21 |
| EBS Storage (`gp3`, encrypted) | 30 GiB root volume | ~$2 |
| Ephemeral Public IPv4 | Only billed while instance is running (no Elastic IP) | ~$1 |
| S3 State, CloudTrail, Budgets, EventBridge Scheduler, SSM Parameter Store (Standard), Cloudflare Tunnel & Access | Free tier / pennies | ~$0.5 |
| **Total** | | ~$25/mo daily |

**Budget killers intentionally avoided:** EKS control plane (\~$73/mo), NAT Gateway (\~$32/mo), ALB/NLB (\~$16–22/mo), idle Elastic IP (\~$3.65/mo), DynamoDB state lock table (replaced by OpenTofu native `use_lockfile = true`), and KMS CMKs (SSE-S3 + AWS-managed SSM key).

---

## Repository Structure

```text
SureProd/
├── .github/workflows/
│   ├── app-ci.yml                  # Gitleaks, Semgrep, Go tests, Trivy, Syft SBOM, Cosign -> GHCR
│   ├── infra-ci.yml                # OpenTofu fmt/validate, Trivy IaC scan, keyless OIDC plan
│   ├── infra-apply.yml             # Manual main-only OpenTofu apply / guarded destroy via OIDC
│   └── k8s-validate.yml            # Kustomize render, Kyverno CLI v1.20 check, Trivy K8s scan
├── app/
│   ├── Dockerfile                  # Multi-stage golang:1.27.4-alpine3.23 -> distroless/static-debian13:nonroot
│   ├── go.mod
│   ├── main.go                     # Hardened Go HTTP service (HTML UI + JSON /api, /healthz, /readyz, /version)
│   ├── main_test.go
│   └── templates/
│       └── index.html              # Embedded zero-JS online status UI
├── edge/
│   ├── worker.js                   # Cloudflare Worker proxy & 503 offline fallback page
│   └── wrangler.toml               # Worker config (sureprod.xyz -> origin.sureprod.xyz)
├── infra/
│   ├── bootstrap/                  # One-time: S3 state bucket, $25 AWS Budget, GitHub OIDC plan/apply roles
│   └── prod/                       # Single-subnet VPC, zero-inbound SG, t3a.large, EventBridge Scheduler, CloudTrail
├── k8s/
│   ├── apps/stub-app/
│   │   ├── base/                   # Restricted Namespace, hardened Deployment, Service, NetworkPolicy
│   │   └── overlays/
│   │       ├── dev/                # Multipass dev (NodePort 30080, mock secret)
│   │       └── prod/               # AWS prod (ClusterIP, ExternalSecret -> AWS SSM)
│   └── platform/
│       ├── argocd/                 # Argo CD Applications (Kyverno policies, ESO store, cloudflared, dev/prod app)
│       ├── cloudflared/            # Hardened Cloudflare Tunnel Deployment, ExternalSecret, NetworkPolicy
│       ├── external-secrets/       # ClusterSecretStore -> AWS SSM Parameter Store (IMDSv2)
│       ├── falco/                  # Falco modern_ebpf + Falcosidekick UI + custom threat rules
│       └── kyverno-policies/       # Kyverno v1.20 CEL ValidatingPolicy & ImageValidatingPolicy (Cosign)
└── scripts/
    ├── install-k3s.sh              # Pinned K3s v1.37.3+k3s1 bootstrap (Multipass & EC2 user_data)
    └── install-platform.sh         # Pinned Helm installs for Argo CD, Kyverno, Falco, ESO + Argo CD apps
```

---

## Pinned Versions

All core tools, Helm charts, container images, and IaC providers are pinned for supply-chain reproducibility:

- **Cluster & Runtime:** K3s `v1.37.3+k3s1`, Helm `v3.22.2`, Ubuntu `24.04 LTS`
- **Platform Charts:** Argo CD `10.20.12`, Kyverno `3.10.0` (App `v1.20.0`), Falco `9.2.2`, External Secrets Operator `2.15.0`
- **Containers & App:** Go `1.27.4` (`golang:1.27.4-alpine3.23`), `gcr.io/distroless/static-debian13:nonroot`, `cloudflare/cloudflared:2026.12.0`
- **IaC & CI Security:** OpenTofu `1.12.0` (`hashicorp/aws` `6.75.0`), Semgrep `1.189.0`, Gitleaks `v3.0.0`, Trivy `v0.36.0`, Syft `v0.24.4`, Cosign `v3.1.5`, Kyverno CLI `v1.20.0`

---

## Security Verification Demos

Each security layer is independently verifiable on both Multipass (`dev`) and EC2 (`prod`):

```bash
# 1. Verify Kyverno ImageValidatingPolicy blocks an unsigned (even non-root, RO-rootfs) image
kubectl run unsigned-test -n stub-app \
  --image=gcr.io/distroless/static-debian12:nonroot \
  --overrides='{"spec":{"securityContext":{"runAsNonRoot":true,"runAsUser":65532,"seccompProfile":{"type":"RuntimeDefault"}},"containers":[{"name":"unsigned-test","image":"gcr.io/distroless/static-debian12:nonroot","securityContext":{"allowPrivilegeEscalation":false,"readOnlyRootFilesystem":true,"capabilities":{"drop":["ALL"]}}}]}}'
# Result: denied by ImageValidatingPolicy "verify-cosign-signature"

# 2. Verify Falco modern eBPF detects sensitive file reads inside containers
kubectl run falco-test --image=alpine:3.21 -- sleep 300
kubectl wait --for=condition=Ready pod/falco-test --timeout=60s
kubectl exec falco-test -- cat /etc/shadow >/dev/null
kubectl logs -n falco -l app.kubernetes.io/name=falco --tail=20
kubectl delete pod falco-test
# Result: CRITICAL alert "SureProd Sensitive File Read in Container"

# 3. Verify zero-port production endpoint over Cloudflare Tunnel
curl -s https://sureprod.xyz/ | jq .
```
