# Budgety — Architecture design
> Version 0.10 · 2026-12-25 · Status: Describes production as built · Written by fstack-systems-design-arch (updated by fstack-documentation)
> Based on: specs-draft-0.8
> Changes from previous version: several statements upload at once and each review is matched again when opened and confirmed (D-153); older statements no longer move the balance (D-154) (§ 3.3, § 4.1). Corrected: where the upload limit is checked, and AG-01's fallback message. No migration, vendor or hosting change.

## 1. Summary
Budgety is a **modular monolith**: one Next.js 16 App Router app on **Vercel Pro** in US East (D-052, D-056; Pro because the agents exceed Hobby's 12 functions, D-132, D-135). The pure business rules (period rules, buckets, allocation, FX, metrics) live in `lib/domain/*`. Typed Drizzle queries scoped by user live in `lib/data/*`. Server Actions and route handlers stay thin. Data is in **Neon Postgres** (Free), with **Neon Auth** (managed Better Auth) for Google and email/password sign-in (D-053, D-054). Files go to private **Vercel Blob** and are deleted after extraction (D-055). There are eight AI agents, all on **Claude Haiku 5.5**: seven run on five **eve** services in the same repo, and the Offer Scout calls the Claude API directly (D-078, D-122). They are kept cheap by design: code computes the figures and the AI only explains (D-058); the Offer Scout fetches known pages before it searches (D-057); a hard **$10/month AI cap** applies, and non-essential AI pauses at 80% (D-069). One daily dispatcher runs every scheduled job (D-063). There are three environments: local dev, a Vercel preview per PR on the shared Neon `ci` branch, and prod (D-064, D-128). GitHub Actions checks every PR with unit, integration and e2e tests (D-065, D-066). Everything except Claude tokens and Vercel Pro ($20 a month, D-132) runs on free tiers (D-050). Live since 2026-12-18 at budgety.gustavosanchez.dev.

## 2. Context and quality attributes

**Scale assumptions** (D-049)
| Metric | Launch | 12 months |
|---|---|---|
| Active users | 10 | 100 |
| Peak concurrent users | 3 | 15 |
| Transactions / user / month | ~100 | ~100 |
| Statement uploads / user / month | 2 | 2 |
| Receipts / user / month | 10 | 10 |
| DB size | < 20 MB | ~200 MB (≈ 1.2 MB/user/year of transactions, plus buckets and logs) |

**Quality attributes** (in priority order)
1. **Cost**: $0/month outside Claude tokens, except Vercel Pro while the eve agents stay (D-132); Claude ≤ $10/month (D-050, D-069).
2. **Correctness of money**: every bucket, FX and report figure is reproducible by unit tests (rules 5–13 of the spec); 80% line coverage on `lib/domain` (D-066).
3. **Privacy**: no cross-user data access (integration tests per data function); no PII or amounts in logs or PostHog (D-068).
4. **Simplicity**: one deployable app, one database, no queue or cache servers.
5. **Performance**: the dashboard renders in < 2 s with 1,000 transactions (D-041); list pages in < 1 s at p95.
6. **Availability**: best effort (hobby/MVP). Deploys are atomic on Vercel, so they cause no downtime.

**Constraints:** the constitution (Next.js 16 App Router, React 19, Server Components by default, strict TypeScript, Server Actions in `actions/`, route handlers in `app/api/`, CSS variables only, eve agents, `agent_logs`, `.env.local`); Vercel Hobby limits if the app returns to it (12 functions per deployment, 1M invocations/month, 4 h active CPU/month, 300 s max duration, 1 GB Blob; read 2026-12-16); free tiers for the other vendors (§ 10).

```mermaid
flowchart LR
  user([User - browser]) --> app["Budgety<br/>Next.js on Vercel"]
  owner([Owner]) --> posthog[(PostHog)]
  app --> neon[(Neon Postgres + Neon Auth)]
  app --> blob[(Vercel Blob)]
  app --> claude["Claude API<br/>Haiku 5.5 + web search/fetch"]
  app --> plaid[Plaid Sandbox]
  app --> gmaps[Google Maps / Places]
  app --> eleven[ElevenLabs speech-to-text]
  app --> resend[Resend]
  app --> fx[Frankfurter]
  user --> logodev[Logo.dev CDN]
  user --> gmaps
  user --> eleven
  app --> posthog
  user --> posthog
  google[Google OAuth] --- neon
```

## 3. Logical architecture

### 3.1 Components
| ID | Component | Responsibility | Features | Tech | Decision |
|---|---|---|---|---|---|
| C-01 | Web UI | Pages, layouts, Server Components, client islands, theme tokens | All screens S-01–S-26 | Next.js 16, React 19, Tailwind + shadcn/ui, CSS variables | constitution |
| C-02 | Server Actions | Mutations called from forms; validate with Zod, check the session, call C-04/C-05 and the agents; also Plaid link, connect, refresh and disconnect (D-126) | F-04–F-20 | `actions/*.ts` | D-056, D-068 |
| C-03 | Route handlers | Auth routes, Blob upload tokens, the signed-in user's avatar, PDF download, the private dispatcher function | F-04, F-05, F-17, F-19, F-22 | `app/api/**/route.ts` | D-056, D-081 |
| C-04 | Domain core | Pure rules: periods, bucket generation, allocation rule, transaction lifecycle, FX conversion, metrics/forecast math, report aggregation, limits | F-13, F-16, F-18, F-21–F-25 | `lib/domain/*` (no I/O) | D-056, D-058 |
| C-05 | Data access | Drizzle schema, migrations, queries; every function takes a `userId` | all | Drizzle + Neon serverless driver | D-054, D-068 |
| C-06 | Auth & session | Neon Auth (Better Auth) integration, route protection (Next.js request proxy), password-age gate | F-04, F-08 | Neon Auth | D-053, D-020 |
| C-07 | Agents | AG-01–AG-08: prompts, output schemas, adapters. Five eve services (budget-builder, transaction-allocator, analyst, document-extractor, profile-assistant); AG-06 and the weekly batches call the Claude API directly | F-06, F-14/15, F-17–F-19, F-23–F-26 | `agents/*`, `lib/agents/*`; eve 1.16, Claude Haiku 5.5 | D-029, D-078, D-122 |
| C-08 | Scheduler / dispatcher | Daily trigger → close budgets, collect and submit batches, Offer Scout, digests, password reminders, owner AI alerts, orphan file sweep, AI record retention | F-23–F-26, F-28 | Vercel Schedules → private function `app/api/jobs/dispatch` (no public URL) | D-063, D-119 |
| C-09 | Integration adapters | One typed module per vendor, with timeouts and a deterministic fake for tests | F-06, F-07, F-09–F-11, F-16, F-20, F-26 | `lib/integrations/*` | D-057–D-062, D-079 |
| C-10 | Reports & PDF | Report queries (via C-04) and PDF rendering | F-22 | @react-pdf/renderer in a Node route handler | D-013 |
| C-11 | Limits & AI meter | Rate counters, daily refresh cap, monthly AI spend meter, ElevenLabs minutes meter | F-23–F-26, F-06 | Postgres tables + `lib/ai/meter.ts`, `lib/domain/aiBudget.ts` | D-059, D-061, D-068 |
| C-12 | Telemetry | PostHog events and error tracking (client and server), structured logs | F-27 | posthog-js, posthog-node | D-007, D-068 |

### 3.2 Container / component diagram
```mermaid
flowchart TB
  ui["C-01 Web UI<br/>pages and forms"]
  sched["C-08 Dispatcher<br/>daily job"]
  subgraph server["Server entry points"]
    sa["C-02 Server Actions"]
    rh["C-03 Route handlers"]
  end
  subgraph libs["Application code"]
    dom["C-04 Domain core<br/>pure rules, no I/O"]
    data["C-05 Data access"]
    auth["C-06 Auth and session"]
    ag["C-07 Agent callers<br/>prompts and output checks"]
    int["C-09 Integration adapters"]
    pdf["C-10 Reports and PDF"]
    lim["C-11 Limits and AI meter"]
    tel["C-12 Telemetry"]
  end
  eve["C-07 Five eve agents<br/>no database access"]
  db[("Postgres")]
  na["Neon Auth"]
  claude["Claude API"]
  apis["Blob, Plaid, Google Maps,<br/>Resend, ElevenLabs, Frankfurter"]
  ph["PostHog"]
  ui --> server
  server --> auth --> na
  server --> dom
  server --> data --> db
  server --> int --> apis
  server --> tel --> ph
  rh --> pdf --> dom
  sa --> ag
  sched --> ag
  sched --> data
  ag --> lim --> data
  ag --> eve --> claude
  ag -->|"weekly batches, Offer Scout"| claude
```
To keep the diagram readable, it leaves out smaller calls: pages also read through C-05, the dispatcher sends email through C-09, and most components use C-04. The eve agents receive text and return structured answers; only the app reads or writes data.

### 3.3 Key flows

**Auth: email sign-up and login, with the password-age gate**
```mermaid
sequenceDiagram
  actor U as User
  participant UI as C-01 UI
  participant NA as Neon Auth
  participant PX as Request proxy (C-06)
  participant DB as Neon Postgres
  U->>UI: Sign up (email, password)
  UI->>UI: Zod: password policy (12+, mixed case, digit, symbol)
  UI->>NA: signUp(email, password)
  NA-->>UI: session cookie
  UI->>DB: insert profile(onboarding_step='contact', password_changed_at=now)
  UI-->>U: redirect /onboarding/contact
  U->>PX: GET /dashboard (later)
  PX->>NA: validate session
  PX->>DB: profile.password_changed_at
  alt older than 180 days and has password
    PX-->>U: redirect /account/new-password
  else ok
    PX-->>U: continue
  end
```

**Statement import → extraction → review → allocation**
```mermaid
sequenceDiagram
  actor U as User
  participant UI as S-20 Import
  participant RH as /api/uploads/statement (C-03)
  participant B as Vercel Blob (private)
  participant SA as actions/imports.ts
  participant RI as lib/imports/runImport
  participant AG as AG-07 Extractor (eve)
  participant DB as Postgres
  U->>UI: choose one or more files (pdf/csv/xlsx ≤ 10 MB each)
  Note over UI,RI: per file, 3 uploads at a time; one import and one run each (D-153)
  UI->>RH: request upload token
  RH-->>UI: client token
  UI->>B: upload (progress shown, 2 min limit)
  UI->>SA: start import
  SA->>DB: ImportJob (extracting), 20 an hour per user
  SA->>RI: run after the response
  RI->>B: read file
  alt csv / xlsx
    RI->>RI: parse in code, remove lines above the table
    RI->>AG: first rows → column mapping
    RI->>RI: data decides date order, decimals, signs (D-133)
    RI->>AG: distinct descriptions → counterparty + category
  else pdf
    RI->>AG: file → account, transactions, counterparties
  end
  RI->>RI: drop rows > 12 months, flag duplicates, match known payors/providers
  RI->>AG: new names → website, country, city (D-134)
  RI->>RI: check every detail in code
  RI->>DB: staged rows (status review)
  RI->>B: delete file
  UI->>DB: match account, duplicates, payors, providers again (D-153)
  UI-->>U: review (duplicates excluded, websites editable)
  U->>SA: confirm(selection)
  SA->>DB: tx: account, payors, providers, transactions (Confirmed)
  SA->>DB: allocation rule → Allocated, others → Needs review
```

**Budget plan → saved transactions** (D-148, D-150, D-152). Saving the monthly plan (`saveTree`) stores each category's amount and keeps its category line in step: the line plans what the details leave, as one monthly item due on the last day. The allocation rule (`applyRule`) tries the payor's or provider's linked item first, then the category line whose name matches its category label. Creating a budget, approving a Draft and saving the plan then run `placeSavedTransactions`: Confirmed rows of the period with no bucket go through the same rule, without touching account balances, and the page reports how many were placed.

Statements read together (D-153): each file is staged without knowing about the others, so the stored matches can be out of date. `getImportReview` looks up the account (`findImportAccount`), the duplicates and the payors and providers again, and `confirmImport` does the same for payors and providers inside its transaction, reusing one with the same name. Accounts linked through Plaid keep the match made by their Plaid id.

Order of statements (D-154): an account opened from a statement starts at that statement's opening balance, which already includes everything before it. `statementStart` finds the date its imported rows begin; when an older statement is confirmed later, `shiftBalance` takes back what those older rows moved. An account that opened at 0 (most CSVs) counts every row.

Reading rules for CSV and XLSX (D-133): the model only proposes the columns; the data wins over its labels. The day/month order and the decimal separator come from the column's values, CR/DR markers or a debit/credit column set the sign, and a row that can't be read with confidence is reported as unreadable, never guessed. A file that reads nothing says why (dates, amounts or columns).

Brand details (D-134): one extra AG-07 step per import, asked once per new name. It suggests a website and country; a city is kept only when printed on every line of that provider. A failure never stops the import. "Complete details" on Payors and Providers does the same for existing rows and fills only blank fields. `details_checked_at` stops a name being asked twice.

**Weekly dispatch (Analyzer → Forecaster → Advisor, Offer Scout, digest)**
```mermaid
sequenceDiagram
  participant T as Daily trigger
  participant D as Dispatcher (C-08)
  participant L as C-11 AI meter
  participant DOM as C-04 metrics
  participant AG as AG-03/04/05 (batch)
  participant OS as AG-06 Offer Scout (Claude API)
  participant R as Resend
  T->>D: invoke private function (09:00 UTC)
  D->>D: close budgets past end date, password-age reminders
  D->>D: users where hash(userId) % 7 == today
  D->>L: month spend < 80% of cap?
  alt below 80%
    loop each user (batches, < 300 s)
      D->>DOM: compute metrics + forecast; fingerprint inputs
      alt changed since last result
        D->>AG: enqueue batch request (summary ~5k tokens)
      end
      D->>OS: direct API call: stored pages + ≤ 2 searches
    end
    D->>D: next day: collect batch results → AgentResult, Alerts
  else paused
    D->>D: skip AI jobs; set paused flag
  end
  D->>R: digests for opted-in users in today's slot
```

### 3.4 Background work
| Job | Trigger / schedule | Runtime | Idempotency | Failure handling |
|---|---|---|---|---|
| Dispatcher | Daily 09:00 UTC, Vercel Schedules `daily-dispatch` in `vercel.json` (D-119) | Private function `app/api/jobs/dispatch` (no public URL, no CRON_SECRET) | `job_run` row per (job, date, user); a rerun skips completed rows | Each user is wrapped in try/catch → `agent_logs` |
| Weekly analysts (AG-03/04/05) | The user's weekly slot | Claude Batch API; results collected next run | Input fingerprint; skipped when unchanged | Keep the last good result; log |
| Offer Scout (AG-06) | The user's weekly slot; also on favoriting (URL discovery, after the response) | Direct Messages API call with web search/fetch, structured output (D-122) | Offer dedupe by (user, link, title) | Skip the week; log |
| Weekly digest | The user's weekly slot, if opted in and there is something new (D-123) | Resend | One per user and week | Log |
| Close budgets | Daily | Dispatcher | Status update is idempotent | Log |
| Password-age check | At request time (C-06), plus a daily reminder email at 173 days | Dispatcher | Reminder flag | Log |
| Statement / receipt extraction | On upload | AG-07 (eve), after the response for statements; the page polls the ImportJob | ImportJob status | Partial results + message (AC-19.7); an orphan sweep deletes leftover files |
| Plaid refresh | Manual "Refresh" | Server Action | The sync cursor moves in the same transaction as the staging, on the locked connection row (D-126) | Message + log |
| Owner AI alerts | Daily | Dispatcher → email to `AI_OWNER_EMAIL` at 50% and 80% of the cap | Once per month and level | Log |

## 4. Data architecture

### 4.1 Data model
Every user-owned table has `user_id` (FK → user, ON DELETE CASCADE) and `created_at`/`updated_at`. IDs are UUID v7. Money is `numeric(18,4)` plus `char(3)` ISO 4217 currency. Dates of financial events are `date`; instants are `timestamptz`.

```mermaid
erDiagram
  USER ||--|| PROFILE : has
  USER ||--o{ PROFILE_INSIGHT : has
  USER ||--o{ ACCOUNT : owns
  USER ||--o{ PAYOR : owns
  USER ||--o{ PROVIDER : owns
  USER ||--o{ BUDGET : owns
  BUDGET ||--|| GOAL : has
  BUDGET ||--o{ CATEGORY : has
  CATEGORY ||--o{ BUDGET_ITEM : has
  BUDGET_ITEM ||--o{ BUCKET : generates
  BUDGET_ITEM }o--o| PAYOR : "linked (income)"
  BUDGET_ITEM }o--o| PROVIDER : "linked (expense)"
  USER ||--o{ TRANSACTION : owns
  TRANSACTION }o--|| ACCOUNT : "account"
  TRANSACTION }o--o| ACCOUNT : "to_account (transfer)"
  TRANSACTION }o--o| PAYOR : income
  TRANSACTION }o--o| PROVIDER : expense
  TRANSACTION }o--o| BUCKET : "allocated to"
  TRANSACTION |o--o| TRANSACTION : "reversal_of"
  USER ||--o{ IMPORT_JOB : runs
  IMPORT_JOB ||--o{ IMPORT_ROW : stages
  USER ||--o{ PLAID_CONNECTION : has
  USER ||--o{ AGENT_RESULT : receives
  USER ||--o{ ALLOCATION_SUGGESTION : receives
  USER ||--o{ OFFER : receives
  PROVIDER ||--o{ OFFER : about
  USER ||--o{ ALERT : receives
  USER ||--o{ AGENT_LOG : logs
  USER ||--o{ USAGE_COUNTER : meters
  FX_RATE
  PLACES_CACHE
  JOB_RUN
```

| Entity (table) | Key fields | Constraints / notes |
|---|---|---|
| user (Neon Auth) | id, email, name, image | Managed by Neon Auth; app tables reference `user.id` |
| profile | user_id PK, first_name, last_name, phone_cc, phone, home_address jsonb, job_address jsonb (street, city, zip, state, country, lat, lng), timezone, avatar_url, theme enum(system/light/dark), alerts_in_app bool default true, digest_email bool default false, onboarding_step enum(contact, import, accounts, payors, providers, budget, done; `assistant` is retired and read as import, D-147), password_changed_at timestamptz null (null = OAuth only), offer_slot smallint (0–6) | first/last name and timezone NOT NULL once onboarding passes contact |
| profile_insight | id, user_id, family jsonb, hobbies text[], routines jsonb (weekday/weekend), transcript text, confirmed_at | One current row per user; a re-run replaces it (D-080) |
| account | id, user_id, name, institution, type enum(checking, savings, credit_card, brokerage, cash, other), currency, balance numeric, country, domain, source enum(manual, statement, plaid), plaid_account_id null, archived_at null | Delete blocked if any transaction references it (FK NO ACTION, so deleting a user still cascades, D-083); archive instead |
| payor | id, user_id, name, category enum(employer, tenant, dividends, government, other), currency, country, domain, details_checked_at null, archived_at | Same as account; details_checked_at: D-134 |
| provider | id, user_id, name, category enum(utilities, healthcare, groceries, telecom, housing, transport, entertainment, education, other), currency, country, address jsonb, domain, favorite bool, offer_page_url null, place_id null, details_checked_at null, archived_at | unique(user_id, lower(name), place_id) to block duplicates from suggestions |
| budget | id, user_id, name, base_currency, start_date, end_date, status enum(draft, active, closed), mode enum(manual, assisted, automatic), rationale jsonb null | CHECK end_date ≥ start_date and at most one year inclusive (D-087); **EXCLUDE USING gist (user_id WITH =, daterange(start_date, end_date, '[]') WITH &&) WHERE status <> 'draft'** (btree_gist) enforces no overlap |
| goal | budget_id PK, savings_target numeric NOT NULL, min_income null, max_expense null | |
| category | id, budget_id, name, kind enum(income, expense), needs_wants_savings enum null, monthly_amount numeric null (≥ 0; the plan, D-148) | A non-null amount keeps one category line in step (C-04 `budgetTree`) |
| budget_item | id, category_id, name, frequency enum(one_time, weekly, biweekly, monthly, yearly, custom), interval_n int null, interval_unit enum(day, week, month) null, amount numeric, is_category_line bool default false, expected_date date null, weekday smallint null, day_of_month smallint null, month smallint null, start_date, end_date, payor_id null, provider_id null | CHECK payor_id only on income, provider_id only on expense; dates inside the budget (checked in C-04 + trigger); amount > 0, or = 0 on a category line; unique partial index: one category line per category (D-152) |
| bucket | id, item_id, period_start, period_end, expected_amount, expected_date null, real_amount numeric default 0, real_date null | unique(item_id, period_start); regenerated by C-04 on edits; real_* maintained in the same DB transaction as allocation |
| transaction | id, user_id, type enum(income, expense, transfer), date, amount numeric (positive; sign from type/reversal), currency, description, account_id, to_account_id null, payor_id null, provider_id null, source enum(manual, receipt, statement, plaid), status enum(pending, confirmed, allocated), bucket_id null, fx_rate numeric null, base_amount numeric null, account_amount, to_account_amount null (converted amounts that move the balances, D-094), reversal_of_id null unique, plaid_transaction_id null unique, dedupe_hash | CHECKs for type ↔ payor/provider/to_account (rule 7); `allocated` ⇔ bucket_id NOT NULL (unallocated in the data layer before buckets are deleted, D-089); a trigger blocks UPDATE/DELETE of allocated rows except unallocation by a budget change and the cascade on user deletion; index (user_id, date desc), (user_id, status), unique (account_id, dedupe_hash) |
| import_job | id, user_id, source enum(statement, plaid), file_name, status enum(extracting, review, done, failed), counts jsonb, error text null | |
| import_row | id, import_job_id, kind enum(account, transaction, payor, provider), payload jsonb, duplicate bool, include bool | Staging for the review step (D-102): nothing is created before Confirm; deleted after confirm or discard. Transfers (D-144): the review reads, each time it is opened, the saved halves in the user's other accounts (`transferCandidates`) and the transfers already on the matched account (`transfersOn`), pairs rows one-to-one within 4 days (`lib/domain/transfers.ts`), and confirm rechecks them under a row lock (`joinAsTransfer`). `duplicate` and the stored matches are a starting point, checked again on opening (D-153) |
| plaid_connection | id, user_id, item_id, encrypted access token, institution, cursor, last sync | AES-256-GCM (D-068); up to 5 banks per user (D-126); revoked + deleted with the user |
| agent_result | id, user_id, agent enum, trigger enum(weekly, on_demand), input_fingerprint, content jsonb, generated_at | Latest per (user, budget, agent) shown and always kept; older ones deleted after 12 months (D-146) |
| agent_batch | batch id, status enum(submitted, collected, failed) | Weekly Claude batches waiting for their results; collected or failed ones deleted after 90 days (D-146) |
| assistant_chat | user_id, eve session, transcript so far, pending summary | The Profile Assistant chat in progress (D-080) |
| allocation_suggestion | id, user_id, transaction_id unique, item_id, bucket_id, reason, created_at | Deleted on approve/skip |
| offer | id, user_id, provider_id null, title, summary, url, valid_until null, found_at, dismissed_at null | unique(user_id, url, title) |
| alert | id, user_id, kind, message, link, created_at, dismissed_at | |
| agent_log (`agent_logs`) | id, user_id null, agent, run_id, level, message, input_summary (no PII/amounts), error, tokens_in, tokens_out, cost_usd, created_at | Append-only; deleted after 90 days (D-146); cascade-deleted with the user |
| usage_counter | user_id null (null = app-wide), key (e.g. `refresh:2027-01-05`, `upload:2027-01-05T14`, `ai_spend:2027-01`, `voice_minutes:2027-01`, `details:2027-01-05`), value numeric | PK(user_id, key); atomic `INSERT … ON CONFLICT DO UPDATE` |
| fx_rate | from_ccy, to_ccy, date, rate | PK(from, to, date); global cache |
| places_cache | query_hash PK, payload jsonb, fetched_at | Global; TTL 30 days (D-068) |
| job_run | job, run_date, user_id, status, attempts | PK(job, run_date, user_id) |
| password_reset (Neon Auth managed) | — | Reset tokens are handled by Neon Auth; expiry is configured to 1 h (D-045) |

### 4.2 Storage
| Store | Engine / service | Holds | Backup / PITR | Retention |
|---|---|---|---|---|
| Primary DB | Neon Postgres 18, Free, us-east | All app data, auth users | Neon built-in restore window on Free (check the exact window in the deploy step) | Until the user deletes the account, except AI records: `agent_logs` and finished `agent_batch` rows 90 days; `agent_result` 12 months, each budget's latest per agent kept (D-146) |
| Files | Vercel Blob (private) | Avatars (kept); statements/receipts (temporary) | None needed (avatars can be re-uploaded) | Statements/receipts deleted right after extraction; a daily sweep deletes orphans. Files sit under `<env>/users/<userId>/` (D-081) |
| Caches | Postgres tables fx_rate, places_cache | FX rates, Places results | — | fx: forever; places: 30 days |
| Analytics | PostHog (US cloud) | Product events, errors (no PII/amounts) | Vendor | PostHog default; the user ID is deleted on account deletion via the PostHog API |

### 4.3 Migrations and seed data
- drizzle-kit generates SQL migrations into `db/migrations/`, committed. CI runs `drizzle-kit migrate` on the Neon `ci` branch before the integration tests. Production migrations are applied by hand, with approval, before the PR is merged (§ 8.4). Current: 0000–0013 (0012 adds the setup step values, D-147; 0013 adds the plan columns and relaxes the item amount check, D-152). Migrations are additive and backwards-compatible (expand, then contract) so a rollback never needs a down-migration.
- Custom SQL in migrations: `btree_gist` extension, the overlap EXCLUDE constraint, the immutability trigger on `transaction`.
- Tests create their own users and data; there is no seed (§ 11.1).

## 5. Integrations and AI agents

### 5.1 External services
| Service | Purpose | Interface | Auth | Limits / cost | Fallback | Sandbox |
|---|---|---|---|---|---|---|
| Neon Postgres + Neon Auth | DB, auth (Google, email/password) | Neon serverless driver; Neon Auth SDK | DATABASE_URL; Neon Auth keys | Free: 1 GB/project, 100 CU-h/project/month, 10 branches, 60k MAU auth (neon.com/pricing) | None (core) | `dev` and `ci` branches |
| Vercel Blob | Files | @vercel/blob, client uploads | BLOB_READ_WRITE_TOKEN | Hobby: 1 GB, 10K simple / 2K advanced ops per month | Upload error message | Same store, `preview/` prefix |
| Claude API | All LLM work; web search/fetch tools; Batch API | eve services; @anthropic-ai/sdk directly for AG-06 and batches | ANTHROPIC_API_KEY | Haiku 5.5 $0.10/$0.50 per MTok (≤ 100k-token prompts); batch −50%; web search $10/1,000; web fetch no extra charge; no free tier (platform.claude.com pricing, 2026-12-16); $10/month cap (D-069) | Human-readable "unavailable" + manual path | Fake mode in tests (D-079) |
| Plaid | Sandbox bank import | plaid-node; Link in the browser | PLAID_CLIENT_ID, PLAID_SECRET | Sandbox free, unlimited test items (plaid.com/docs/sandbox) | Statement upload | Sandbox only (D-005); a deterministic fake in CI (D-121) |
| Google Maps Platform | Map pin (Dynamic Maps), Geocoding, Time Zone, Places (New) Nearby and Text Search (D-125) | Maps JS (browser), REST (server) | Two keys: browser (website restriction) and server (API restriction only; Google refuses website-restricted keys from servers) | Free calls per SKU per month: Essentials 10K, Pro 5K, Enterprise 1K (mapsplatform.google.com/pricing); app limit of 160 Places calls a day | Text address entry; suggestions skipped | Fixtures |
| ElevenLabs speech-to-text | Voice input for AG-08 (D-120) | `@elevenlabs/react` realtime transcription, single-use token from the server | ELEVENLABS_API_KEY | 15 app-wide minutes a month, 60 s per session (D-124); ElevenLabs keeps its own logs on this plan | Text chat; the mic is hidden when minutes run out | Fake transcript |
| Resend | Reset, deletion confirmation, digest | Resend SDK | RESEND_API_KEY | Free: 3,000/month, 100/day (resend.com/pricing); digests staggered by weekly slot (~15/day at 100 users) | Retry next day; log | Test domain in dev |
| Frankfurter | FX rates by date | REST (no key) | — | Free, rate-limited, 219 currencies (frankfurter.dev) | Use the latest cached rate ≤ 7 days earlier, flagged "approximate rate"; otherwise leave unallocated and retry daily | Fixtures |
| Logo.dev | Brand icons | CDN image URL by website; accounts without one by institution name; payors and providers by website only (D-084, D-134). Only the website is stored; browsers cache images for a day | NEXT_PUBLIC_LOGO_DEV_TOKEN (publishable) | Free: 500K CDN requests/month; attribution required (logo.dev/pricing) | Initials avatar (`onError`) | — |
| PostHog | Product events, error tracking | posthog-js, posthog-node | NEXT_PUBLIC_POSTHOG_KEY/HOST | Free: 1M events/month (posthog.com/pricing); error-tracking free allowance not verified | No-op if down | One project; events carry `env`, tests send none (D-076) |

### 5.2 AI agents
All agents use `claude-haiku-5-5`. Prompts are versioned in files and outputs are structured and validated with Zod. The `userId` is handled by code and never chosen by the model. Every call writes tokens and cost to `agent_logs` and adds to `usage_counter ai_spend:<month>`. Imported and fetched content is wrapped as untrusted data; no agent has a write tool, and writes happen only in Server Actions after the user approves (D-068).

The five eve services live in `agents/<name>/agent/` and answer on `/eve/<name>/v1/*`. Only the server calls them, signed with `EVE_SERVICE_TOKEN` (D-078). One service, `analyst`, serves AG-03, AG-04 and AG-05 on demand; their weekly runs use the Batch API directly with the same instructions.

| ID | Trigger | Inputs → outputs | Tools | Approval point | Cost controls | Failure behaviour |
|---|---|---|---|---|---|---|
| AG-01 Budget Builder | S-10 From my history, with little history | Code-computed history summary (per payor/provider: frequency, median, dates) + profile insights → Draft budget JSON with rationales | none | User approves Draft (AC-15.2) | Summary not raw rows (~8k tokens in); essential | Message pointing to Start empty (AC-15.3) |
| AG-02 Transaction Allocator | The Needs review tab opens; ~20 rows per call, stored per transaction (D-113) | Transaction + candidate items/buckets (top 15 by code ranking) → {item, bucket, reason} | none | Approve/Change/Skip (AC-18.3) | Only for unmatched transactions; ~4k tokens; essential | No suggestion shown; log |
| AG-03 Analyzer | Weekly slot (batch) + Refresh | Code metrics (variance, burn rate, attainment, top overruns) → warnings + insights text | none | None | Fingerprint skip; batch −50%; refresh cap 5/day shared (D-043) | Keep last result |
| AG-04 Forecaster | Same | Code projection, "plan adjusted by pace" (D-114) → explanation | none | None | Same | Same |
| AG-05 Advisor | Same, after AG-03/04 | Metrics + forecast + best-practice rules → ranked actions with code-computed impact | none | User decides; nothing auto-changes | Same | Same |
| AG-06 Offer Scout | Weekly slot; on favoriting (URL discovery) | Favorites (name, domain, city), insights (hobbies, routines) → offers [{providerId, title, summary, url, validUntil}] | Anthropic web fetch (stored URLs) and web search (≤ 1 per new favorite, ≤ 2 per week), no eve (D-122) | None (read-only; dismissable) | D-057; non-essential, pauses at 80% of cap | Skip week; log |
| AG-07 Document Extractor | Upload on S-20 / S-13; "Complete details" on S-16 / S-18 | csv/xlsx parsed by code: AI maps the columns, then names each distinct description (D-104); pdf/images sent to Claude → account, transactions, counterparties / receipt fields. New names → website, country, city (D-134) | none | Review + confirm (AC-19.1, AC-17.3); details are reviewed and fill only blanks | Code-first parsing; details asked once per name, 5 lookups a day; essential | Partial results + message; details left blank |
| AG-08 Profile Assistant | S-06 / S-25 | Chat turns (typed or transcribed) → ProfileInsight JSON; code owns the topic order (D-080) | none | User confirms summary (AC-06.2) | ≤ 12 turns per session; essential | Message + Skip |

Evaluation: CI uses deterministic fakes of every agent (D-079) and checks the code around them. Accuracy is checked with small one-off live runs before a release: statement columns 12/12 bank formats (D-133), brand details 18 right, 1 missed, 0 wrong of 32 made-up names (D-134). There is no automated live eval suite (§ 11.1).

### 5.3 AI cost comparison
Prices: Haiku 5.5 $0.10 input / $0.50 output per MTok (≤ 100k-token prompts), Batch −50%, web search $10 per 1,000, web fetch free (platform.claude.com/docs/en/about-claude/pricing and models/haiku-5-5, read 2026-12-16). Token counts are estimates on the Haiku 5.5 tokenizer.

| Agent | Option | How it works | Assumptions | Launch $/month (10 users) | 12-month $/month (100 users) | What changes for the user | Chosen |
|---|---|---|---|---|---|---|---|
| AG-06 | A as specified | Weekly, 10 searches | 4.3 × (10 × $0.01 + 60k×$0.10/M + 3k×$0.50/M) = $0.46/user | $4.60 | $46.00 | — | |
| AG-06 | **B known pages** | Discover page once; weekly fetch + ≤ 2 searches | 4.3 × ($0.02 + ~$0.008 tokens) ≈ $0.12/user | **$1.20** | **$12.00** | May miss offers not on provider sites | **D-057** |
| AG-06 | C monthly | 1 run × 5 searches | ≈ $0.054/user | $0.54 | $5.40 | Offers monthly | |
| AG-03/04/05 | A as specified | Raw data to model, weekly + refresh | 23 runs × (20k in $0.002 + 2k out $0.001) = $0.069/user | $0.69 | $6.90 | — | |
| AG-03/04/05 | **B code computes** | ~5k-token summary; skip unchanged; weekly via batch | ≈ $0.02/user | **$0.20** | **$2.00** | Weekly result arrives within 48 h (collected by the next daily run) | **D-058** |
| AG-02 | As specified (only one option needed) | Per unmatched transaction | 20 × (4k×$0.10/M + 300×$0.50/M) = $0.011/user | $0.11 | $1.10 | — | D-029 |
| AG-07 | Code-first parsing, CSV/XLSX preferred (D-070) | Statements 2 × (40k in, 10k out) = $0.018; receipts 10 × (3k, 500) = $0.0055 | $0.024/user | $0.24 | $2.40 | — | D-029 |
| AG-01, AG-08 | As specified | ~1 run/user/year each | ≈ $0.003/user/month | $0.03 | $0.30 | — | D-029 |
| **Total (chosen)** | | | **≈ $0.178/user/month** (≈ $0.17 once most statements are CSV/XLSX, D-070) | **≈ $1.78** | **≈ $17.80 uncapped → capped at $10** | Every feature runs all month up to ≈ 45 active users. At 100 users the 80% pause ($8) hits around day 14, then the essential AI (≈ $0.053/user) runs until about day 25 | D-069 |

**Token-tier guardrail:** Haiku 5.5 charges 5× ($0.50/$2.50 per MTok) for prompts over 100,000 tokens. Every Claude request must stay under 100k input tokens: count tokens before sending (token-counting API); the Offer Scout makes one request per fetched page in a fresh context (no long tool loop that re-sends earlier pages) and runs its ≤ 2 interest searches as a separate call; AG-07 splits long PDF statements into page chunks; history summaries for AG-01 are capped. A request that would exceed 100k is split or refused and logged. The per-user figures above assume this guardrail.

Guardrails (D-069, superseding D-059): app meter in `usage_counter ai_spend:<YYYY-MM>` updated from each response's usage; at ≥ $8 the dispatcher skips AG-03/04/05 weekly and AG-06, and the UI shows "AI features paused until next month"; at ≥ $10 on-demand AI also stops with the same message; an email to the owner at 50% and 80%.

## 6. Security
- **Authentication:** Neon Auth (managed Better Auth): Google OAuth and email/password; httpOnly secure session cookies; the password policy is checked with Zod before sign-up and change; the 180-day renewal is enforced by C-06 through `profile.password_changed_at` (D-020, D-053). The reset link is single-use with a 1-hour expiry (D-045). Login rate limiting is Better Auth's.
- **Authorization:** a single role (user). Every `lib/data` function requires `userId` from the verified session (or the dispatcher) and filters by it; ownership of child rows (item → category → budget → user) is checked by join. Integration tests attempt cross-user reads and writes for every data function (D-068). There is no admin UI.
- **Credentials per caller**
| Caller | Credential | Scope / containment |
|---|---|---|
| Browser | Neon Auth session cookie; publishable keys (PostHog, Maps browser key restricted by referrer, Logo.dev token) | No DB or secret keys in client bundles (`server-only` imports on lib/data and lib/integrations) |
| Server Actions / route handlers | DATABASE_URL (app role), vendor secret keys | Used only inside `lib/data` and `lib/integrations`; userId always from the session |
| Dispatcher | None: a private function only Vercel's scheduler can invoke (D-119) | No public URL; iterates users itself |
| eve agents | ANTHROPIC_API_KEY; callers need EVE_SERVICE_TOKEN | Receive pre-fetched data from code; no DB or write tools; browsers can't call them |
| Plaid | PLAID_SECRET; per-user access tokens encrypted with ENCRYPTION_KEY | Decrypted only in the Plaid adapter |
- **Secrets:** `.env.local` (git-ignored) in dev; Vercel env vars per environment (Production / Preview / Development); `.env.example` lists names only. Rotation runbook in the deploy step.
- **Data protection:** TLS everywhere; Neon and Blob encrypt at rest; Plaid tokens encrypted in the app; no PII or amounts in logs, PostHog or `agent_logs.input_summary`; raw statements deleted after extraction; voice audio never stored; account deletion cascades in one transaction, then deletes Blob files, revokes Plaid, deletes the PostHog person, and sends the confirmation email (D-016).
- **Abuse protection:** Zod on every input; upload magic-byte checks and a 10 MB limit; Postgres rate counters (D-068); the Places and Maps quotas; a CSP in `next.config.ts` (no nonces) with an allowlist for Maps, ElevenLabs, PostHog, Plaid, Vercel Blob uploads and https images, plus nosniff and a strict referrer policy; an e2e test fails on any violation (D-129).

| Threat | Impact | Mitigation |
|---|---|---|
| Cross-user data access (IDOR) | Financial data leak | userId-scoped data layer; ownership joins; cross-user integration tests |
| Prompt injection in statements, receipts or fetched pages | Wrong extraction, misleading advice | Content passed as data; no write tools; Zod output schemas; user review before any write |
| AI cost blow-up (abuse or bug) | Bill over budget | Hard $10 cap (console + app meter); app meter; per-user refresh and upload caps |
| Leaked API key | Cost or data loss | Restricted Maps keys; server-only imports; secrets only in Vercel env; rotation runbook |
| Malicious upload | Parser exploit | Type sniffing, size limit, parse in an isolated function, file deleted afterwards; no AV scan (accepted risk, D-068) |
| Session theft | Account takeover | httpOnly secure SameSite cookies; HTTPS only; password renewal; Google OAuth |
| Free-tier exhaustion | App degraded | Quotas, caches, staggered jobs; alerts at 80% of the main limits (§ 9) |

## 7. Physical architecture

### 7.1 Cloud and regions
Vercel (Pro, D-132) for hosting, functions and Blob, region **iad1** (US East); Neon (Free) in **AWS us-east-1**, connected through the Vercel Marketplace integration (D-051–D-053). All other services are SaaS APIs.

### 7.2 Deployment topology
```mermaid
flowchart LR
  browser["User's browser"]
  subgraph vercel["Vercel Pro: iad1, Washington, D.C."]
    subgraph prod["ENV-prod: budgety.gustavosanchez.dev"]
      sched["Vercel Schedules<br/>daily at 09:00 UTC"]
      web["Next.js app<br/>4 functions"]
      eve["5 eve agent services<br/>at least 9 functions"]
      sched --> web
      web --> eve
    end
    prev["ENV-preview<br/>same app and agents, one per PR,<br/>behind Vercel login"]
    blob[("Vercel Blob<br/>private store")]
  end
  subgraph neon["Neon Postgres and Auth: AWS us-east-1"]
    nm[("branch main")]
    nc[("branch ci")]
    nd[("branch dev")]
  end
  subgraph saas["Outside services"]
    claude["Claude API"]
    apis["Plaid Sandbox, Google Maps,<br/>Resend, ElevenLabs, Frankfurter"]
    ph["PostHog"]
  end
  dev["ENV-dev<br/>next dev on a laptop"]
  browser --> web
  browser -->|"uploads"| blob
  web --> blob
  web --> nm
  eve --> claude
  web --> claude
  web --> apis
  web --> ph
  prev --> nc
  prev --> blob
  dev --> nd
```
Preview and local development use the same outside services, unless `INTEGRATIONS_MODE=fake`. The pipeline that gets a change to each environment is in the deploy runbook's deployment diagram.

### 7.3 Resources by environment
| Resource | ENV-dev | ENV-preview | ENV-staging | ENV-prod | Notes |
|---|---|---|---|---|---|
| App | `next dev` local | Vercel preview per PR | none (D-064) | Vercel production | |
| DB | Neon branch `dev` | Neon branch `ci`, shared with CI (D-128) | — | Neon `main` | Previews never touch production data |
| Auth | Neon Auth on `dev` | Neon Auth on `ci` | — | Neon Auth on `main`: own Google client, Resend sender, trusted domain | Each branch has its own users |
| Blob | `dev/` prefix | `preview/` prefix | — | `prod/` prefix | One private store |
| Claude | same key | same key (e2e uses fakes) | — | same key | $10 cap |
| PostHog | shared project, `env` on every event | same | — | same | D-076 |
| Plaid | Sandbox | Sandbox | — | Sandbox | Test banks only |
| Scheduler | — | not scheduled | — | daily | |
| Features | flags | flags | — | Offers, Plaid and voice on (D-130) | |

### 7.4 Networking and domains
The app is at `budgety.gustavosanchez.dev` (TLS by Vercel); `budgety-fstack.vercel.app` redirects there, and every other Vercel URL needs a Vercel login. Smoke tests reach previews with an automation bypass secret (D-131). Email comes from a Resend-verified domain (D-067). No private networking is needed.

### 7.5 Infrastructure as code
`vercel.json` holds the framework, the private function and its schedule; `next.config.ts` the security headers and the eve services; `db/migrations/` the schema. The Neon project, domain, environment variables and deployment protection are set in the vendors' dashboards and listed in the deploy runbook. No Terraform: two environments on PaaS don't justify it.

## 8. Delivery

### 8.1 Environments and configuration
| Name | Purpose | Environments | Secret? |
|---|---|---|---|
| DATABASE_URL | Neon pooled connection | all | yes |
| DATABASE_URL_UNPOOLED | Migrations | all | yes |
| NEON_AUTH_* (exact names from the Neon Auth docs at build) | Neon Auth configuration | all | yes |
| ANTHROPIC_API_KEY | Claude | all | yes |
| AI_MONTHLY_CAP_USD | Cap for the app meter (10) | all | no |
| AI_OWNER_EMAIL | Gets the 50% and 80% AI spend emails | prod | yes (personal) |
| EVE_SERVICE_TOKEN | Server → eve agents | all | yes |
| BLOB_READ_WRITE_TOKEN | Vercel Blob | all | yes |
| RESEND_API_KEY | Email | all | yes |
| EMAIL_FROM | Sender address | all | no |
| NEXT_PUBLIC_POSTHOG_KEY, NEXT_PUBLIC_POSTHOG_HOST | Analytics | all | no |
| NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY | Maps JS (referrer-restricted) | all | no (restricted) |
| GOOGLE_MAPS_SERVER_KEY | Geocoding, Time Zone, Places | all | yes |
| ELEVENLABS_API_KEY | Voice | all | yes |
| PLAID_CLIENT_ID, PLAID_SECRET, PLAID_ENV=sandbox | Plaid | all | yes |
| NEXT_PUBLIC_LOGO_DEV_TOKEN | Logo CDN | all | no (publishable) |
| VERCEL_AUTOMATION_BYPASS_SECRET | Smoke tests against previews (D-131) | local only | yes |
| ENCRYPTION_KEY | AES-256-GCM key for Plaid tokens | all | yes |
| APP_URL | Absolute links in email | all | no |
| INTEGRATIONS_MODE=fake | Deterministic vendors for tests (D-079) | CI and e2e only | no |

Feature flags: plain env flags (`FEATURE_VOICE`, `FEATURE_PLAID`, `FEATURE_OFFERS`) ; all three are on in production (D-130).

### 8.2 Testing strategy
| Level | Tool | Covers | Runs where / when |
|---|---|---|---|
| Unit | Vitest | `lib/domain`: periods, buckets (AC-13.8–13.12), allocation rule, lifecycle, FX, metrics, reports, limits; Zod schemas; 80% line floor on lib/domain | Local + every PR |
| Component | Vitest + React Testing Library | Client components (forms, toggles, list controls) | Every PR |
| Integration | Vitest against a real Neon test branch | lib/data, Server Actions, ownership (cross-user), DB constraints (overlap, immutability trigger), import pipeline with fixtures | Every PR, on the Neon `ci` branch |
| E2E | Playwright (+ @axe-core/playwright, light and dark; desktop + mobile projects) | Every phase's exit criteria and key flows § 5.3 of the spec | Every PR against a local production build in CI (D-074) |
| Smoke | Playwright subset (login, dashboard, create transaction) | Prod health | By hand after a production deploy (`pnpm test:smoke`) |
| AI checks | Fake agents in CI; one-off live runs | Code around each agent; accuracy before a release (§ 5.2) | Every PR; live runs by hand |

External services in tests: every vendor, Plaid and Claude included, is replaced by a deterministic fake (`INTEGRATIONS_MODE=fake`, D-079, D-121); real ones are checked by hand. E2E tests sign up their own users (unique emails). Rule: every `AC-xx.y` has at least one automated test whose name starts with its ID.

### 8.3 CI/CD pipeline
GitHub Actions on `pull_request`: install (pnpm, cached) → lint (ESLint, including a rule banning hex colors and raw Tailwind color classes in components, AC-02.3) → typecheck (`tsc --noEmit`, strict) → unit + component → integration (Neon `ci` branch, migrations applied) → build the app and run Playwright e2e against that local production build on the Neon ci branch (D-074). The same suite runs against a preview or prod URL by setting PLAYWRIGHT_BASE_URL. CI runs on Node 24 (D-077). Branches are short-lived → PR → merge to `main` (D-065). The checks aren't enforced by GitHub yet (§ 11.1); the production approval gate is the user's merge.

### 8.4 Deployment and rollback
1. If the PR has a migration (additive only), it's applied to Neon `main` by hand, with the user's approval, after CI passes and before the merge.
2. The user merges; Vercel builds and deploys prod (atomic switch).
3. The release is checked on the live site: the smoke test or the changed feature, and Vercel's runtime errors.
Rollback: Vercel "Instant Rollback" to the previous deployment (schema stays compatible because migrations are additive); data mistakes → Neon point-in-time restore to a new branch, then promote it (runbook in deploy).

## 9. Observability and operations
- **Logs:** structured JSON via a small `logger` (`[component/function]` prefix per constitution), userId only, no PII or amounts; Vercel runtime logs (Hobby retention is short; check in deploy).
- **Errors:** PostHog error tracking (client + server) and `agent_logs` for agents.
- **Metrics / alerts:** owner emails at 50% and 80% of the AI cap, when `AI_OWNER_EMAIL` is set. Other limits (Neon storage, Resend, Places) are checked in the vendors' dashboards.
- **Product analytics:** PostHog events (AC-27.1).
- **Runbook:** `docs/deploy/deploy-runbook.md` (deploy, smoke test, rollback, restore, secret rotation, deployment log).

## 10. Cost estimate
| Item | ENV-staging / month | ENV-prod at launch / month | ENV-prod at 12 months / month | Source |
|---|---|---|---|---|
| Vercel (app, functions, Blob, schedules) | n/a (no staging) | $20 Pro while the eve agents stay (D-135) | $0 on Hobby once the eve agents are replaced, else $20 | vercel.com/pricing |
| Neon Free (DB + Auth) | n/a | $0 | $0 (≈ 200 MB of 1 GB) | neon.com/pricing |
| Claude API | n/a | ≈ $1.78 | ≈ $17.80 uncapped → **$10 cap** | platform.claude.com pricing |
| Resend Free | n/a | $0 | $0 (~15 digests/day + resets, of 100/day) | resend.com/pricing |
| PostHog Free | n/a | $0 | $0 (well under 1M events) | posthog.com/pricing |
| Google Maps | n/a | $0 | $0 within free calls + daily quotas | mapsplatform.google.com/pricing |
| ElevenLabs Free | n/a | $0 | $0 (15 min/month) | elevenlabs.io/pricing |
| Plaid Sandbox, Frankfurter, Logo.dev | n/a | $0 | $0 | vendor sites |
| GitHub + Actions | n/a | $0 | $0 (public repo) | github.com |
| Domain | n/a | $0 (already owned) | $0 | D-067 |
| **Total** | — | **≈ $21.78** (≈ $1.78 without Pro) | **≤ $10** on Hobby, ≤ $30 on Pro | |

What breaks first as load grows: (1) the AI cap above ≈ 45 active users (non-essential AI pauses before the month ends) → raise the cap or move the Offer Scout to monthly (option C); (2) returning to Hobby: 12 functions per deployment, no commercial use, 4 h active CPU; (3) Neon 100 CU-hours → move to Launch (pay per use); (4) Resend 100/day → spread digests further or upgrade; (5) ElevenLabs 15 minutes → text-only fallback already in place.

## 11. Risks, spikes and open questions
| ID | Risk / question | Impact | Mitigation / next step |
|---|---|---|---|
| R-01 | eve on Hobby | Resolved in P0 | eve embeds in the Next.js app with `withEve` from `eve/next` (the agent runs as a separate Vercel service on the same domain under `/eve/v1/*`; its directory is `agent/`). Schedules use Vercel Schedules (beta); Hobby allows at most one run per 15 min, so the daily dispatcher fits. Agent runs are stored in Vercel Workflow (free allowance not verified; watch it). eve has no Batch API wrapper, so weekly batches call the Anthropic SDK directly from the dispatcher. Model: `anthropic("claude-haiku-5-5")` from `eve/models/anthropic` with ANTHROPIC_API_KEY (direct, not AI Gateway). Server code calls the agent with `Client` from `eve/client`. Pin eve to a version ≥ 1 day old (pnpm release-age policy). |
| R-02 | Neon Auth capabilities | Resolved | Each Neon branch has its own Neon Auth instance and users. Production uses its own Google client and Resend as the sender; its trusted domain must be the live site, or sign-up is refused. |
| R-03 | Statement extraction accuracy on Haiku 5.5 | Mostly resolved | Spike and P6 passed; a real Citi CSV first read 0 of 406 rows and now reads all 406 after D-133. Formats not seen yet can still fail, with the reason shown |
| R-04 | AI cap reached above ≈ 45 users (at 100: pause ≈ day 14, essential AI stops ≈ day 25) | Features pause | Owner alerts; documented levers (raise the cap, Scout option C) |
| R-05 | Vercel Hobby is for non-commercial use and allows 12 functions per deployment | Deploys refused | On Pro while the eve agents stay (D-132, D-135) |
| R-06 | Google Maps needs a billing account; misconfigured quotas could incur charges | Unexpected cost | Per-API daily quotas + budget alert of $1 in Google Cloud; Places cache |
| R-07 | Frankfurter coverage for some currencies/dates | Unallocatable foreign transactions | Fallback rule (§ 5.1); manual rate entry as a later option |
| R-08 | Neon Free restore window may be short | Data recovery limits | Check in deploy; accept for MVP |
| R-09 | PostHog error-tracking free allowance not verified | Error visibility | Verify in P1; fallback: Vercel logs + `agent_logs` |
| R-10 | Not verified: whether the Anthropic console allows a $10 monthly spend limit | If not, the app meter is the only cap | Check when creating the key (deploy); keep the app meter authoritative either way |
| R-11 | Instant Rollback not exercised | Runbook | Earlier production deployments are available as rollback targets in Vercel; the steps are in the runbook |
| R-12 | Prompts over 100k tokens cost 5× on Haiku 5.5 | AI cost estimates invalid | Token-tier guardrail (§ 5.3) with a unit test on the request builder |

### 11.1 Planned, not in place
| Item | Today | Next step |
|---|---|---|
| eve agents on Hobby | Five services need at least 9 functions and the app 4, over Hobby's 12, so the team is on Pro (D-132) | They stay, on Pro, until the user decides otherwise (D-135). Replacing them with direct Claude calls would allow Hobby again |
| Seed data and automated live AI evals | Not built | Only if needed |
| Website suggestions for Plaid imports | Not looked up on import | "Complete details" covers them (D-134) |

## 12. Build guidance
- **Project structure:**
```
app/                 # routes (public), (auth), (app)/dashboard, budgets, … ; app/api/**/route.ts
actions/             # Server Actions, camelCase files (budgets.ts, transactions.ts, …)
agents/              # five eve services: analyst, budget-builder, document-extractor, profile-assistant, transaction-allocator
components/ui/       # shadcn primitives (only place with an index barrel)
components/<feature>/ # PascalCase components, one per file
lib/domain/          # pure rules (no I/O) — unit-tested
lib/data/            # Drizzle queries, userId-scoped — integration-tested
lib/agents/          # agent adapters, prompts, the Offer Scout and batches (server-only)
lib/imports/         # the statement import run
lib/integrations/    # one adapter per vendor (server-only)
lib/mock/            # homepage sample and fake Places data
db/schema/ db/migrations/
styles/tokens.css    # the only place colors/fonts/radii are defined
tests/unit tests/integration tests/e2e
ui-registry.md       # living component registry (constitution)
```
- **Foundation order (P1):** repo + GitHub + Vercel project + Neon integration → strict tsconfig, ESLint rules (no hex colors, `@/` imports), Vitest/Playwright/CI → tokens + theme → shell + nav → Neon Auth + proxy + password-age gate → `agent_logs`, `usage_counter`, `job_run` tables → PostHog. Run spikes R-01 and R-02 in P1.
- **Infrastructure by phase:** P1 Neon, Auth, PostHog, CI; P2 Blob (avatars), Claude (AG-08), Maps JS + Geocoding + Time Zone; P3 Logo.dev; P4 bucket engine (no new infra); P5 Frankfurter, AG-07 receipts, rule allocation; P6 AG-07 statements (spike R-03 first); P7 @react-pdf; P8 eve schedule/dispatcher, Batch API, AG-01–05, AI meter; P9 Places, ElevenLabs, AG-06 web tools, Resend digest, Plaid Sandbox.
- Always read the current docs (Next.js 16, Neon Auth, eve, Drizzle, Vercel Blob) through Context7/MCP before using an API (constitution).

## 13. Decision index
| D-xxx | Topic | Decision |
|---|---|---|
| D-001 | Backend | Vercel + Marketplace (Neon) |
| D-004 | Web research | No Browserbase; Claude web tools |
| D-005 | Plaid | Sandbox only, P9 |
| D-029 | Agent model | Claude Haiku 5.5, weekly + refresh |
| D-036 | Missing artifacts | agent_logs, ui-registry, eve + scheduler |
| D-049 | Scale | 10 → 100 users |
| D-050 | Budget | $0 except AI tokens |
| D-051 | Vercel plan | Hobby, Pro when public (now Pro, D-132) |
| D-052 | Region | US East |
| D-053 | DB + auth | Neon Postgres + Neon Auth |
| D-054 | ORM | Drizzle |
| D-055 | Files | Vercel Blob private |
| D-056 | Style | Modular monolith |
| D-057 | Offer Scout cost | Known pages + ≤ 2 searches/week |
| D-058 | Analysts cost | Code computes, AI explains, batch, skip unchanged |
| D-069 | AI guardrail | $10 cap, pause non-essential at 80% (supersedes D-059) |
| D-070 | Statements | Prefer CSV/XLSX (code-parsed), PDF allowed |
| D-060 | FX | Frankfurter |
| D-061 | Voice | ElevenLabs free + text fallback (speech-to-text only, D-120) |
| D-062 | Logos | Logo.dev + initials |
| D-063 | Scheduling | One daily dispatcher |
| D-064 | Environments | dev, preview per PR, prod |
| D-065 | CI/CD | GitHub Actions, PRs into main |
| D-066 | Testing | Vitest, Neon test branch, Playwright + axe |
| D-067 | Domain | Subdomain of the user's own domain |
| D-068 | Security & ops | Zod, userId scoping, encrypted Plaid tokens, rate counters, PostHog errors, Maps quotas, Neon PITR |
| D-076 | Analytics | One PostHog project, `env` on every event |
| D-077 | Node.js | 24 locally and in CI |
| D-078 | Agent hosting | eve services called by the server with a token |
| D-079 | Tests | Deterministic fakes for every vendor |
| D-080, D-081 | Profile | Code-led assistant chat; avatars under a per-user prefix |
| D-083, D-089, D-094 | Ledger | NO ACTION references, allocated ⇔ bucket, converted amounts stored |
| D-102, D-104, D-133 | Statements | Staged review; model maps columns, data decides |
| D-108 | Charts | shadcn Charts (Recharts) |
| D-113, D-114 | Agents | Suggestions in batches; forecast by pace |
| D-119 | Schedule | Vercel Schedules, private function |
| D-120, D-124 | Voice | Speech-to-text, 15 minutes a month |
| D-121, D-126, D-127 | Plaid | Fake in CI, Server Actions, up to 5 banks, bank and credit accounts |
| D-122, D-123 | Offers | Direct API calls; weekly digest only when there is news |
| D-128 | Previews | Neon `ci` branch |
| D-129 | CSP | In `next.config.ts`, without nonces |
| D-130, D-131 | Launch | P9 features on; smoke bypass secret |
| D-132, D-135 | Vercel plan | Pro while the eve agents stay |
| D-134 | Brand details | AG-07 suggests websites, checked in code, reviewed by the user |
| D-153, D-154 | Several statements | One import per file, matched again at review; order doesn't change the balance |
