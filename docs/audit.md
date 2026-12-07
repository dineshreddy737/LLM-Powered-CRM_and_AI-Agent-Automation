# Repository audit

Audit base `56ca282` on `main`. The existing native browser interface and Node.js API already supported chat and browser voice, coaching, onboarding, editable knowledge and run history. Supabase supplied per-account RLS storage and an authenticated provider quota. Seven existing tests passed. Replaying the two password prompts showed that both reached the generic access article. The takeover case returned password-reset guidance without escalation.

| Feature | Existing implementation | Problem | Improvement | Priority | Files | Acceptance |
|---|---|---|---|---|---|---|
| Sensitive intent | Keyword handoff in agent | Mixed intent bypassed review | Ordered deterministic policies before retrieval | Critical | `lib/support.js`, `lib/agents.js`, `test/support.test.js` | Takeover hands off before inference; forgotten password answers |
| Retrieval and citations | Loose term overlap with titles | Generic overlap produced unrelated answers | Coverage gates, ranked chunks and stable internal links | Critical | `lib/support.js`, `public/seed.js`, `public/app.js` | Invoice and reset cite exact articles; unsupported question hands off |
| Model integration | Free-form OpenAI completion | Model output and source references could diverge | Structured extractive quote with exact source checks and explicit fallback | High | `lib/agents.js`, `api/agent.js` | Malformed JSON, fabricated citation and timeout fixtures fall back |
| Human review | Escalated inbox status and reply | Review state and audit details spread across chat | Single review per conversation, reason, priority, assignment, notes and lifecycle | High | `public/handoff.js`, `public/app.js` | Review, reply, resolve with note, reopen without a duplicate ID |
| Knowledge | Six broad editable articles | Topics overlapped and links were absent | Ten topic articles, search, tags and deletion guard for cited content | High | `public/seed.js`, `public/app.js` | Stable KB-003 link; earlier citations retain their article IDs |
| Evaluation | Recent run counts and p95 | No labelled benchmark or historical comparison | Replay, development and holdout fixtures with dashboard comparison | High | `eval/`, `scripts/evaluate.js`, `public/evaluation.json` | Reproducible denominators and per-question results |
| Interface | Green dashboard and scrollable nav | Review, demo and settings hard to discover | Navy/indigo theme, dark mode, demo launchers and review queue | Medium | `public/index.html`, `public/app.js`, `public/styles.css` | Desktop and mobile smoke checks |
| Deployment | Vercel static files and serverless API | Existing production must be preserved | Feature-branch preview and reviewable PR | High | `vercel.json`, GitHub, Vercel | Preview builds from branch SHA; main stays at original commit |

The baseline replay uses the original corpus. Its coarse articles are mapped to their corresponding new topics for retrieval comparisons. The legacy implementation emitted no structured reason codes, so baseline strict passes require the correct handoff decision or topic and a valid source. Current strict passes also require the correct handoff reason.
