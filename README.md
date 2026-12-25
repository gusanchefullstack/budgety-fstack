# Budgety

An AI-assisted budgeting app for one person's money, across countries and currencies. Plan what you expect to earn and spend, import your bank statements, and see whether you will reach your savings goal.

[![CI](https://github.com/gusanchefullstack/budgety-fstack/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/gusanchefullstack/budgety-fstack/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
![Next.js 16](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)

**Live:** https://budgety.gustavosanchez.dev

<!-- fstack:status -->

**Status (2026-12-25):** 28 of 28 features complete · 167 of 167 acceptance criteria verified by tests · 645 automated tests passing. Details: [progress page](docs/build/build-dashboard.html) (download it and open it in a browser), [build log](docs/build/build-log.md).

<!-- /fstack:status -->

## Table of contents

- [Why the app?](#why-app)
- [Features](#features)
- [How it works](#howitworks)
- [Screenshots](#screenshots)
- [Architecture](#architecture)
- [Deployment](#deployment)
- [Installation](#installation)
- [Quick Start](#quick-start)
- [Environment Variables](#environment-variables)
- [API Reference](#api-reference)
- [Project Structure](#project-structure)
- [Contributing](#contributing)
- [Tests](#tests)
- [Roadmap](#roadmap)
- [What I Learned](#what-i-learned)
- [License](#license)
- [Credits](#credits)
- [Author](#author)

<a id="why-app"></a>

## Why the app?

A list of past expenses tells you where the money went, not whether you are on track. Budgety starts from a plan: a savings goal, the income you expect and the expenses you expect, each with its dates. Every real transaction is matched to one of those expected amounts, so you can see early when a month is drifting.

Keeping a budget like that by hand is tedious, so AI does the repetitive part: reading statements, drafting the budget, suggesting where a transaction belongs. Code does the arithmetic, and nothing the AI reads or suggests changes your records until you approve it.

<a id="features"></a>

## Features

**Plan**

- Budgets of up to a year with a savings goal and a monthly amount per category, started from your history (drafted by AI for you to approve when there is little of it) or empty, with optional details such as rent on the 1st.
- Several currencies, converted at the historic rate of each transaction's date.

**Record**

- Import PDF, CSV and XLSX statements up to 10 MB each, several at once. You review the accounts, transactions and duplicates found before anything is saved.
- Card payments and moves between your accounts are recognised when importing: the second statement joins the payment already saved into one transfer, so it isn't counted as income and expense.
- Scan a receipt from a photo, or enter transactions by hand.
- Connect up to five banks through Plaid. This uses Plaid's Sandbox, so only its test banks work.
- Website, logo, country and city suggestions for the companies in your statements, for you to review.
- Automatic matching of transactions to the budget, with AI suggestions for the ones that need a decision.

**Understand**

- A dashboard with progress toward the goal, plan against reality, and alerts.
- Seven reports, including a money flow diagram, with PDF export.
- AI analysis, forecast and advice every week, or on request up to five times a day.

**Save**

- Offers from your favorite providers, found weekly and summarized by email.
- Suggestions of providers near your home or job.

It also has Google and email sign-in, light and dark themes, a mobile layout, a profile assistant you can talk to, and full account deletion.

<a id="howitworks"></a>

## How it works

1. **Sign up** and tell Budgety where you live, so it can set your timezone.
2. **Import your statements**, the first setup step, several at once if you like. Code reads CSV and XLSX files, and the AI only says what each column means. For PDFs, the AI reads the pages.
3. **Review each one**, in any order. Possible duplicates are left out, and you can correct accounts, payors and providers before you confirm.
4. **Check your accounts, payors and providers**, the next setup steps, and add any the statements didn't show.
5. **Create a budget** for the period you choose, with a savings goal, from your history or empty. Put a monthly amount in each category; details such as rent on the first of every month are optional and part of that amount.
6. **Allocate.** Transactions that clearly match an expected payment are assigned to it. The rest wait in "Needs review" with a suggestion to approve or change.
7. **Follow the result** on the dashboard, in the reports and in the weekly analysis.

<a id="screenshots"></a>

## Screenshots

The data shown is invented.

![Budgety dashboard with savings goal progress, income and expenses against the plan, and charts](assets/dashboard.png)

![Money flow report: a diagram of income flowing into the budget and out to each expense category](assets/money-flow.png)

<a id="architecture"></a>

## Architecture

Budgety is one Next.js application. Pages call Server Actions, which apply the rules in a pure domain layer (`lib/domain`, no I/O) and read or write Postgres through one data layer that always filters by user. Five AI agents run as separate services next to the app. Only the server can call them, and they have no access to the database: they receive text and return structured answers. Every outside vendor sits behind its own adapter with a deterministic fake, so the app can be tested without paid services.

**Logical architecture:** the parts and who calls whom.

<!-- fstack:diagram logical -->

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

<!-- /fstack:diagram -->

**Physical architecture:** where each part runs.

<!-- fstack:diagram physical -->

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

<!-- /fstack:diagram -->

The [architecture document](docs/architecture/architecture-design-draft-0.10.md) has the data model, the main sequences, security, costs and risks. The reasons behind each choice are in the [decisions log](docs/decisions.md).

<a id="deployment"></a>

## Deployment

The app runs on Vercel (Washington, D.C.) with a Neon Postgres database in AWS us-east-1. Each pull request gets a preview. All previews share one test branch of the database, so they never touch production data. Merging to `main` deploys production.

<!-- fstack:diagram deployment -->

```mermaid
flowchart TB
  pr["Pull request<br/>from a feature branch"]
  subgraph checks["Before the merge"]
    gha["GitHub Actions<br/>lint, types, unit,<br/>integration, e2e"]
    prev["Vercel preview: iad1<br/>behind Vercel login"]
  end
  ok{"Owner<br/>approves"}
  mig["Apply migrations<br/>by hand, if any"]
  merge["Merge<br/>to main"]
  subgraph prod["Production: Vercel Pro, iad1"]
    web["Next.js app, 5 eve agents,<br/>daily schedule"]
  end
  smoke["Check the live site<br/>by hand"]
  subgraph neon["Neon: AWS us-east-1"]
    cidb[("ci branch")]
    maindb[("main branch")]
  end
  pr --> gha
  gha --> ok
  pr --> prev
  prev --> ok
  ok --> mig --> merge -->|"Vercel deploys"| web --> smoke
  smoke -->|"problem: Instant Rollback, by hand"| web
  checks -.-> cidb
  mig -.-> maindb
  web -.-> maindb
```

<!-- /fstack:diagram -->

The [deploy runbook](docs/deploy/deploy-runbook.md) covers configuration, migrations, smoke tests, rollback and the history of deployments.

<a id="installation"></a>

## Installation

You need:

- [Node.js 24](https://nodejs.org). The AI agents refuse to build on older versions.
- [pnpm 12](https://pnpm.io).
- A free [Neon](https://neon.com) project with **Neon Auth** turned on. Turn it on before you run the migrations, because the tables refer to its users.

```bash
git clone https://github.com/gusanchefullstack/budgety-fstack.git
cd budgety-fstack
pnpm install
```

Create `.env.local` with these variables. With `INTEGRATIONS_MODE=fake`, every paid service is replaced by a local stand-in, so no other key is needed.

```bash
DATABASE_URL=              # Neon: pooled connection string
DATABASE_URL_UNPOOLED=     # Neon: direct connection string
NEON_AUTH_BASE_URL=        # Neon: Auth > Configuration
NEON_AUTH_COOKIE_SECRET=   # any long random string: openssl rand -base64 32
APP_URL=http://localhost:3000
INTEGRATIONS_MODE=fake
```

Then create the tables:

```bash
pnpm db:migrate
```

<a id="quick-start"></a>

## Quick Start

```bash
pnpm dev
```

Open http://localhost:3000, choose **Get started** and sign up with an email address. Setup then walks you through importing a statement, your accounts, payors and providers, and a first budget; every step after your contact info can be skipped. There are sample statements in [`spikes/r03/fixtures`](spikes/r03/fixtures).

To use a real service, remove `INTEGRATIONS_MODE` and add its keys from the table below.

<a id="environment-variables"></a>

## Environment Variables

Names only; [.env.example](.env.example) has the same list. "Real services" means the variable is needed once `INTEGRATIONS_MODE` is not `fake`.

| Variable                                              | Purpose                                                              | Needed for                    |
| ----------------------------------------------------- | -------------------------------------------------------------------- | ----------------------------- |
| `DATABASE_URL`                                        | Postgres, pooled connection                                          | Always                        |
| `DATABASE_URL_UNPOOLED`                               | Postgres, direct connection for migrations                           | Migrations                    |
| `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET`       | Sign-in and sessions                                                 | Always                        |
| `APP_URL`                                             | The app's own address, for links and agent calls                     | Always                        |
| `INTEGRATIONS_MODE`                                   | `fake` replaces every vendor with a local stand-in                   | Development and tests         |
| `ANTHROPIC_API_KEY`                                   | Claude, for every AI feature                                         | Real services                 |
| `EVE_SERVICE_TOKEN`                                   | Any long random string; lets the server call the agents              | Real services                 |
| `AI_MONTHLY_CAP_USD`                                  | Monthly AI spending limit, in dollars                                | Optional                      |
| `AI_OWNER_EMAIL`                                      | Who is told at 50% and 80% of that limit                             | Optional                      |
| `BLOB_READ_WRITE_TOKEN`                               | Vercel Blob, for statements, receipts and photos                     | Real services                 |
| `RESEND_API_KEY`, `EMAIL_FROM`                        | Email                                                                | Real services                 |
| `GOOGLE_MAPS_SERVER_KEY`                              | Addresses, timezones and nearby places, from the server              | Real services                 |
| `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY`                 | The map in the browser; restrict it to your domain                   | The map                       |
| `NEXT_PUBLIC_LOGO_DEV_TOKEN`                          | Company logos; initials are shown without it                         | Optional                      |
| `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST` | Product analytics                                                    | Optional                      |
| `POSTHOG_PERSONAL_API_KEY`, `POSTHOG_PROJECT_ID`      | Deletes a person's analytics when they delete their account          | Optional                      |
| `ELEVENLABS_API_KEY`                                  | Voice input                                                          | `FEATURE_VOICE`               |
| `PLAID_CLIENT_ID`, `PLAID_SECRET`, `PLAID_ENV`        | Bank connection; only `sandbox` is accepted                          | `FEATURE_PLAID`               |
| `ENCRYPTION_KEY`                                      | Encrypts the stored bank tokens                                      | `FEATURE_PLAID`               |
| `FEATURE_VOICE`, `FEATURE_PLAID`, `FEATURE_OFFERS`    | Turn each feature on with `true`; off by default                     | Optional                      |
| `DATABASE_URL_TEST`, `DATABASE_URL_TEST_UNPOOLED`     | A separate Neon branch for tests, in `.env.test.local`               | Integration and browser tests |
| `NEON_AUTH_BASE_URL_TEST`                             | Neon Auth of that branch                                             | Browser tests                 |
| `E2E_COOKIE_SECRET`                                   | Fixed cookie secret; a random one is used without it                 | Optional                      |
| `VERCEL_AUTOMATION_BYPASS_SECRET`                     | Lets the smoke test open protected previews                          | Smoke tests on previews       |
| `CRON_SECRET`                                         | Not used: the daily job is a private function with no public address | Never                         |

<a id="api-reference"></a>

## API Reference

Budgety has no public API. Forms use Server Actions (`actions/`), and these routes serve the app's own pages. All of them need the session cookie, except sign-in itself and the daily job: without it, the request is redirected to the login page (`307`).

| Route                                             | Purpose                                                                                 | Errors                         |
| ------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------ |
| `GET /api/reports/{report}/pdf?budget=&from=&to=` | Downloads a report (`r1` to `r7`) as a PDF. The filters are optional.                   | `404` unknown report or budget |
| `POST /api/uploads/statement`                     | Signs a direct upload of a PDF, CSV or XLSX file, up to 10 MB, to the user's own folder | `400` refused                  |
| `POST /api/uploads/receipt`                       | The same for a JPG, PNG, WebP or HEIC photo, up to 10 MB                                | `400` refused                  |
| `GET /api/avatar`                                 | The signed-in user's photo                                                              | `404` no photo                 |
| `GET`, `POST /api/auth/*`                         | Sign-in, sign-up, password reset and sessions, handled by Neon Auth                     | Set by Neon Auth               |
| `/api/jobs/dispatch`                              | The daily job. Vercel Schedules calls it directly; it has no public address.            | Not reachable                  |

<a id="project-structure"></a>

## Project Structure

```
app/            Pages and route handlers
actions/        Server Actions, called from the forms
agents/         The five AI agents, each deployed as its own service
components/     React components by feature; ui/ holds the shadcn/ui primitives
lib/
├── domain/     Budget, allocation, currency and report rules, without I/O
├── data/       Database queries, always limited to one user
├── agents/     Calls to the agents, prompts, the weekly batches
├── imports/    The statement import
└── integrations/  One adapter per vendor, each with a fake for tests
db/             Drizzle schema and migrations
styles/         Design tokens: the only place where colors are defined
tests/          Unit, component, integration and browser tests
spikes/         The experiment that measured how well the AI reads statements
docs/           Spec, architecture, build log, deploy runbook and decisions
mydocs/         The original brief and the engineering rules
```

<a id="contributing"></a>

## Contributing

This is a personal project, but issues and pull requests are welcome.

1. Fork the repository and create a short-lived branch from `main`.
2. Follow the [engineering rules](mydocs/constitution.md). New behavior needs a test.
3. Write commits in the style of the history, for example `fix(imports): read the date order from the column`.
4. Run `pnpm lint`, `pnpm typecheck`, `pnpm format:check` and `pnpm test:unit`.
5. Open a pull request that explains the change. CI runs every test level. It needs the repository's test database, so on a pull request from a fork the integration and browser tests can't pass; the maintainer runs them.

<a id="tests"></a>

## Tests

| Command                 | What it runs                                                                      |
| ----------------------- | --------------------------------------------------------------------------------- |
| `pnpm test:unit`        | Unit and component tests (Vitest, Testing Library)                                |
| `pnpm test:coverage`    | Unit tests, failing if line coverage of `lib/domain` is below 80%                 |
| `pnpm test:integration` | Queries, permissions and the import against a real Neon test branch               |
| `pnpm test:e2e`         | Full journeys on desktop and mobile, with accessibility checks (Playwright, axe)  |
| `pnpm test:smoke`       | A short check of a deployed site: `PLAYWRIGHT_BASE_URL=https://… pnpm test:smoke` |

Tests never call Claude or any other vendor. Each acceptance criterion in the [spec](docs/specs/specs-draft-0.8.md) is linked to the tests that prove it in the [build log](docs/build/build-log.md#test-traceability).

<a id="roadmap"></a>

## Roadmap

- [x] Accounts, sign-in, profile and onboarding
- [x] Budgets, transactions, currencies and receipts
- [x] Statement import from PDF, CSV and XLSX
- [x] Dashboard, seven reports and PDF export
- [x] AI budget drafts, allocation, analysis, forecast and advice
- [x] Offers, voice input and Plaid Sandbox
- [x] Website and logo suggestions for payors and providers
- [x] Card payments and moves between accounts imported once, as transfers
- [x] Automatic clean-up of old AI logs and results
- [x] First-login setup: statements, accounts, payors, providers, then the budget
- [x] Tree-style budgets: a monthly amount per category, started from your history
- [x] Several statements uploaded at once and confirmed in any order

The [architecture document](docs/architecture/architecture-design-draft-0.10.md#111-planned-not-in-place) has the full list of gaps.

<a id="what-i-learned"></a>

## What I Learned

- **Let the data overrule the model.** A real bank export imported 0 of 406 rows, because the AI had mislabeled the date format. Now the code works out date order, decimal separators and signs from the column itself, and all 406 rows are read. The AI is good at saying what a column means and unreliable about how it is written.
- **Fakes can hide a real failure.** The Content Security Policy added for launch blocked statement uploads from the browser to Vercel Blob. The tests passed, because in test mode uploads go to the app itself and never to Blob. Only a real upload on the live site showed it. Uploads now display their progress and give up after two minutes instead of waiting forever.
- **Browser keys don't work on the server.** Google refuses a key restricted by website when a server uses it, and the app was hiding the real error. The fix was two keys with different restrictions, and logging Google's own message.
- **Check platform limits before choosing an architecture.** Five agents as separate services need at least 9 functions and the app 4, above the 12 allowed on Vercel's free plan. The first deployment was refused.
- **Put the important rules in the database.** Overlapping budgets are refused by a Postgres exclusion constraint, and allocated transactions are protected by a trigger, so two simultaneous requests can't get around them.
- **Work done in parallel goes out of date.** Statements uploaded together are read before any of them is confirmed, so each one saw no account, payor or provider yet and would have created its own. The matches saved while reading are now only a first guess, checked again when you open and confirm the review.
- **Fakes still make AI features testable.** Every vendor has a deterministic stand-in, so the whole suite runs without spending money on AI. The real services need their own check by hand.

Useful reading: [Next.js Content Security Policy](https://nextjs.org/docs/app/guides/content-security-policy), [Postgres exclusion constraints](https://www.postgresql.org/docs/current/ddl-constraints.html#DDL-CONSTRAINTS-EXCLUSION), [Neon branching](https://neon.com/docs/introduction/branching).

<a id="license"></a>

## License

[MIT](LICENSE)

<a id="credits"></a>

## Credits

- App: [Next.js](https://nextjs.org), [React](https://react.dev), [Tailwind CSS](https://tailwindcss.com), [shadcn/ui](https://ui.shadcn.com), [Recharts](https://recharts.org), [React PDF](https://react-pdf.org)
- Data: [Neon](https://neon.com), [Drizzle ORM](https://orm.drizzle.team), [Zod](https://zod.dev)
- AI: [Claude](https://www.anthropic.com/claude) by Anthropic, [eve](https://eve.dev), [ElevenLabs](https://elevenlabs.io)
- Services: [Vercel](https://vercel.com), [Plaid](https://plaid.com), [Google Maps Platform](https://mapsplatform.google.com), [Resend](https://resend.com), [PostHog](https://posthog.com)
- Exchange rates by [Frankfurter](https://frankfurter.dev). [Logos provided by Logo.dev](https://logo.dev).

<a id="author"></a>

## Author

**Gustavo Sanchez** · [gustavosanchez.dev](https://www.gustavosanchez.dev)

[![GitHub](https://img.shields.io/badge/GitHub-181717?logo=github&logoColor=white)](https://github.com/gusanchefullstack)
[![LinkedIn](https://img.shields.io/badge/LinkedIn-0A66C2)](https://www.linkedin.com/in/gustavosanchezgalarza/)
[![X](https://img.shields.io/badge/X-000000?logo=x&logoColor=white)](https://x.com/gusanchedev)
[![Bluesky](https://img.shields.io/badge/Bluesky-0285FF?logo=bluesky&logoColor=white)](https://bsky.app/profile/gusanchedev.bsky.social)
[![DEV](https://img.shields.io/badge/DEV-0A0A0A?logo=devdotto&logoColor=white)](https://dev.to/gusanchedev)
[![Frontend Mentor](https://img.shields.io/badge/Frontend_Mentor-3F54A3?logo=frontendmentor&logoColor=white)](https://www.frontendmentor.io/profile/gusanchefullstack)
[![Master.dev](https://img.shields.io/badge/Master.dev-C02D28)](https://master.dev/u/gustavosanchezdev/)
