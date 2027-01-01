// Cloudflare Worker edge proxy & offline fallback for https://sureprod.xyz
// Proxies live traffic to the Cloudflare Tunnel origin (origin.sureprod.xyz)
// and serves a styled 503 offline page (or JSON for CLI clients) when EC2 is sleeping.

const DEFAULT_ORIGIN_HOST = "origin.sureprod.xyz";
const REPO_URL = "https://github.com/Atom-Pch/SureProd";
const SCHEDULE = "09:00 - 18:00 UTC+7";
const ORIGIN_TIMEOUT_MS = 4000;

const OFFLINE_STATUSES = new Set([502, 503, 521, 522, 523, 524, 530]);

const OFFLINE_PAYLOAD = {
  app: "sureprod-stub",
  status: "offline",
  message: `This demo is currently down. Check back again during ${SCHEDULE}.`,
  schedule: SCHEDULE,
  repo: REPO_URL,
};

const OFFLINE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>SureProd — Zero-Trust AWS &amp; Kubernetes DevSecOps Demo</title>
  <meta name="description" content="End-to-end Zero-Trust DevSecOps lab on AWS K3s with OpenTofu, GitHub Actions, Cosign keyless signing, Kyverno CEL, Falco eBPF, External Secrets, and Cloudflare Zero Trust.">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="SureProd">
  <meta property="og:url" content="https://sureprod.xyz/">
  <meta property="og:title" content="SureProd — Zero-Trust AWS &amp; Kubernetes DevSecOps Demo">
  <meta property="og:description" content="End-to-end Zero-Trust DevSecOps lab on AWS K3s with OpenTofu, GitHub Actions, Cosign keyless signing, Kyverno CEL, Falco eBPF, External Secrets, and Cloudflare Zero Trust.">
  <meta name="twitter:card" content="summary">
  <meta name="twitter:title" content="SureProd — Zero-Trust AWS &amp; Kubernetes DevSecOps Demo">
  <meta name="twitter:description" content="End-to-end Zero-Trust DevSecOps lab on AWS K3s with OpenTofu, Cosign, Kyverno CEL, Falco eBPF, and Cloudflare Zero Trust.">
  <style>
    :root {
      --bg: #0b1020;
      --surface: #121a2f;
      --surface-2: #0e1526;
      --border: #23304f;
      --text: #e6edf7;
      --muted: #93a4c3;
      --amber: #f59e0b;
      --amber-bg: rgba(245, 158, 11, 0.14);
      --blue: #60a5fa;
      --blue-bg: rgba(96, 165, 250, 0.14);
      --json-key: #7dd3fc;
      --json-str: #fcd34d;
      --json-punct: #64748b;
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    body {
      min-height: 100vh;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      background:
        radial-gradient(circle at 15% 15%, rgba(245, 158, 11, 0.10), transparent 40%),
        radial-gradient(circle at 85% 10%, rgba(96, 165, 250, 0.10), transparent 45%),
        var(--bg);
      color: var(--text);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px 16px;
      line-height: 1.5;
    }

    .card {
      width: 100%;
      max-width: 720px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 28px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
    }

    .header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 20px;
      border-bottom: 1px solid var(--border);
    }

    .brand {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .brand h1 {
      font-size: 1.5rem;
      font-weight: 700;
      letter-spacing: -0.02em;
    }

    .brand p {
      font-size: 0.9rem;
      color: var(--muted);
    }

    .badges {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .badge {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 5px 12px;
      border-radius: 999px;
      font-size: 0.78rem;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }

    .badge-offline {
      background: var(--amber-bg);
      color: var(--amber);
      border: 1px solid rgba(245, 11, 11, 0.35);
    }

    .badge-env-prod {
      background: var(--blue-bg);
      color: var(--blue);
      border: 1px solid rgba(96, 165, 250, 0.35);
    }

    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--amber);
      box-shadow: 0 0 0 3px rgba(245, 158, 11, 0.25);
    }

    .notice {
      margin: 20px 0;
      background: var(--surface-2);
      border: 1px solid var(--border);
      border-left: 3px solid var(--amber);
      border-radius: 10px;
      padding: 16px 18px;
    }

    .notice h2 {
      font-size: 1.05rem;
      font-weight: 600;
      margin-bottom: 6px;
    }

    .notice p {
      font-size: 0.92rem;
      color: var(--muted);
    }

    .notice strong {
      color: var(--text);
    }

    .json-panel {
      background: var(--surface-2);
      border: 1px solid var(--border);
      border-radius: 12px;
      overflow: hidden;
    }

    .json-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 14px;
      border-bottom: 1px solid var(--border);
      font-size: 0.78rem;
      color: var(--muted);
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }

    pre.json {
      padding: 16px;
      overflow-x: auto;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 0.88rem;
      line-height: 1.65;
    }

    .p { color: var(--json-punct); }
    .k { color: var(--json-key); }
    .s { color: var(--json-str); }

    .pills {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 20px;
    }

    .pill {
      font-size: 0.75rem;
      color: var(--muted);
      background: var(--surface-2);
      border: 1px solid var(--border);
      border-radius: 999px;
      padding: 4px 10px;
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-top: 22px;
      padding-top: 18px;
      border-top: 1px solid var(--border);
    }

    .hint {
      font-size: 0.84rem;
      color: var(--muted);
    }

    .repo-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 9px 16px;
      border-radius: 8px;
      background: var(--blue-bg);
      color: var(--blue);
      border: 1px solid rgba(96, 165, 250, 0.35);
      text-decoration: none;
      font-size: 0.88rem;
      font-weight: 600;
    }

    .repo-btn:hover {
      background: rgba(96, 165, 250, 0.22);
    }

    .footer {
      margin-top: 16px;
      font-size: 0.78rem;
      color: var(--muted);
      text-align: center;
    }
  </style>
