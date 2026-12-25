# Budgety — Deploy runbook
> Based on: architecture-design-draft-0.10 · last updated 2026-12-25 by fstack-documentation (PRs #30 and #31 recorded; no pending migration)

## Environments
| Env | Provider / region | URL | Branch / trigger | Resources | Approx. cost / month |
|---|---|---|---|---|---|
| Local dev | your machine | http://localhost:3000 | `pnpm dev` | Neon dev branch (`ep-noisy-lab…`), `.env.local` | $0 |
| Preview | Vercel `iad1` (Washington, D.C.) | `https://budgety-fstack-git-<branch>-gustavo-sanchezs-projects.vercel.app` (Vercel Authentication) | every push to a PR branch | Neon `ci` branch (`ep-muddy-mode…`) + its Neon Auth (D-128) | included |
| Production | Vercel `iad1` + Neon `main` (AWS us-east-1) | https://budgety.gustavosanchez.dev (`budgety-fstack.vercel.app` redirects here, 308) | merge to `main` | Neon `main` (`ep-billowing-wildflower…`) + Neon Auth, Vercel Blob (private), schedule `daily-dispatch` (09:00 UTC) | Vercel Pro $20 (D-132, D-135) · Neon, Resend, PostHog free tiers · Claude capped at $10 (`AI_MONTHLY_CAP_USD`) · Plaid sandbox, Google Maps and ElevenLabs within free allowances |

Vercel team: `gustavo-sanchezs-projects` (Pro). Project: `budgety-fstack`.

## Deployment diagram
How a change reaches each environment. Steps marked "by hand" are not automated. Dashed arrows are the databases each environment uses.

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

## Access
- **Vercel:** dashboard, the Vercel MCP, or the CLI. Use `pnpm dlx vercel@69.4.0 …` (the global CLI is older). Log in with `! vercel login`.
- **Neon:** the production project lives in the **Vercel-managed** Neon organization. Open it from Vercel → Storage → the Neon store → "Open in Neon". The Neon MCP and API keys for your personal organization can't see it.
- **GitHub:** `gh` (repo `gusanchefullstack/budgety-fstack`). Repository secrets are set by you with `! gh secret set …`.
- **Google Cloud:** project with the Maps keys and the production OAuth client (`Budgety production`).
- **Resend, PostHog, Plaid, ElevenLabs, Anthropic:** their dashboards. Keys live only in Vercel and your local env files.

## Configuration
Names only. Values live in Vercel (Production and Preview) and in git-ignored local files. Never print them or commit them.

| Env var | Purpose | Envs | Where it's stored |
|---|---|---|---|
| `DATABASE_URL`, `DATABASE_URL_UNPOOLED` | Postgres (pooled / direct for migrations) | prod, dev: Neon integration; preview: Neon `ci` | Vercel (integration for prod/dev, sensitive vars for preview) |
| `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL`, `NEON_AUTH_COOKIE_SECRET` | Neon Auth for the branch | all | Vercel |
| `APP_URL` | Links in emails and redirects | prod (`https://budgety.gustavosanchez.dev`), preview per branch | Vercel |
| `ANTHROPIC_API_KEY`, `AI_MONTHLY_CAP_USD`, `AI_OWNER_EMAIL` (production, set 2026-12-19) | AI agents and the cost cap / cap alerts | prod, preview | Vercel |
| `EVE_SERVICE_TOKEN` | App → eve agent services | prod, preview (different values) | Vercel (sensitive) |
| `ENCRYPTION_KEY` | Encrypts Plaid access tokens at rest | prod, preview (different values) | Vercel (sensitive). Rotating it orphans stored bank links: users must reconnect |
| `RESEND_API_KEY`, `EMAIL_FROM` | Email | prod, preview | Vercel |
| `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST`, `POSTHOG_PERSONAL_API_KEY`, `POSTHOG_PROJECT_ID` | Analytics and usage reads | prod, preview | Vercel |
| `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY` | The map in the browser | prod, preview | Vercel. Website restriction: the site's domains (+ localhost) |
| `GOOGLE_MAPS_SERVER_KEY` | Geocoding, Time Zone, Places (New), called from the server | prod, preview | Vercel. **A separate key**: no application restriction (Google refuses referrer-restricted keys from servers), API restriction to those three APIs |
| `NEXT_PUBLIC_LOGO_DEV_TOKEN` | Merchant logos | prod, preview | Vercel |
| `PLAID_CLIENT_ID`, `PLAID_SECRET`, `PLAID_ENV` (`sandbox`) | Bank links | prod, preview | Vercel |
| `ELEVENLABS_API_KEY` | Voice input | prod, preview | Vercel |
| `BLOB_READ_WRITE_TOKEN` | Receipt and statement uploads | prod, preview | Vercel Blob integration |
| `FEATURE_OFFERS`, `FEATURE_PLAID`, `FEATURE_VOICE` | Feature flags (`1` = on; D-130) | prod, preview | Vercel |
| `VERCEL_AUTOMATION_BYPASS_SECRET` | Lets the smoke test reach protected previews (D-131) | local only | `.env.test.local` (git-ignored); the secret itself lives in Vercel → Deployment Protection |

Not set on purpose: `CRON_SECRET` (the schedule targets a private function), `INTEGRATIONS_MODE` (fake mode is only for tests and CI).

Outside env vars:
- Neon Auth (`main`): your own Google OAuth client, Resend SMTP, trusted domain `https://budgety.gustavosanchez.dev`.
- Neon Auth (`ci`): trusted domain for the preview URL.
- Google Cloud: the OAuth redirect URI `…/neondb/auth/callback/google` of the `main` branch; the Maps browser key allows `https://budgety.gustavosanchez.dev/*`.

## Infrastructure as code
- `vercel.json`: framework `nextjs`, the private `api/jobs/dispatch` function and its `daily-dispatch` schedule. Applied by every deploy.
- `next.config.ts`: the CSP and security headers (D-129); the Vercel toolbar is allowed on previews only. `withEve` builds the five agents as their own services.
- `db/migrations/`: Drizzle migrations, applied by hand (below).

Project settings that live only in Vercel (not in the repo): environment variables, the custom domain and the `budgety-fstack.vercel.app` → custom domain redirect, Deployment Protection (Vercel Authentication on all except custom domains), and the automation bypass secret.

**Function limit:** the five eve agents deploy as services that need at least 9 functions; the app itself needs 4. That exceeds Hobby's 12 per deployment, so the team is on Pro (D-132) for as long as the agents stay (D-135). Before going back to Hobby, replace eve with direct Claude calls, or every deploy fails with `exceeded_serverless_functions_per_deployment`.

## Deploy
**Preview** (automatic): push a branch and open a PR. Vercel builds it against the Neon `ci` branch, and CI runs lint, typecheck, unit, integration, e2e and build.

**Production:**
1. If the release adds migrations, generate them in the PR (`pnpm db:generate --name <change>`), apply them to the `ci` branch, and check the preview.
2. Apply them to production **before** merging. Do this only when they're backward compatible with the running version; otherwise plan a two-step change. Pass the production URL for this one command only, never writing it to a file:
   ```bash
   # values come from `vercel env pull` into a temporary file you delete right after
   MIGRATION_DATABASE_URL="<prod DATABASE_URL_UNPOOLED>" pnpm db:migrate
   ```
3. Check the columns or tables are there, then merge the PR into `main`. Vercel deploys production.
4. Run the smoke test (below).

`main` is protected (D-143): GitHub allows a merge only after `checks` and `e2e` pass, also for the owner, and refuses direct pushes of untested commits. If GitHub Actions is down and a fix can't wait, change the rule under Settings → Branches, then turn it back on.

## Smoke test
After every deploy:
```bash
PLAYWRIGHT_BASE_URL=https://budgety.gustavosanchez.dev pnpm test:smoke
# preview: PLAYWRIGHT_BASE_URL=<preview URL> pnpm test:smoke   (uses the bypass secret from .env.test.local)
```
It checks headers, public pages without CSP violations, then sign-up → onboarding → dashboard and main screens → account deletion, with no console errors. Against production, the signed-in CSP check skips itself (it seeds the test database); the smoke flow covers those screens.

Then by hand: sign in with Google on the live site; open the map, Plaid Link and the microphone once if those areas changed; check Vercel → Logs for errors.

## Rollback
- **App:** Vercel → Deployments → the last good production deployment → **Instant Rollback**, or `pnpm dlx vercel@69.4.0 rollback <deployment-url-or-id>`. Instant, no rebuild. The schedule follows the deployment that is current.
- **Database:** migrations only go forward. Prefer additive migrations, so an app rollback still works on the newer schema. To undo a bad migration, write a new one that reverses it. For data loss, use Neon's point-in-time restore on `main`: create a branch from a timestamp before the change, check it, then restore (Neon console → Branches → Restore).
- **Settings:** env var changes take effect on the next deploy. Redeploy the previous deployment after reverting a variable.

## Operations
- **Logs and errors:** Vercel → Logs / Observability (runtime errors). App-level agent failures are in the `agent_logs` table.
- **Analytics:** PostHog (us.i.posthog.com).
- **AI cost:** capped at `AI_MONTHLY_CAP_USD` ($10); non-essential AI pauses at 80% (D-069). Cap alerts go to `AI_OWNER_EMAIL`.
- **Backups:** Neon keeps history on `main` for point-in-time restore (window depends on the Neon plan).
- **Secret rotation:** create the new key at the provider, set it in Vercel (`vercel env add NAME --environment production --force --sensitive` with the value on stdin), redeploy, then revoke the old key. Don't rotate `ENCRYPTION_KEY` without a re-encryption step.
- **Scheduled job:** Vercel → Schedules → `daily-dispatch` for history; `vercel schedules invoke daily-dispatch` runs it now.
- **Billing:** Vercel Pro is billed monthly. Set a spend limit under Settings → Billing.

## Deployment log
| Date | Env | Version / commit | Migrations | Result | Notes |
|---|---|---|---|---|---|
| 2026-12-18 | Preview | `bbf8c17` (deploy-prod) | — | Failed | Hobby function limit (12) exceeded by the eve agents; team moved to Pro (D-132) |
| 2026-12-18 | Preview | `4bf289a` (deploy-prod) | 0000–0010 already on `ci` | Smoke passed (3/3) | CSP allows the Vercel toolbar on previews |
| 2026-12-18 | Production | `4f83396` (merge of PR #12), `dpl_Bn39vCVKxZBvzBz9Bq5HoGctxsEd` | 0000–0010 applied to Neon `main` | Smoke passed (2 passed, 1 skipped) | First release. Sign-up first refused (`INVALID_ORIGIN`) until the trusted domain was fixed. No earlier production deployment to roll back to |
| 2026-12-19 | Production | `f94a5e3` (redeploy), `dpl_AMutE9hhnAhektkAvusmKk8eEPtt` | — | Address lookup checked in the live app | New server-only Google key: the shared key's website restriction made Google refuse geocoding, timezone and Places from the server |
| 2026-12-19 | Production | `8fb9b1a` (PR #14), `dpl_CpDykCWyECCCd6yoidRkKaFiF4HB` | — | Live; smoke test not run | Logs Google's real error status |
| 2026-12-19 | Production | `e64ce27` (PR #15), `dpl_J3co8pAuWotKw6NLxnxhg8S4yiFJ` | — | Smoke passed; real statement upload through Blob reached review | The launch CSP blocked browser uploads to Vercel Blob; fixed. Uploads now time out after 2 minutes and show progress |
| 2026-12-19 | Production | `d717505` (PR #16), `dpl_mMNKfDRMwY6UsT8R2zPbaKZM9f9r` | — | Live; no app change | Smoke tests send the bypass header to previews only |
| 2026-12-19 | Production | `5b427f7` (PR #17), `dpl_EFnTRvFzx9REUKJ713CiYviAptqN` | — | Live; replaced by PR #18 within the hour | The date order of a CSV comes from its data |
| 2026-12-19 | Production | `38b6f3e` (PR #18), `dpl_89BhE8rfLah6pGLQHkvEbbR7idWB` | — | Real import read 406 of 406 rows; smoke test not run | More bank export formats (D-133) |
| 2026-12-19 | Production | `cdac0bd` (PR #19), `dpl_E9ox57mgqdX6ob1jPAdfaCVY6Pmi` | 0011 applied to Neon `main` before the merge | Real import read 406 of 406 rows and no runtime errors; smoke test not run | Website, country and city suggestions (D-134) |
| 2026-12-19 | Production | `69eddf8` (PR #20), `dpl_4mGXgiDNv1PbsiAnmETQ9QQtH8sC` | — | Smoke passed (2 passed, 1 skipped); the three icon files match the repo | New favicon, project records |
| 2026-12-19 | Production | `dd57604` (PR #21), `dpl_H3iu5uzL2f9sSufqm3DQruYSfBqL` | — | Smoke passed (2 passed, 1 skipped) | Documentation only |
| 2026-12-19 | Production | `78cc53e` (PR #22), `dpl_JC5w3cpSv7uMYSiq3Bxin63ZhbgC` | — | Smoke passed (2 passed, 1 skipped) | Report exports counted, alerts without a budget, readable AI-paused notice |
| 2026-12-19 | Production | `c438822` (PR #23), `dpl_3iEwafQE7M7gE7zs4UsLN3tYLirm` | — | Smoke passed (2 passed, 1 skipped) | An icon beside every menu option (D-139) |
| 2026-12-20 | Production | `c466e61` (PR #24), `dpl_GUBEHsuxX77FmXRsFVhCXQAAJ34G` | — | Smoke passed (2 passed, 1 skipped) | Early and quick list filters kept, budget names at tablet width |
| 2026-12-20 | Production | `fe35202` (PR #25), `dpl_5faLsivVRZ3VW7LiVVm6NbmnWDqe` | — | Smoke passed (2 passed, 1 skipped); no runtime errors | Specs 0.3; Transactions has no Pending tab |
| 2026-12-20 | Production | `4ff077c` (PR #26), `dpl_4a7wrP52qGHar7zoKuZxFEjWDSPo` | — | Smoke passed (2 passed, 1 skipped); no runtime errors | Transfers detected when importing statements (D-144) |
| 2026-12-21 | Production | `6ab1990` (PR #27), `dpl_EK4CKtoYHpA4rvG3fps6B4EJNk7t` | — | Smoke passed (2 passed, 1 skipped); no runtime errors | Daily clean-up of old AI records (D-146) |
| 2026-12-22 | Production | `ff5af87` (PR #28), `dpl_7gEWkLmCsY63H32MBq1rTKReR8rg` | 0012 (applied before the merge) | Smoke passed (2 passed, 1 skipped; walks the new setup); no runtime errors | First-login setup (D-147) |
| 2026-12-22 | Production | `32e4707` (PR #29), `dpl_2BAL6ZC5c6uWUmWv4YFRrZpJpxgM` | — | Live; smoke test not recorded | Documentation only |
| 2026-12-24 | Production | `ce506b2` (PR #30), `dpl_7gu4ZKVCYb8dv9VsxsA74T96QKgB` | 0013 (applied before the merge) | Live; smoke test not recorded; no runtime errors | Tree-style budget (D-148 – D-150, D-152) |
| 2026-12-25 | Production | `725aa12` (PR #31), `dpl_H87gDt2sQs8nMQ9rzSS7HPwNBn3U` | — | Live; home and login redirect checked, no runtime errors; smoke test and a real multi-file upload not run | Several statements at once, balance fix (D-153, D-154) |

## Data changes by hand
| Date | Env | What | Why |
|---|---|---|---|
| 2026-12-19 | Production | Deleted one import: 1 account, 406 transactions, 106 providers, 4 payors, 3 import jobs. Favorites, profile and AI usage kept | Requested by the user, to test the import again from scratch |
