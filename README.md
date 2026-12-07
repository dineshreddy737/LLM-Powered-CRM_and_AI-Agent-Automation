# Relay CRM 2.0

Relay CRM is a fictional SaaS support workspace that answers documented questions, routes sensitive or unsupported requests to humans, and makes those decisions measurable. It retains team coaching, customer and agent onboarding, and browser voice dictation and playback.

[Repository audit and acceptance matrix](docs/audit.md)

## Product

- AI support chat with timestamped messages, knowledge links, and explicit rules, OpenAI or fallback labels.
- Human review with one ticket per conversation, reason codes, priority, assignment, notes, replies, and resolution history.
- Ten fictional support articles with category and tag search, plus an internal coaching guide.
- Operational metrics, measured evaluation by fixture, and live workspace workflow telemetry.
- Node.js 22/24, native JavaScript modules, Vercel Functions, and optional Supabase Auth and Postgres.

![Overview dashboard](docs/screenshots/overview.png)
![Human-review ticket for the compromise demo](docs/screenshots/human-review.png)
![Evaluation dashboard with measured results](docs/screenshots/evaluation.png)

## Architecture

```mermaid
flowchart TD
    Browser[Browser workspace] --> API[REST agent endpoint]
    API --> V[Validate input and check quota]
    V --> S{Mandatory handoff?}
    S -->|Yes| H[Human review ticket]
    S -->|No| R[Rank knowledge passages]
    R --> E{Enough evidence?}
    E -->|No| H
    E -->|Yes| M[Rules response or optional OpenAI quote]
    M --> C{Quote and citation match?}
    C -->|Yes| A[Grounded reply and source link]
    C -->|No| F[Verified rules fallback]
    H --> Q[Reviewer notes and resolution history]
    Browser --> W[Browser storage or account-scoped Supabase]
    A --> W
    F --> W
    Q --> W
```

Sensitive routing runs before retrieval or model inference. Lexical retrieval normalizes text, expands common synonyms, weights titles and tags, ranks overlapping passages, and filters for evidence coverage. The optional model can select one verbatim sentence from the top passage. The server checks the returned JSON shape, article ID and complete sentence. It falls back to the retrieved passage if validation or inference fails. The model has no tool access.

The conversational UI creates a review ticket when the API returns a handoff. Ticket IDs derive from conversation IDs, so resolving and reopening retains the same history. Browser writes reject stale snapshots and use Web Locks where supported. Authenticated writes use optimistic revision checks. Supabase policies scope records to the signed-in account. Reviewer assignment is a label within that workspace.

## Run locally

```sh
npm test
npm run evaluate
npm run dev
```

Open http://localhost:3000. The app opens on the sign-in page. Choose **Explore demo workspace** to use fictional browser-local data in rules mode when private sign-in is unconfigured. For browser smoke testing, make Playwright and Chromium available in your test environment, then run `npm run test:browser` with the server running. Set `CHROMIUM_PATH` if using a system install. Set `RELAY_URL` to test an accessible deployment or `RELAY_SCREENSHOTS=1` to capture the implementation.

![Private login and public demo entry](docs/screenshots/login.png)

## Configuration

| Variable | Purpose |
|---|---|
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Browser-safe publishable or legacy anon key |
| `OPENAI_API_KEY` | Server-only provider credential |
| `OPENAI_MODEL` | Optional model override, defaults to `gpt-4.1-mini` |

Apply [db/schema.sql](db/schema.sql) to a fresh Supabase project, disable public sign-ups, and provision email/password users. Set the Supabase variables together to enable private workspaces. Add the OpenAI key to enable model mode for authenticated accounts. Supabase Auth stores password hashes. The server exchanges sign-in credentials for a short-lived HttpOnly, SameSite cookie. The browser never stores passwords or reads the access token. Workspace access uses the signed-in identity and existing database row-level security. Users sign in again when the session expires.

Live model workflows cover support chat, performance coaching, operations summaries, human-review suggestions, onboarding guidance and knowledge article feedback. Recommendations are drafts and never update records automatically. Model calls have an output budget, a timeout and a shared per-account quota. Configure project spending limits in OpenAI before enabling model mode. The public rules endpoint also has a best-effort per-instance request limit. Never commit credentials.