</head>
<body>
  <main class="card">
    <header class="header">
      <div class="brand">
        <h1>SureProd</h1>
        <p>Zero-Trust AWS &amp; Kubernetes DevSecOps Demo</p>
      </div>
      <div class="badges">
        <span class="badge badge-offline"><span class="dot"></span>Offline</span>
        <span class="badge badge-env-prod">env: prod</span>
      </div>
    </header>

    <section class="notice" aria-label="Offline schedule notice">
      <h2>This demo is currently down.</h2>
      <p>
        Check back again during <strong>09:00 &ndash; 18:00 UTC+7</strong>.
        To stay under a $30/month AWS budget, EventBridge Scheduler automatically stops the K3s EC2 node overnight.
        Meanwhile, you can explore the full infrastructure, CI/CD pipelines, and security policies on GitHub.
      </p>
    </section>

    <section class="json-panel" aria-label="Offline status payload">
      <div class="json-header">
        <span>503 Service Unavailable &middot; Cloudflare Edge Fallback</span>
      </div>
      <pre class="json"><span class="p">{</span>
  <span class="k">"app"</span><span class="p">:</span> <span class="s">"sureprod-stub"</span><span class="p">,</span>
  <span class="k">"status"</span><span class="p">:</span> <span class="s">"offline"</span><span class="p">,</span>
  <span class="k">"schedule"</span><span class="p">:</span> <span class="s">"${SCHEDULE}"</span><span class="p">,</span>
  <span class="k">"repo"</span><span class="p">:</span> <span class="s">"${REPO_URL}"</span>
<span class="p">}</span></pre>
    </section>

    <div class="pills" aria-label="Architecture highlights">
      <span class="pill">AWS EC2 K3s (Scheduled)</span>
      <span class="pill">Zero Inbound Ports</span>
      <span class="pill">Kyverno v1.20 CEL</span>
      <span class="pill">Cosign Keyless + Rekor</span>
      <span class="pill">Falco modern eBPF</span>
      <span class="pill">Cloudflare Edge Fallback</span>
    </div>

    <div class="actions">
      <span class="hint">Want to inspect the architecture right now?</span>
      <a class="repo-btn" href="${REPO_URL}" target="_blank" rel="noopener noreferrer">Check out the GitHub Repo &rarr;</a>
    </div>

    <p class="footer">Served from the Cloudflare Edge while the AWS K3s node is powered off.</p>
  </main>
</body>
</html>`;

const PREVIEW_BOTS = [
  "linkedinbot",
  "slackbot",
  "discordbot",
  "twitterbot",
  "facebookexternalhit",
  "whatsapp",
  "telegrambot",
];

function isPreviewBot(request) {
  const ua = (request.headers.get("User-Agent") || "").toLowerCase();
  return PREVIEW_BOTS.some((bot) => ua.includes(bot));
}

function wantsHTML(request, url) {
  if (url.searchParams.get("format") === "json") {
    return false;
  }
  const accept = request.headers.get("Accept") || "";
  return accept.includes("text/html") || isPreviewBot(request);
}

function offlineResponse(request, url) {
  if (wantsHTML(request, url)) {
    // Link-preview crawlers (e.g., LinkedInBot) refuse to render previews on 5xx,
    // so return 200 with Open Graph tags to preview bots while keeping 503 for browsers.
    const status = isPreviewBot(request) ? 200 : 503;
    return new Response(OFFLINE_HTML, {
      status,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
      },
    });
  }

  return new Response(JSON.stringify(OFFLINE_PAYLOAD, null, 2) + "\n", {
    status: 503,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export default {
  async fetch(request, env) {
    const incomingUrl = new URL(request.url);
    const originHost = (env && env.ORIGIN_HOST) || DEFAULT_ORIGIN_HOST;

    const originUrl = new URL(request.url);
    originUrl.hostname = originHost;

    const originHeaders = new Headers(request.headers);
    originHeaders.set("X-Forwarded-Host", incomingUrl.hostname);

    const originRequest = new Request(originUrl.toString(), {
      method: request.method,
      headers: originHeaders,
      body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
      redirect: "manual",
      signal: AbortSignal.timeout(ORIGIN_TIMEOUT_MS),
    });

    try {
      const response = await fetch(originRequest);
      if (OFFLINE_STATUSES.has(response.status)) {
        return offlineResponse(request, incomingUrl);
      }
      return response;
    } catch {
      return offlineResponse(request, incomingUrl);
    }
  },
};
