# Fulcrum — Detailed Architecture & Integration Plan

**Fulcrum** (built on top of [`Smana/runlore`](https://github.com/Smana/runlore)) is an AI-powered SRE & Change-Aware Control Plane powered by **Google Gemini (`gemini-2.5-flash`)**. It cuts through alert storms by correlating failing workloads with Git/deployment diffs, verifying every claim against telemetry, notifying engineering teams on **Slack** and **Microsoft Teams**, and requiring explicit **human approval** before applying any remediation or opening a **GitHub Pull Request**.

- **Public Repository:** https://github.com/shree1071/fulcrum-sre (`feat/fulcrum-workbench-ui`)
- **Live UI Preview:** https://fulcrum-sre.vercel.app
- **Challenge Framing:** See [`CHALLENGE.md`](CHALLENGE.md)

---

## 1. End-to-End Target Architecture (Docker E-Commerce Demo + ChatOps + GitHub)

```text
+----------------------------------------------------------------------+
|  1. Docker Compose E-Commerce Target (Local Demo App)                |
|     storefront (UI) ---> checkout-api ---> postgres / redis          |
|     Fault injected (bad config commit, port mismatch, container stop)|
+----------------------------------+-----------------------------------+
                                   | HTTP 502 / container exit detected
                                   v
+----------------------------------------------------------------------+
|  2. Health Watchdog + Telemetry Collector                            |
|     Probes storefront /health & /checkout                            |
|     Collects `docker ps -a`, `docker logs --tail`, & `git diff`      |
|     POST /api/incidents/trigger  --->  Fulcrum Workbench (Go :8080)  |
+----------------------------------+-----------------------------------+
                                   |
                                   v
+----------------------------------------------------------------------+
|  3. Gemini 2.5 Flash ReAct + Adversarial Verify Loop                 |
|     - Calls tools (`what_changed`, logs, metrics, pod/container)     |
|     - Grounds claims against observed tool output (Traced / Total)   |
|     - Drafts OKF Knowledge Base PR & guarded remediation action      |
+-----------------+----------------------------------+-----------------+
                  |                                  |
                  v                                  v
   +------------------------------+   +-------------------------------+
   | 4A. Slack ChatOps            |   | 4B. Microsoft Teams           |
   | - Block Kit card in #incidents|  | - Adaptive Card via Workflow  |
   | - [Approve] [Reject]         |   | - Root cause + evidence links |
   | - 👍/👎 feedback & 🔕 silence|   | - [Open Fulcrum Dashboard]    |
   | - @Fulcrum thread capture    |   +---------------+---------------+
   +--------------+---------------+                   |
                  |                                   |
                  +-----------------+-----------------+
                                    | Human clicks Approve (Slack or UI)
                                    v
+----------------------------------------------------------------------+
|  5. Guarded Remediation + Real GitHub PR                             |
|     - Opens Draft/Fix PR on GitHub (`github.Client` / RevertForge)   |
|     - Applies fix locally (`git revert` + `docker compose up -d`)    |
|     - Verifies storefront returns HTTP 200 + updates KB & Audit Log  |
+----------------------------------------------------------------------+
```

---

## 2. What Is Already Implemented & Verified

| Layer | Status | Details & Key Files |
| :--- | :--- | :--- |
| **Gemini 2.5 Flash ReAct & Verify** | Working & Live-Tested | [`internal/model/gemini/gemini.go`](internal/model/gemini/gemini.go) streams `:streamGenerateContent?alt=sse` with function calling, `thoughtSignature` handling, secret redaction ([`internal/redact`](internal/redact/)), `<untrusted_data>` wrapping, and bounded HTTP `429`/`5xx` retries ([`internal/model/clientcore/stream.go`](internal/model/clientcore/stream.go)). |
| **Workbench REST + SSE API** | Working & Live-Tested | [`internal/uiapi/`](internal/uiapi/) serves `/api/state`, `/api/events` (SSE), `/api/incidents/trigger`, diagnosis review, dry-run previews, `/api/actions/{id}/approve`, `/api/prs/{number}/merge`, and 12-scenario baseline evaluation ([`internal/uiapi/eval_baseline.go`](internal/uiapi/eval_baseline.go)). |
| **React / Vite Control Plane UI** | Working & Deployed | [`ui/src/`](ui/src/) provides the landing showcase, Lory pixel-grid mascot, infinite connector marquee, 35-connector catalog + **Composio v3.1** OAuth wiring ([`internal/uiapi/composio.go`](internal/uiapi/composio.go)), 6-step Onboarding Wizard, Slack Block Kit mirror, OKF PR viewer, and Auto-Postmortem view. |
| **Slack Bot Engine (`lore serve`)** | Implemented | [`internal/notify/slack.go`](internal/notify/slack.go), [`internal/slackcard/slackcard.go`](internal/slackcard/slackcard.go), and [`internal/server/server.go`](internal/server/server.go) implement `chat.postMessage`, Block Kit cards, HMAC-verified `POST /slack/interactions` (`Approve`/`Reject`, `👍/👎`, `🔕`), and `POST /slack/events` (`app_mention` threads). |
| **Slack Webhook in `lore workbench`** | Working | [`internal/app/workbench.go`](internal/app/workbench.go) delivers live Slack Block Kit cards whenever `SLACK_WEBHOOK_URL` is configured. |
| **GitHub PR & Revert Clients** | Implemented | [`internal/forge/github/github.go`](internal/forge/github/github.go) and [`internal/forge/github/revert.go`](internal/forge/github/revert.go) open real KB PRs and Draft Revert PRs on GitHub; [`internal/uiapi/simforge.go`](internal/uiapi/simforge.go) supports forwarding to `LiveForge`. |
| **Templated Webhooks (Teams)** | Implemented (`lore serve`) | [`internal/notify/templated/templated.go`](internal/notify/templated/templated.go) renders Go templates over `notify.Payload` for Microsoft Teams, Discord, or custom HTTP webhooks. |

---

## 3. Detailed Implementation Roadmap (Next Milestones)

### Milestone 1 — Live Interactive Slack Bot in `lore workbench`
Currently full bot interactions (`/slack/interactions`, `/slack/events`) live in `lore serve`, while `lore workbench` only sends outbound webhooks via `SLACK_WEBHOOK_URL`.
- **Plan:**
  1. Create a Slack App at `api.slack.com/apps` with Bot Scopes `chat:write`, `app_mentions:read`, `channels:history`.
  2. Expose local port `8080` over HTTPS (`cloudflared tunnel --url http://127.0.0.1:8080` or `ngrok http 8080`) and configure:
     - **Interactivity Request URL:** `https://<tunnel>/slack/interactions`
     - **Event Subscriptions Request URL:** `https://<tunnel>/slack/events` (event: `app_mention`)
  3. Wire `SLACK_BOT_TOKEN`, `SLACK_CHANNEL`, `SLACK_SIGNING_SECRET`, and `SLACK_APPROVER_IDS` inside [`internal/app/workbench.go`](internal/app/workbench.go) so Slack button clicks (`Approve`/`Reject`/`👍`/`👎`/`🔕`) update the live Workbench state & SSE stream in real time.

### Milestone 2 — Microsoft Teams Live Notifications & Dashboard Link
- **Plan:**
  1. Create a Teams channel Workflow (*Post to a channel when a webhook request is received*) to obtain `TEAMS_WEBHOOK_URL`.
  2. Wire `TEAMS_WEBHOOK_URL` into `lore workbench` using an Adaptive Card payload summarizing severity, diagnosed root cause, grounded evidence citations, and an `Action.OpenUrl` button pointing directly to the incident in the Fulcrum Dashboard for human dry-run & approval.

### Milestone 3 — Docker E-Commerce Demo + Fault Injection + Watchdog
- **Plan:**
  1. Run a reproducible local multi-container e-commerce app (`storefront`, `checkout-api`, `postgres`/`redis`) via `docker compose`.
  2. Add a lightweight health-check watchdog that polls the storefront endpoint (e.g. `http://localhost:3000/checkout`), inspects `docker ps -a` and `docker logs --tail`, and triggers `POST /api/incidents/trigger` when the site returns HTTP `5xx` or connection failures.
  3. Add read-only `docker_ps`, `docker_logs`, and `docker_inspect` tools plus an approval-gated `docker_restart` / config-revert executor.
  4. Provide fault-injection scripts (`checkout-api` crash, broken port/env in `docker-compose.yml`, latency injection) showing detection -> Slack/Teams notification -> human approval -> automatic HTTP 200 recovery.

### Milestone 4 — GitHub PR Correlation for Local Docker Fixes
- **Plan:**
  1. Track the Docker e-commerce demo config in a public GitHub repository.
  2. Wire `GITHUB_TOKEN` + `GITHUB_REPO` into `LiveForge` in [`internal/app/workbench.go`](internal/app/workbench.go) + add a local `git_what_changed` diff tool.
  3. On human approval (from Slack or Dashboard), Fulcrum both:
     - Opens a **real GitHub Revert/Fix PR** via [`internal/forge/github`](internal/forge/github/), returning the clickable PR URL to Slack, Teams, and the Dashboard; and
     - Applies the approved revert locally (`git revert` + `docker compose up -d`) so the local Docker website recovers immediately.

---

## 4. Quickstart — Running Fulcrum Locally

### Prerequisites
- **Go 1.26+**, **Node.js 20+ / npm 10+**
- Optional: `GEMINI_API_KEY` (for live Gemini `2.5 Flash`; runs in deterministic `offline_replay` mode if unset)
- Optional: `SLACK_WEBHOOK_URL` (for live Slack channel delivery)

### Build & Run
```powershell
# 1. Build the React UI
cd ui
npm install
npm run build
cd ..

# 2. Build the Go binary
go build -o lore.exe ./cmd/lore

# 3. Launch Fulcrum Workbench (live Gemini + Slack webhook if env vars are set)
$env:GEMINI_API_KEY = "your-gemini-api-key"
$env:SLACK_WEBHOOK_URL = "https://hooks.slack.com/services/..." # optional
.\lore.exe workbench -addr 127.0.0.1:8080 -ui-dir ui/dist
```

Open **http://127.0.0.1:8080** in your browser.
