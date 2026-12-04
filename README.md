# Relay CRM

Relay CRM is a Vercel-ready reference implementation of a support operations workspace. It covers conversational support, manager-reviewed coaching, onboarding, knowledge management, and AI workflow evaluation.

## Run locally

Use Node.js 22 or 24. There are no npm dependencies.

```sh
npm test
npm run dev
```

Open http://localhost:3000. The default demo uses fictional data, browser-local storage, keyword retrieval, and deterministic responses. Use workspace settings on Vercel or a local `.env` to configure connected mode. Copy `.env.example` for the variable names.

## Architecture and implementation sequence

1. **Build the CRM records and workflows.** The dashboard manages contact-linked conversations, team metrics, client and agent checklists, and knowledge articles. The inbox supports replying as staff to escalated conversations, resolving them and reopening them. Replies are recorded in the dashboard. External delivery integrations can call the REST workflow after authenticating and manage their own transport.
2. **Configure identity and persistence.** Run [db/schema.sql](db/schema.sql) once on a fresh Supabase project. Disable public sign-ups and provision email/password users in Supabase Auth. Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` locally or in Vercel. Use the Supabase publishable or legacy anon key. Each user gets a private workspace with row-level access policies. Writes use a revision check to prevent overwriting concurrent edits. Each workspace stores up to 1 MB of records. The implementation uses one workspace per account.
3. **Add retrieval-augmented generation.** The REST endpoint chunks workspace articles into overlapping passages, ranks them with keyword and synonym matching, and supplies at most three chunks to the model. This is lexical RAG with source titles in replies. For larger corpora, normalize and index documents, add pgvector embeddings at ingestion time, filter by tenant, and blend lexical and semantic scores. Measure retrieval recall before changing the ranking method.
4. **Orchestrate the two agents.** The support workflow checks escalation rules, retrieves candidate passages, then answers or queues human review. The coaching workflow computes threshold findings first and can ask the model for recommendations. Managers review all coaching output. The model has no tool access to modify CRM or third-party records.
5. **Enable live AI and voice.** Set `OPENAI_API_KEY` as a server-only environment variable, with optional `OPENAI_MODEL` (defaults to `gpt-4.1-mini`). OpenAI is enabled only with Supabase auth and uses a database-backed cap of 10 AI requests per account per minute. The request has an eight-second model timeout and deterministic fallback. For voice, open an inbox conversation and use the microphone and read-aloud actions on localhost or HTTPS in a compatible browser. Browser speech recognition can use a browser vendor's recognition service. The user reviews the transcript before submitting each turn. Telephony and continuously streaming speech would require a separate transport and consent flow.
6. **Evaluate and release.** Run `npm test` for retrieval, fallback, escalation, coaching, and request validation. The dashboard records successful run mode, source count, escalation, and p95 workflow latency for the most recent 100 runs. Extend the fixture set with representative and adversarial prompts and score groundedness, answer quality and escalation accuracy with human-reviewed expected outcomes. Compare p95 latency, model cost per resolved conversation and fallback rates with a baseline before claiming a performance gain. For larger deployments, split CRM records into indexed tables, add organization membership/roles and audit history, use provider budgets and centralized monitoring, and measure availability with load tests and service objectives.

```text
Browser dashboard ─── REST /api/agent ─── workflow routing
  │                                         ├── lexical retrieval
  │                                         ├── escalation / coaching rules
  ├── browser speech input and playback     └── optional OpenAI inference
  └── Supabase Auth + RLS-protected state ◀── session and quota checks
```

## REST API

- `GET /api/agent` returns the mode and public authentication configuration.
- `POST /api/agent` accepts `{"workflow":"support","message":"Where do I download our invoices?"}` or `{"workflow":"coach","metrics":{"handled":30,"resolved":24,"csat":90,"response":8}}`. Optional `articles` override seed knowledge and optional `history` carries up to six previous chat turns. In connected mode, send the Supabase user access token in the Authorization header.
- The result includes `answer`, `escalation`, `sources`, `mode` and `latencyMs`. The endpoint computes a reply. The browser creates the corresponding conversation entry, escalation status, or coaching run in its workspace.

## Deploy on Vercel

Import this repository as a new Vercel project using the Other framework preset. Vercel serves the `public` directory and the Node.js function in `api/agent.js`. A default deployment opens in demo mode. Add the environment variables to the intended targets and redeploy to activate connected mode. Store credentials in Vercel Environment Variables, outside the repository.

Use fictional data in demo mode. For a real rollout, review retention and data transfer requirements before sending customer conversations or aggregate employee metrics to external providers. There is no measured production efficiency improvement associated with this implementation.
