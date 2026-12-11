<div align="center">

# Fulcrum

**AI SRE & Change-Aware Control Plane — powered by Google Gemini, Slack/Teams ChatOps, Composio MCP connectors, and human-approved GitHub remediation.**

### 🌐 Live UI Preview → **[fulcrum-sre.vercel.app](https://fulcrum-sre.vercel.app)** · 🗺️ **[Detailed Plan & Roadmap](PLAN.md)** · 🏆 **[Challenge Spec](CHALLENGE.md)**

[![Live Demo](https://img.shields.io/badge/demo-fulcrum--sre.vercel.app-6366f1?style=flat-square)](https://fulcrum-sre.vercel.app)
[![Model](https://img.shields.io/badge/Gemini-2.5%20Flash-4285F4?style=flat-square&logo=google&logoColor=white)](https://ai.google.dev/gemini-api/docs)
[![Backend](https://img.shields.io/badge/backend-Go-00ADD8?style=flat-square&logo=go&logoColor=white)](go.mod)
[![Frontend](https://img.shields.io/badge/frontend-React%20%2B%20Vite-61DAFB?style=flat-square&logo=react&logoColor=black)](ui/package.json)
[![License: Apache 2.0](https://img.shields.io/badge/license-Apache%202.0-blue.svg?style=flat-square)](LICENSE)

</div>

---

On-call engineers switch between dashboards, logs, traces, metrics, and runbooks while alert storms obscure the original fault. **Fulcrum** correlates failing services with recent deployments, Git diffs, metrics, and logs using **Google Gemini (`gemini-2.5-flash`)**, verifies every root-cause claim against real tool output, delivers interactive findings to **Slack** and **Microsoft Teams**, and keeps a **human explicitly in charge** of every system change and **GitHub Pull Request**.

---

## How Fulcrum Works

```mermaid
flowchart LR
    A["Incident Trigger<br/>Alertmanager · Grafana · Watchdog · API"] -->|"trigger policy"| B
    subgraph B["🔎 Gemini 2.5 Flash ReAct + Adversarial Verify"]
      direction TB
      W["What changed?<br/>deploys · config · Git diffs"]
      C["What's wrong?<br/>metrics · logs · container/pod status · network"]
    end
    B --> R["🎯 Verified Root Cause<br/>confidence · Traced/Total evidence"]
    R --> D["💬 ChatOps & Control Plane<br/>Slack Block Kit · Teams · Fulcrum Dashboard"]
    D -->|"explicit human Approve"| G["🛡️ Guarded Remediation & GitHub PR<br/>Dry-Run -> Execute -> Verify HTTP 200"]
    R -. curate .-> K[("📚 OKF Knowledge Base PR<br/>human-reviewed markdown")]
    K -. instant recall .-> B
```

1. **Incident arrives** — triggered from Alertmanager, Grafana, PagerDuty, an application health watchdog, or the Workbench UI (`POST /api/incidents/trigger`).
2. **Gemini investigates (`LoopInvestigator`)** — correlates Git/deployment changes (`what_changed`) with logs, metrics, pod/container state, and network drops inside `<untrusted_data>` boundaries with server-side secret redaction.
3. **Adversarial verification (`verifyFindings`)** — re-checks every claim against raw tool transcripts, computes an **Evidence Grounding** ratio (`Traced / Total`), separates verified evidence from open gaps, and downgrades unverified claims.
4. **ChatOps + Dashboard review** — posts interactive Block Kit cards to **Slack** (`Approve` / `Reject`, `👍/👎`, `🔕` silence, `@fulcrum` thread capture), Adaptive Cards to **Microsoft Teams**, and live SSE updates + Auto-Postmortems to the **Fulcrum Dashboard**.
5. **Human-gated remediation & GitHub PR** — proposed actions (`revert_pr`, `suspend`, `reconcile`) run a **Dry-Run Preview** first and execute **only after explicit human approval**, recording every decision in a SHA-256 hash-chained audit trail.
6. **Compounding Knowledge Base (OKF)** — novel verified findings open a threat-screened Knowledge Base PR (`threatcheck` + `kbvalidate`); once merged, recurring incidents hit **Instant Recall** in seconds at a fraction of the token cost.

---

## Key Features & Contributions

| Area | What Fulcrum Delivers | Source |
| :--- | :--- | :--- |
| **Control Plane UI** | Linear-inspired dark UI, animated pixel-grid **Lory** mascot, dual-row infinite logo marquee, 6-step Onboarding Wizard, Incident Workbench, Slack Block Kit mirror, OKF PR viewer, and Auto-Postmortem panel | [`ui/src/`](ui/src/) |
| **35 MCP Connectors + Composio v3.1** | Interactive connector catalog across Cloud (GCP, AWS, Azure), Monitoring (Prometheus, Grafana, Datadog, Sentry, Splunk, Elastic), Git (GitHub, GitLab), Incident & Chat (Slack, Teams, PagerDuty, OpsGenie, Jira) with Composio v3.1 OAuth | [`internal/uiapi/mcp.go`](internal/uiapi/mcp.go), [`internal/uiapi/composio.go`](internal/uiapi/composio.go) |
| **Gemini 2.5 Flash Engine** | Streaming `:streamGenerateContent?alt=sse` client, native `functionCall` / `functionResponse` loops, `thoughtSignature` preservation, and bounded HTTP `429` / `5xx` retries with backoff | [`internal/model/gemini/gemini.go`](internal/model/gemini/gemini.go), [`internal/model/clientcore/stream.go`](internal/model/clientcore/stream.go) |
| **Workbench REST + SSE API** | Live `/api/events` SSE streaming, `/api/incidents/trigger`, diagnosis confirm/correct/reject, action dry-run/approve/reject, Slack simulation & live webhook delivery, and KB PR merge/close | [`internal/uiapi/`](internal/uiapi/) |
| **Interactive Slack Bot Engine** | Block Kit renderer, `chat.postMessage` threaded replies, HMAC-verified `POST /slack/interactions`, and `app_mention` thread capture via `POST /slack/events` | [`internal/notify/slack.go`](internal/notify/slack.go), [`internal/slackcard/slackcard.go`](internal/slackcard/slackcard.go), [`internal/server/server.go`](internal/server/server.go) |
| **GitHub PR & Revert Clients** | Automated Knowledge Base PR creation (`OpenPR`) and **Draft Revert PR** generation (`RevertForge`) against GitHub & GitLab repositories | [`internal/forge/github/github.go`](internal/forge/github/github.go), [`internal/forge/github/revert.go`](internal/forge/github/revert.go) |
| **12-Scenario Eval & Baseline** | Reproducible fault-injection suite comparing Fulcrum + Gemini side-by-side against a single raw-log Gemini prompt baseline (accuracy, grounding ratio, latency, tokens, USD cost) | [`internal/uiapi/scenarios.go`](internal/uiapi/scenarios.go), [`internal/uiapi/eval_baseline.go`](internal/uiapi/eval_baseline.go) |

---

## Detailed Integration Plan

Fulcrum's full engineering plan for the **Docker E-Commerce Demo + Slack + Microsoft Teams + GitHub Local Fix** workflow is documented in **[`PLAN.md`](PLAN.md)**:

1. **Interactive Slack Bot on Workbench (`api.slack.com/apps`)** — Immediate live Block Kit delivery via `SLACK_WEBHOOK_URL`, upgrading to full Bot Token (`SLACK_BOT_TOKEN` + `SLACK_SIGNING_SECRET` + `SLACK_CHANNEL`) with `POST /slack/interactions` (`Approve`/`Reject`, `👍/👎`, `🔕`) and `POST /slack/events` (`@fulcrum` thread capture).
2. **Microsoft Teams Notifications** — Teams Workflow Adaptive Cards (`TEAMS_WEBHOOK_URL`) delivering severity, grounded root cause, and one-click links straight into the Fulcrum Dashboard for human dry-run and approval.
3. **Docker E-Commerce Fault-Injection Demo** — Multi-container local e-commerce stack (`storefront`, `checkout-api`, `postgres`/`redis`) with an HTTP health watchdog, read-only `docker_ps` / `docker_logs` / `docker_inspect` tools, and reproducible fault scripts triggering Slack + Teams alerts on downtime.
4. **GitHub PR Correlation for Local Fixes** — Wiring `GITHUB_TOKEN` + `GITHUB_REPO` into `LiveForge` so approving a fix both opens a real **GitHub Revert/Fix PR** and applies the revert locally (`git revert` + `docker compose up -d`) to restore HTTP `200`.

---

## Supported Integrations

| Category | Supported Platforms |
| :--- | :--- |
| **LLM** | Google Gemini (`gemini-2.5-flash`), Anthropic, OpenAI-compatible (vLLM, Ollama, OpenRouter) |
| **ChatOps & Notifiers** | Slack (Incoming Webhook & Interactive Bot), Microsoft Teams, Matrix, Generic JSON / Templated Webhooks |
| **Git & Forges** | GitHub (App & PAT PRs / Draft Revert PRs), GitLab, Flux, Argo CD |
| **Observability & Cloud** | Prometheus, VictoriaMetrics, VictoriaLogs, Loki, Elasticsearch, OpenSearch, Cilium Hubble, GCP Cloud Audit/Firewall, AWS CloudTrail/VPC Flow Logs, Kubernetes (`client-go`) |
| **Alerting & ITSM** | Alertmanager, Grafana Alerting, PagerDuty, OpsGenie, incident.io, Jira, Confluence, Linear |
| **Extensibility** | Built-in MCP client & server + Composio v3.1 managed OAuth |

---

## Quickstart (Run Locally)

### Prerequisites
- **Go 1.26+**
- **Node.js 20+ / npm 10+**
- Optional: `GEMINI_API_KEY` (enables live `gemini-2.5-flash`; without it, Fulcrum runs in deterministic `offline_replay` mode)
- Optional: `SLACK_WEBHOOK_URL` (delivers live Slack Block Kit cards to your channel)
- Optional: `COMPOSIO_API_KEY` (enables live Composio v3.1 OAuth flows in the Connectors page)

### Build & Start Workbench

**Windows (PowerShell):**
```powershell
# 1. Build the React UI bundle
cd ui
npm install
npm run build
cd ..

# 2. Build the Go binary
go build -o fulcrum.exe ./cmd/lore

# 3. Configure optional live keys (server-side memory only)
$env:GEMINI_API_KEY = "your-gemini-api-key"
$env:SLACK_WEBHOOK_URL = "https://hooks.slack.com/services/..." # optional

# 4. Launch Fulcrum Workbench on http://127.0.0.1:8080
.\fulcrum.exe workbench -addr 127.0.0.1:8080 -ui-dir ui/dist
```

**Linux / macOS:**
```bash
cd ui && npm install && npm run build && cd ..
go build -o fulcrum ./cmd/lore
export GEMINI_API_KEY="your-gemini-api-key"
./fulcrum workbench -addr 127.0.0.1:8080 -ui-dir ui/dist
```

Or use the helper scripts [`hack/workbench-demo.ps1`](hack/workbench-demo.ps1) / [`hack/workbench-demo.sh`](hack/workbench-demo.sh).

### Run Verification & Baseline Evaluation
```powershell
# Go backend tests (UI API, Gemini client, safety gates)
go test ./internal/uiapi/... ./internal/model/gemini/...

# 12-scenario comparison vs single-prompt Gemini baseline
.\hack\eval-compare.ps1          # Live Gemini if GEMINI_API_KEY is set
.\hack\eval-compare.ps1 -Offline # Deterministic offline replay
```

---

## Security & Safety Posture

- **Server-Side Credentials Only:** API keys and webhook URLs stay exclusively in Go server memory / environment variables—never bundled into `ui/dist` or exposed to the browser.
- **Secret Redaction & Prompt-Injection Defense:** Telemetry is scrubbed by [`internal/redact`](internal/redact/) and wrapped in `<untrusted_data>` tags before reaching Gemini; drafted KB entries are gated by [`internal/threatcheck`](internal/threatcheck/).
- **Fail-Closed Human Approval:** Diagnoses remain hypotheses until confirmed by an engineer, and remediations require explicit **Approve** after inspecting a **Dry-Run Preview**.

---

## License

[Apache-2.0](LICENSE)
