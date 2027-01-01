// Cloudflare Worker edge proxy & offline fallback for https://sureprod.xyz
// Proxies live traffic to the Cloudflare Tunnel origin (origin.sureprod.xyz)
// and serves a styled 503 offline page (or JSON for CLI clients) when EC2 is sleeping.

const DEFAULT_ORIGIN_HOST = "origin.sureprod.xyz";
const REPO_URL = "https://github.com/Atom-Pch/SureProd";
const SCHEDULE = "09:00 - 18:00 UTC+7";
const ORIGIN_TIMEOUT_MS = 4000;

const OFFLINE_STATUSES = new Set([502, 503, 521, 522, 523, 524, 530]);

const FAVICON_PNG_B64 =
  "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";

const FAVICON_ICO_B64 =
  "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";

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
  <link rel="icon" type="image/png" sizes="64x64" href="/favicon.png">
  <link rel="icon" type="image/x-icon" href="/favicon.ico">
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
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; frame-ancestors 'none'",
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

function decodeBase64(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function faviconResponse(b64, contentType) {
  return new Response(decodeBase64(b64), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export default {
  async fetch(request, env) {
    const incomingUrl = new URL(request.url);

    // Serve favicons directly from the Cloudflare Edge 24/7 (even when EC2 is sleeping).
    if (incomingUrl.pathname === "/favicon.png") {
      return faviconResponse(FAVICON_PNG_B64, "image/png");
    }
    if (incomingUrl.pathname === "/favicon.ico") {
      return faviconResponse(FAVICON_ICO_B64, "image/x-icon");
    }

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