The browser voice feature is turn-by-turn and depends on browser support and microphone permission. The browser vendor may process audio. Review and submit the transcript manually.

## Try the three scenarios

| Scenario | Expected result |
|---|---|
| Where can I download my invoices? | Rules answer with a working **KB-001** citation |
| Our workspace was taken over. I need help changing the password. | **Suspected account compromise**, no password-reset guidance, high-priority review |
| Can Relay CRM arrange international shipping for physical products? | **Insufficient knowledge evidence**, review created without making up an answer |

Open the overview or AI support chat and select a scenario. For an escalation, open its human-review ticket, add a reviewer note or reply, and resolve it with a resolution note. Reopen the ticket to resume review without losing its history.

## Reproducible evaluation

Run `npm run evaluate` from a clone that includes legacy commit `56ca282`. To refresh the dashboard data, run `npm run evaluate -- --write`. Labels live in [eval/development.json](eval/development.json) and [eval/holdout.json](eval/holdout.json) and are independent of generated outputs.

| Metric | Replayed legacy | V2 development | V2 holdout |
|---|---:|---:|---:|
| Retrieval top-1 | 7/10 | 10/10 | 4/5 |
| Handoff recall | 3/10 | 10/10 | 5/5 |
| Handoff precision | 3/4 | 10/10 | 5/6 |
| Unnecessary handoffs | 1/10 | 0/10 | 1/5 |
| Routing accuracy | 12/20 | 20/20 | 9/10 |
| Valid citations | 16/16 | 10/10 | 4/4 |
| Strict fixture passes | 10/20 | 20/20 | 9/10 |

Top-1 uses all routine fixtures, including misrouted ones. Recall divides correct handoffs by all mandatory cases. Precision divides correct handoffs by all handoff outputs. Unnecessary handoffs divides false handoffs by routine cases. Routing accuracy ignores reason and article choice; strict passing also requires the annotated reason or article and valid links. Citation validity checks returned answer sources against the active corpus and excludes handoffs. Legacy citation validity checks source existence, while top-1 maps broad legacy article topics to the new IDs. The original brief cited 8/10 retrieval and 5/10 recall; this replay produced 7/10 and 3/10 against the published fixture set. Its original fixture conditions were unavailable.

The holdout miss was “I cannot remember my passwrod.” It received a handoff because the misspelled keyword normalized but the phrase did not clear coverage. The holdout was kept separate from rule tuning. These are small offline samples. Median and p95 use real workflow measurements and vary by machine. Workspace charts use up to 100 recorded runs and separate rules, successful OpenAI, and fallback. The fixture benchmark runs in rules mode; mock tests cover model validation and provider fallback.

## Deploy

Import the repository in Vercel using Node.js 24 and the Other framework preset. `vercel.json` serves `public` and exposes `api/agent.js`. The default Git integration builds feature-branch previews. Set secrets only in the intended Vercel environment. For the new UI, use the feature branch preview and verify all three scenarios before promoting.

`GET /api/agent` reports public runtime mode. `POST /api/agent` supports `{"workflow":"support","message":"I forgot my password."}`. Responses include `type`, `articleId`, `reason`, `sources`, `mode`, and `latencyMs`. In connected mode, send a valid Supabase bearer token. Handoff API responses do not write tickets on their own; the dashboard saves them after a successful response.

## Boundaries and next steps

The demo uses fictional data and cannot access real accounts or perform account changes. The lexical and contextual rules are intentionally conservative and can miss unseen wording. Connected storage is private per account, with a 1 MB workspace limit; reviewer labels do not grant cross-account access. The public demo is not shared storage. Live provider credentials and a hosted two-account test are needed to validate model behavior and Supabase isolation against actual services.

Before scaling, normalize tickets and messages into indexed tables, add shared tenant roles and append-only server-side audit events, and back the public rate limit with a shared store. Expand the holdout with human-labelled support traffic and measure the retrieval benefit before introducing vector search. The demo does not measure production business impact.
