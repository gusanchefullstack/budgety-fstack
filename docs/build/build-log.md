# Budgety — Build log
> Built from: specs-draft-0.8 · architecture-design-draft-0.10 · no Figma design (D-048)

## Plan
| Phase | Goal | Tasks | Mocked | Real | Exit criteria (how verified) | Status |
|---|---|---|---|---|---|---|
| P0 | Foundations setup & spikes | git + GitHub repo; Next.js 16 + TS strict + ESLint (no raw colors, `@/` imports) + Prettier; shadcn/ui + `styles/tokens.css`; Vitest (unit, component, integration) + Playwright + axe; Neon project via Vercel Marketplace + Drizzle + first migration; `.env.example`; GitHub Actions CI; `ui-registry.md`; spikes R-01, R-02, R-11 | — | tooling | One trivial passing test per level locally and in CI; `pnpm build` green | done |
| P1 | Shell, theme, real auth | F-01, F-02, F-03, F-04, F-27 setup; tables `profile`, `agent_logs`, `usage_counter`, `job_run` | dashboard content | Neon Auth, theme, PostHog | e2e: sign up/in (email; Google manual check), reset, theme on every page, nav | done |
| P2 | Profile & onboarding | F-05, F-06 (text), F-07 UI, F-08; minimal Provider table | Places suggestions | profile, AG-08 on Haiku, Blob avatars, Maps pin/geocode/timezone, settings, deletion | e2e: S-05→S-06→S-07→dashboard; deletion purges | done |
| P3 | Entities | F-09, F-10, F-11, F-12 | — | CRUD, Logo.dev, favorites, list controls | e2e CRUD + search/filter/sort/page on 3 lists | done |
| P4 | Budgets | F-13 | Assisted/Automatic disabled | bucket engine, overlap constraint | unit AC-13.8/13.9 exact buckets; e2e create budget + errors | done |
| P5 | Transactions | F-16, F-17, F-18 (rule + manual Allocate, D-095), F-21 (live, no charts); carried in: transaction-form part of AC-10.4/11.4, transactions list for AC-12.x | screens first on sample data (D-037 check), then wired | transactions + immutability trigger, account balances (D-094), FX (Frankfurter, cached), rule allocation, reversal, Pending confirm (AC-18.5 via DB-inserted pending rows), bucket → its transactions (D-092), receipts (AG-07 on eve, direct Blob upload, HEIC, D-096), live dashboard | e2e: manual expense auto-allocates and updates bucket + dashboard; reversal nets 0; non-matching → Needs review → Allocate; receipt pre-fills (fake AG-07) | done |
| P6 | Statement import | F-19, F-14 | — | AG-07 statements (spike R-03 first), dedupe, Assisted | e2e: csv + pdf fixture import, duplicates skipped | done |
| P7 | Reports | F-22, F-21 charts | — | 7 reports (R7, D-111), @react-pdf | unit report totals; e2e PDF export | done |
| P8 | AI agents | F-15, F-18 agent, F-23–F-25, F-28 | — | eve agents, dispatcher, Batch API, AI meter | e2e Automatic Draft → Approve; Needs review suggestion; 6th refresh refused | done |
| P9 | External integrations | F-07 Places, F-06 voice, F-26, F-20 | — | Places, ElevenLabs, Offer Scout + digest, Plaid Sandbox | real suggestions; voice; offers + digest; Plaid import | done |

## Test traceability
Taken from `build-status.json`, which the progress page is rendered from. Partial: see the feature's note there.

| Criterion | Feature | Test(s) | Status |
|---|---|---|---|
| AC-01.1 | F-01 | e2e tests/e2e/home.spec.ts › AC-01.1 | pass |
| AC-01.2 | F-01 | e2e tests/e2e/home.spec.ts › AC-01.2 | pass |
| AC-01.3 | F-01 | e2e tests/e2e/home.spec.ts › AC-01.3 | pass |
| AC-02.1 | F-02 | e2e tests/e2e/theme.spec.ts › AC-02.1 (dark, light) | pass |
| AC-02.2 | F-02 | e2e tests/e2e/theme.spec.ts › AC-02.2 (toggle + persist; every app screen) | pass |
| AC-02.3 | F-02 | unit tests/unit/noRawColors.test.ts › AC-02.3; eslint no-restricted-syntax rule | pass |
| AC-03.1 | F-03 | e2e tests/e2e/shell.spec.ts › AC-03.1 / AC-03.2 | pass |
| AC-03.2 | F-03 | e2e tests/e2e/shell.spec.ts › AC-03.1 / AC-03.2 | pass |
| AC-03.3 | F-03 | e2e tests/e2e/shell.spec.ts › AC-03.3 | pass |
| AC-03.4 | F-03 | e2e tests/e2e/shell.spec.ts › AC-03.4 | pass |
| AC-03.5 | F-03 | e2e tests/e2e/shell.spec.ts › AC-03.5; unit tests/unit/returnTo.test.ts | pass |
| AC-03.6 | F-03 | e2e shell.spec › every option has an icon | pass |
| AC-04.1 | F-04 | e2e tests/e2e/auth.spec.ts › AC-04.1; unit tests/unit/onboarding.test.ts; integration tests/integration/profile.test.ts | pass |
| AC-04.2 | F-04 | unit tests/unit/password.test.ts › AC-04.2; e2e tests/e2e/auth.spec.ts › AC-04.2 | pass |
| AC-04.3 | F-04 | e2e tests/e2e/auth.spec.ts › AC-04.3; unit tests/unit/authErrors.test.ts › AC-04.3 | pass |
| AC-04.4 | F-04 | e2e tests/e2e/auth.spec.ts › AC-04.4 (starts Google sign-in, returns via /welcome); unit tests/unit/onboarding.test.ts; manual 2026-12-16: Google sign-up on dev → onboarding step 1, Google avatar saved, no password | pass |
| AC-04.5 | F-04 | e2e tests/e2e/auth.spec.ts › AC-04.5 (x2); unit tests/unit/authErrors.test.ts › AC-04.5 | pass |
| AC-04.6 | F-04 | e2e tests/e2e/auth.spec.ts › AC-04.6 (same response, 3600 s token, single use, new password works; sent via Resend SMTP on the ci branch); manual: Neon test email via Resend delivered | pass |
| AC-04.7 | F-04 | unit tests/unit/passwordAge.test.ts › AC-04.7; integration tests/integration/profile.test.ts › AC-04.7; e2e tests/e2e/auth.spec.ts › AC-04.7 | pass |
| AC-04.8 | F-04 | e2e tests/e2e/auth.spec.ts › AC-04.8 | pass |
| AC-05.1 | F-05 | e2e onboarding › contact, import, accounts, payors, providers, then the budget; e2e onboarding › skipping the import … finishing without a budget; e2e smoke | pass |
| AC-05.2 | F-05 | e2e onboarding.spec › AC-05.2 Required on each field | pass |
| AC-05.3 | F-05 | unit contact.test › geocode → fields; e2e full flow (test pin, fields editable); manual: real Google pin on dev | pass |
| AC-05.4 | F-05 | e2e full flow (timezone pre-filled, then changed); manual: real Time Zone API | pass |
| AC-05.5 | F-05 | unit contact › onboardingRedirect (retired step too); integration p2 › setup step only moves forward; e2e onboarding › logging in again lands on the import step; e2e onboarding › D-147 retired assistant step | pass |
| AC-05.6 | F-05 | unit contact.test › phone per country; e2e › invalid phone rejected | pass |
| AC-05.7 | F-05 | e2e onboarding › full setup (imported account listed); e2e onboarding › account added by hand, form open when empty | pass |
| AC-05.8 | F-05 | e2e onboarding › full setup (imported payor listed, one added in place) | pass |
| AC-05.9 | F-05 | e2e onboarding › full setup (providers listed, link to nearby suggestions) | pass |
| AC-05.10 | F-05 | e2e onboarding › full setup (CSV imported, review back to setup, Imported list, no Skip after); e2e onboarding › Skip, I'll add them by hand | pass |
| AC-05.11 | F-05 | e2e onboarding › full setup (Create my budget finishes setup); e2e onboarding › Finish without a budget | pass |
| AC-06.1 | F-06 | e2e onboarding › Profile assistant asks, summarizes and saves | pass |
| AC-06.2 | F-06 | e2e onboarding › Profile assistant asks, summarizes and saves | pass |
| AC-06.3 | F-06 | e2e onboarding › Profile assistant asks, summarizes and saves | pass |
| AC-06.4 | F-06 | unit › voice › token request; month key; integration › p9 › voice minutes; refund; e2e › onboarding › P9 voice input (fake) | pass |
| AC-06.5 | F-06 | e2e onboarding › assistant failure from Profile | pass |
| AC-07.1 | F-07 | e2e onboarding › Providers near you from Providers | pass |
| AC-07.2 | F-07 | e2e onboarding › Providers near you from Providers | pass |
| AC-07.3 | F-07 | e2e onboarding › no address links to the profile | pass |
| AC-07.4 | F-07 | unit › places › AC-07.4 cache key; integration › p9 › AC-07.4 repeat lookup served from places_cache (+ 30-day expiry, failed category retried); e2e › onboarding › AC-07.1 suggestions (fake Places) | pass |
| AC-07.5 | F-07 | e2e onboarding › existing provider marked favorite | pass |
| AC-08.1 | F-08 | e2e profile.spec › fields, photo, assistant re-run, password change + log in | pass |
| AC-08.2 | F-08 | e2e profile.spec › toggles and theme save immediately (reload + DB) | pass |
| AC-08.3 | F-08 | unit › canConfirmDeletion; e2e › button disabled until DELETE | pass |
| AC-08.4 | F-08 | integration p2.test › every FK cascades, all rows gone; e2e › rows gone; manual: Blob files gone on dev; manual: PostHog person deleted on dev (D-082) | pass |
| AC-08.5 | F-08 | e2e › old credentials fail like an unknown account; session ended | pass |
| AC-09.1 | F-09 | e2e entities.spec › AC-09.1 AC-09.2 AC-09.5 (icon src from Logo.dev, intercepted); unit › logoUrl; integration p3 › create; e2e › Brand icons (404 → initials; no name lookup for providers) | pass |
| AC-09.2 | F-09 | unit entities.test › any ISO 4217 code, Currency is required; e2e › Currency is required | pass |
| AC-09.3 | F-09 | integration p3 › delete blocked by transactions, FK blocks raw delete; e2e › AC-09.3 AC-09.4 | pass |
| AC-09.4 | F-09 | integration p3 › archived hidden, Archived filter, not in pickers; e2e › AC-09.3 AC-09.4 | pass |
| AC-09.5 | F-09 | unit › formatMoney de-DE/en-US/ja-JP; e2e › German browser shows 1.234,56 € | pass |
| AC-09.6 | F-09 | e2e entities.spec › AC-09.1 an unknown logo falls back to initials; payors and providers never look up by name | pass |
| AC-10.1 | F-10 | e2e entities.spec › F-10; integration p3 › create/edit; integration brandDetails.test, e2e completeDetails.spec › D-134 suggested details | pass |
| AC-10.2 | F-10 | unit › payor Currency/Category required; e2e › F-10 | pass |
| AC-10.3 | F-10 | integration p3 › delete only without transactions; e2e › F-10 | pass |
| AC-10.4 | F-10 | integration p3 › hidden by default, Archived filter; integration p5 › AC-10.4 / AC-11.4 refused on a new transaction; e2e entities.spec › F-10 | pass |
| AC-10.5 | F-10 | e2e completeDetails.spec › D-134 Complete details; integration brandDetails › fills only blanks, payors too, limits per day; unit brandDetails | pass |
| AC-11.1 | F-11 | e2e entities.spec › F-11; integration p3; integration brandDetails.test, e2e completeDetails.spec › D-134 suggested details | pass |
| AC-11.2 | F-11 | unit › provider Currency/Category required; e2e › F-11 | pass |
| AC-11.3 | F-11 | integration p3 › delete blocked by transactions; e2e › F-11 | pass |
| AC-11.4 | F-11 | integration p3 › archived leaves pickers; integration p5 › AC-10.4 / AC-11.4 refused on a new transaction; e2e entities.spec › F-11 | pass |
| AC-11.5 | F-11 | integration p3 › toggle + Favorites filter; e2e › ★ and Favorites filter | pass |
| AC-12.1 | F-12 | e2e entities.spec › F-12 ×5 lists (debounced search); integration p3 › search incl. % and _; unit › escapeLike | pass |
| AC-12.2 | F-12 | integration p3 › type/currency/category/favorite; integration p5 › AC-12.2 / AC-12.3 type, account, inclusive date range; e2e transactions.spec › date range (status: tabs + Allocation filter) | pass |
| AC-12.3 | F-12 | unit › sort whitelist; integration p3 › name/created/balance; integration p5 › sort by shown name; e2e › Newest first ×5 | pass |
| AC-12.4 | F-12 | unit › sizes 10/20/50; integration p3 › 20 per page + total, clamped page; e2e › 10 per page, page 3, total ×5 | pass |
| AC-12.5 | F-12 | unit › URL round-trip; e2e › reload keeps search and page ×5 | pass |
| AC-12.6 | F-12 | unit › clearFilters; e2e › No matches + Clear filters ×5 | pass |
| AC-13.1 | F-13 | e2e budgets.spec › AC-13.1 – AC-13.8 (Manual checked, Assisted/Automatic disabled) | pass |
| AC-13.2 | F-13 | unit buckets.test › AC-13.2 default dates | pass |
| AC-13.3 | F-13 | unit › AC-13.3 · e2e › past start error | pass |
| AC-13.4 | F-13 | unit › AC-13.4 (D-087, Feb 29) · integration p4 › DB CHECK · e2e › too-long error | pass |
| AC-13.5 | F-13 | unit › AC-13.5 · integration p4 › overlap name, adjacent OK, other user, EXCLUDE 23P01 · e2e › AC-13.5 | pass |
| AC-13.6 | F-13 | e2e › savings target required · integration p4 › goal stored | pass |
| AC-13.7 | F-13 | e2e › Choose a category | pass |
| AC-13.8 | F-13 | unit › AC-13.8 · integration p4 › 12 stored buckets, $22,000 · e2e › 12 columns + table · checked in running app | pass |
| AC-13.9 | F-13 | unit › AC-13.9 · checked in running app (5 buckets) | pass |
| AC-13.10 | F-13 | unit › AC-13.10 | pass |
| AC-13.11 | F-13 | unit › AC-13.11 ×5 (biweekly, anchor, custom, yearly/one-time) | pass |
| AC-13.12 | F-13 | unit › AC-13.12 | pass |
| AC-13.13 | F-13 | integration p4 › real amount/date follow allocations | pass |
| AC-13.14 | F-13 | unit › AC-13.14 bucketFor · integration p4 › item edit moves/unallocates, budget dates (D-090) | pass |
| AC-13.15 | F-13 | integration p4 › AC-13.15 · e2e › confirm dialog, transactions confirmed + notice | pass |
| AC-13.16 | F-13 | e2e › frequency options | pass |
| AC-13.17 | F-13 | unit buckets › D-090; integration p4 › AC-13.14 / D-090 | pass |
| AC-13.18 | F-13 | e2e budgets.spec › 12 columns + table; e2e transactions.spec › D-092 bucket opens its transactions | pass |
| AC-13.19 | F-13 | integration p5 › D-098 | pass |
| AC-14.1 | F-14 | unit: AC-14.1 Assisted suggestion (frequency, median, one-offs); integration: AC-14.1 AC-14.2 suggests from confirmed history and creates the kept lines; e2e: … then suggests a budget | pass |
| AC-14.2 | F-14 | unit: AC-14.2 the kept lines; e2e: AC-14.1 AC-14.2 edit a line, then create | pass |
| AC-14.3 | F-14 | integration: AC-14.3 there is no suggestion without history; e2e: AC-13.1 / AC-14.3 Assisted disabled with the note | pass |
| AC-14.4 | F-14 | unit assistedBudget › refuses another base currency | pass |
| AC-15.1 | F-15 | e2e › Automatic drafts a budget with reasons; integration p8 › AC-15.1 Draft with rationales; unit › AC-15.1 Budget Builder output is checked by code | pass |
| AC-15.2 | F-15 | e2e › Approve makes it active; integration p8 › AC-15.2 no allocations into a Draft; Approve checks overlap | pass |
| AC-15.3 | F-15 | e2e › Automatic without history; integration p8 › AC-15.3 failed run saves nothing, writes agent_logs | pass |
| AC-15.4 | F-15 | integration p8 › AC-15.1 / AC-15.2 saved as a Draft, no allocations, Approve checks overlap; e2e agents.spec › AC-15.4 Discard deletes the draft | pass |
| AC-16.1 | F-16 | integration p5 › AC-16.1 / AC-16.7; e2e transactions.spec › AC-16.1 … | pass |
| AC-16.2 | F-16 | unit transactions.test › AC-16.2 ×3; e2e › AC-16.2 … | pass |
| AC-16.3 | F-16 | unit › AC-16.3; integration p5 › AC-16.3 (data layer and raw SQL trigger); e2e › no Edit or Delete on Allocated; edit and delete unallocated | pass |
| AC-16.4 | F-16 | unit › AC-16.4; integration p5 › AC-16.4 ×3 (nets to 0, dated outside every budget, unallocated pair); e2e › Reverse nets the bucket to 0 | pass |
| AC-16.5 | F-16 | unit › FX; integration p5 › AC-16.5 ×2 (stored rate and base amount, kept on regeneration, cleared on unallocation); checked live with Frankfurter | pass |
| AC-16.6 | F-16 | unit › AC-16.6; integration p5 › AC-16.6, D-094 cross-currency; e2e › a transfer | pass |
| AC-16.7 | F-16 | unit › labels; integration p5 › AC-16.1 / AC-16.7; e2e › unallocated expense and filter | pass |
| AC-16.8 | F-16 | unit › AC-16.8; integration p5 › edit/delete, same write submitted twice at once; e2e › balances | pass |
| AC-16.9 | F-16 | integration p5 › D-094 converted amount; no rate refuses the save; unit transactions › FX within 7 days | pass |
| AC-17.1 | F-17 | unit › AC-17.1; e2e › receipt pre-fills; e2e › real HEIC file converted to JPEG; checked live with Haiku (PNG and HEIC) | pass |
| AC-17.2 | F-17 | unit › AC-17.2 matchProvider; e2e › matched provider, Create provider | pass |
| AC-17.3 | F-17 | unit › AC-17.3; e2e › nothing saved until Save, unreadable message | pass |
| AC-18.1 | F-18 | unit › AC-18.1; integration p5 › AC-18.1; e2e › Saved and allocated to Rent | pass |
| AC-18.2 | F-18 | unit › AC-18.2; integration p5 › AC-18.2; e2e › Needs review + dashboard count | pass |
| AC-18.3 | F-18 | e2e › AC-18.3 a suggestion allocates only on Approve; integration p8 › AG-02 suggestions; unit › AG-02 ranking and merge | pass |
| AC-18.4 | F-18 | e2e › AC-18.4 bucket unchanged before Approve; integration p8 › AG-02 nothing allocated before Approve | pass |
| AC-18.5 | F-18 | unit › AC-18.5; integration p5 › AC-18.5; e2e › AC-18.5 (Pending rows inserted in the DB until P6) | pass |
| AC-18.6 | F-18 | e2e transactions.spec › AC-18.2 D-095 allocated by hand; integration p5 › D-095 | pass |
| AC-19.1 | F-19 | unit: AC-19.1 groups counterparties…; AC-19.1 matches by the last 4 digits…; integration: AC-19.1 … a CSV is read into a review; e2e: AC-19.1 AC-19.2 AC-19.7 a CSV is reviewed and imported; an XLSX export … is read and imported; e2e completeDetails.spec › D-134 websites suggested in the review | pass |
| AC-19.2 | F-19 | integration: AC-19.2 confirming creates the account, payors, providers and confirmed transactions; e2e: AC-19.1 AC-19.2 AC-19.7 a CSV is reviewed and imported | pass |
| AC-19.3 | F-19 | unit: AC-19.3 flags rows already in the account…; integration: AC-19.3 importing the same statement again…; re-imported CSV matched by its rows; e2e: AC-19.3 a re-imported statement shows duplicates excluded | pass |
| AC-19.4 | F-19 | unit: AC-19.4 leaves out rows more than 12 months before the upload; integration: AC-19.1 AC-19.4 … (tooOld) | pass |
| AC-19.5 | F-19 | integration: … the file is deleted; sweep clears files left behind | pass |
| AC-19.6 | F-19 | unit: AC-19.6 rejects other types and files over 10 MB; e2e: AC-19.6 AC-19.8 the upload step … refuses other files | pass |
| AC-19.7 | F-19 | unit: AC-19.7 keeps what was read and marks the rest partial; integration: AC-19.7 a file that can't be read fails without creating anything; e2e: AC-19.7 a file that can't be read shows the failure; unit bankFormats.test › D-133 twelve bank export formats | pass |
| AC-19.8 | F-19 | e2e: AC-19.6 AC-19.8 the upload step recommends CSV/XLSX | pass |
| AC-19.9 | F-19 | e2e completeDetails.spec › D-134 an import suggests websites; integration brandDetails › a failed lookup doesn't stop the import | pass |
| AC-19.10 | F-19 | integration p6 › unfinished import listed; e2e imports.spec › Unfinished imports; AC-19.3 discard | pass |
| AC-19.11 | F-19 | unit statements › AC-19.1 last 4 digits or only account at the bank; integration p6 › AC-19.2 the same CSV matches the account by its rows | pass |
| AC-19.12 | F-19 | unit transfers › AC-19.12 pairs closest, each once, 4-day window; integration transfers › AC-19.12 checking first joins; two reviews claiming one expense; a half counted in a budget is not joined or debited twice; integration p9 › AC-19.12 a bank review offers and joins a transfer; e2e imports.spec › AC-19.12 a card payment found in both statements is imported once | pass |
| AC-19.13 | F-19 | unit transfers › AC-19.13 text rules; integration transfers › AC-19.13 card first, account picked; a half a week away is joined; D-144 a foreign account is ignored | pass |
| AC-19.14 | F-19 | unit transfers › AC-19.14 covered by a recorded transfer; integration transfers › AC-19.12 re-imports add nothing; AC-19.13 the checking statement later is already recorded | pass |
| AC-19.15 | F-19 | unit statements › matchAccount: a card is never a bank account at the same bank; integration p6 › AC-19.15 statements read together share the account, payors and providers; a review left open creates no second ones; e2e imports.spec › AC-19.15 several files upload together | pass |
| AC-19.16 | F-19 | integration p6 › AC-19.16 statements confirmed in any order leave the same balance; integration p6 › AC-19.16 an older CSV still counts in an account that opened without a known balance | pass |
| AC-20.1 | F-20 | unit › plaid › tokens sealed; account kinds; D-127 bank and credit only; integration › p9 › AC-20.1 AC-20.2 linking stages one review per account; e2e › imports › AC-20.1 AC-20.2 Connect bank (desktop + mobile); integration › p9 › several banks; limit of five; e2e › imports › D-126 D-127 second bank with eight accounts | pass |
| AC-20.2 | F-20 | unit › plaid › sign flip, pending skipped; integration › p9 › nothing in the ledger until confirmed; account at the bank's balance; e2e › imports › AC-20.1 AC-20.2 review then import | pass |
| AC-20.3 | F-20 | integration › p9 › refresh stages only new rows; two refreshes stage once; e2e › imports › AC-20.3 AC-20.4 Refresh | pass |
| AC-20.4 | F-20 | integration › p9 › disconnect revokes once; failed revoke kept; deletion revokes first; e2e › imports › AC-20.3 AC-20.4 Disconnect | pass |
| AC-20.5 | F-20 | integration p9 › D-126 up to five banks; the same bank twice is refused; e2e imports.spec › D-126 a second bank | pass |
| AC-21.1 | F-21 | e2e › analysts: results in recent activity; e2e › dashboard shows goal, actuals, Needs-review count, recent activity. Pending: alerts and agent results (P8); integration p7 › AC-21.1 recent imports, owner only; unit dashboard › AC-21.1; unit › recent activity merges transactions and imports; unit › agentActivityText | pass |
| AC-21.2 | F-21 | unit › AC-21.2 ×2; e2e › dashboard in USD | pass |
| AC-21.3 | F-21 | e2e › AC-21.3 welcome state | pass |
| AC-21.4 | F-21 | unit reports › AC-21.4 dashboard series; e2e reports.spec › AC-21.4 both charts on the dashboard; axe light + dark | pass |
| AC-21.5 | F-21 | e2e agents.spec › AC-28.1 an offer alert shows without a budget | pass |
| AC-22.1 | F-22 | unit reports › ranges, R1, R3–R7 totals; integration p7 › AC-22.1 owner's budget, allocated rows and account movements in range; another user's budget, drafts; default and clipped range; e2e reports.spec › AC-22.1 filters change the URL and the figures; another user's budget 404 (page + PDF) | pass |
| AC-22.2 | F-22 | unit reports › AC-22.2 PDF model: title, range, generation date, same figures, Latin-1, file name; integration p7 › AC-22.2 PDF renders for R1–R7; e2e reports.spec › AC-22.2 Export PDF downloads a PDF | pass |
| AC-22.3 | F-22 | unit reports › AC-22.3 empty inputs ×4; PDF empty; e2e reports.spec › AC-22.3 No data for this period | pass |
| AC-22.4 | F-22 | unit reports › AC-22.4 accuracy, timing, not due, paid early, over/under/early/late/missing; e2e reports.spec › AC-22.4 R2 shows +10% and 4 days late | pass |
| AC-22.5 | F-22 | unit reports › D-111; e2e reports.spec › D-111 R7 | pass |
| AC-23.1 | F-23 | e2e › Refresh on Analyzer; integration p8 › analyzer refresh; unit › D-118 findingLevel / analysisFigures | pass |
| AC-23.2 | F-23 | e2e › the 6th refresh of the day is refused; integration p8 › 6th refresh refused | pass |
| AC-23.3 | F-23 | integration p8 › weekly batch submit + collect, alerts | pass |
| AC-23.4 | F-23 | unit › figures computed by code; merge keeps code figures | pass |
| AC-23.5 | F-23 | unit analysis › D-118 warning rule | pass |
| AC-24.1 | F-24 | e2e › Refresh on Forecast; integration p8 › forecast refresh; unit › forecastFigures (pace clamp) | pass |
| AC-24.2 | F-24 | integration p8 › shared refresh counter; weekly batch covers forecast | pass |
| AC-25.1 | F-25 | e2e › Refresh on Advisor; integration p8 › advisor refresh; unit › adviceFigures / mergeAdvice fallback | pass |
| AC-25.2 | F-25 | integration p8 › shared refresh counter; weekly batch covers advice | pass |
| AC-26.1 | F-26 | unit › offerScout › AC-26.1 rules and prompt; integration › p9 › AC-26.1 lookup on favoriting, failed lookup, weekly run | pass |
| AC-26.2 | F-26 | e2e › agents › AC-26.2 Offers tab lists each offer | pass |
| AC-26.3 | F-26 | unit › offerScout › AC-26.3 digest content; integration › p9 › AC-26.3 one digest a week | pass |
| AC-26.4 | F-26 | e2e › agents › AC-26.4 star providers message | pass |
| AC-27.1 | F-27 | unit tests/unit/analyticsEvents.test.ts › AC-27.1; integration reportExport.test › AC-27.1 report_exported | pass |
| AC-27.2 | F-27 | unit tests/unit/analyticsEvents.test.ts › AC-27.2 | pass |
| AC-28.1 | F-28 | e2e › Needs-review alert on dashboard; integration p8 › syncWarningAlerts; e2e › agents › AC-28.1 offer alert on dashboard, with and without a budget (D-138) | pass |
| AC-28.2 | F-28 | e2e › AC-28.2 dismissed and stays dismissed; integration p8 › dismissed alert stays dismissed | pass |
| AC-28.3 | F-28 | integration p8 › paused at 80%, stopped at cap; unit › aiState thresholds; integration › p9 › offers raise alerts; scout paused at 80%; e2e agents.spec › AC-28.3 paused message on four pages; component aiPaused.test | pass |

## Spikes
| Spike | Question | Result | Decision |
|---|---|---|---|
| R-01 | Do eve agents, schedules and the Batch API run on Vercel Hobby? | eve embeds via `withEve` (eve/next), agent in `agent/`, Vercel Schedules on Hobby ≥ 15 min interval (daily OK), runs stored in Vercel Workflow, no batch wrapper (use Anthropic SDK), direct `anthropic()` model helper | Architecture 0.2 § 11; no user decision needed |
| R-02 | Neon Auth: reset-link expiry, Google OAuth on previews, server-side user deletion | Auth per branch; shared Google OAuth + shared email sender by default; reset expiry = Better Auth default 1 h (test in P1); deletion API exists (in-app path in P2) | Prod email via Resend SMTP (deploy) |
| R-11 | Next.js 16 request proxy naming; Instant Rollback on Hobby; Neon Postgres version | `proxy.ts`; Postgres 18; rollback → deploy | — |
| R-03 | PDF statement extraction accuracy on Haiku 5.5 | Synthetic run 2026-12-17 (D-101), through AG-07 on the dev server, run twice: 3 PDF layouts (US checking with withdrawal/deposit columns; card statement with no-year dates across New Year and "CR" credits; 3-page EUR statement with comma decimals and carry-over lines) and their CSVs. PDFs: 134/134 transactions with the right date, amount and sign, none missed or extra, account, period and both balances right on all 3, 133/134 descriptions exact, counterparties 134/134. CSV column mapping (header + 8 rows, code parses the rest): 3/3 right, 134/134 rows. Cost: PDF ≈ 3.5k input tokens per page, $0.002–0.005 per statement, 10–22 s; CSV ≈ $0.0006, 2–4 s. Re-run: `node spikes/r03/run.mjs [folder]` (real statements in the git-ignored spikes/r03/real/) | PDFs go in chunks of ≤ 5 pages, sent in parallel (well under the 100k guardrail, keeps a 12-month PDF under a minute); keep "CSV/XLSX recommended" (AC-19.8). Real statements still to run (D-101) |

## Phase log
### After launch — 2026-12-19 (PRs #13–#21, all live)
- **Uploads (PR #15):** the launch CSP blocked browser uploads to Vercel Blob. Uploads now show progress and stop after 2 minutes.
- **Statement reading (PRs #17, #18, D-133):** a real Citi CSV read 0 of 406 rows because the model's date label was trusted. Code now reads the date order, decimals and signs from the data, removes lines above the table, and says why a file read nothing. 12 synthetic bank formats are covered by unit tests; the real agent mapped all 12.
- **Brand details (PR #19, D-134):** AG-07 suggests a website, country and city for new payors and providers, shown in the import review and in "Complete details". Migration 0011. Live check on 32 made-up names: 18 right, 1 missed, 0 wrong, 13 correctly blank.
- **Checked in production:** the same file imported again: 406 rows, 0 unreadable, 0 duplicates; 58 of 119 providers and 4 of 4 payors have a website; no runtime errors.
- **Favicon:** the Next.js default is replaced by the app's piggy bank (`app/favicon.ico`, `app/icon.svg`, `app/apple-icon.png`), drawn from the same lucide icon and the light `--primary` color as `components/brand/Logo.tsx`.
- **Gaps closed (branch `close-gaps`):** exporting a report sends `report_exported` (its whitelist also lacked R7, so Money flow exports would have been dropped); the AI-paused message is tested on Analyzer, Forecast, Advice and Offers, which showed its detail text was too faint (4.34:1), now fixed; alerts show without a budget (D-138).
- **Menu icons (branch `menu-icons`, D-139):** every menu option has an icon (`components/layout/navIcons.ts`, typed so a new section without one fails the type check). README screenshots retaken with invented data.
- **List fixes (branch `list-fixes`):** three older bugs. (1) A filter, search or sort set before the page's JavaScript loaded showed but was never applied; this was the cause of the "No matches" test needing a retry. (2) A second filter set right after the first dropped the first. Both fixed in `components/lists/useUrlFilters.ts`, used by every list and by Reports. (3) At tablet width the amounts on the Budgets list squeezed out the budget's name, and at 360 px the page controls ran 8 px past the edge. Covered by `tests/e2e/listFilters.spec.ts`.
- **Specs 0.3 (branch `specs-0.3`):** the spec now describes the app as built; its 17 new criteria were already covered by tests. The Pending tab is removed (D-140). Not verified yet: the dashboard's 2-second target with 1,000 transactions (spec § 8).
- **Transfer detection (PR #26, live):** the import review pairs a card payment with its other half already saved in another account and joins them into one transfer, suggests a transfer when the text reads like one, and marks rows a recorded transfer already covers (D-144, D-145). No migration. Rows imported before this stay as they were; the user can edit one into a transfer.
- **AI record clean-up (PR #27, live, D-146):** the daily dispatcher's last step deletes AI logs and finished weekly batches after 90 days and analysis results after 12 months, keeping each budget's latest result per agent. Deletes run in chunks of 5,000, at most 20 a day. Tests: unit `retention` (cut-offs), integration p8 `D-146` (old logs and results go, the latest result and a waiting batch stay).
- **Tree-style budget (PR #30, live, migration 0013 applied to production before the merge, D-148 – D-150, D-152):** each category holds one monthly amount, typed in the new "Monthly plan" on the budget page, with live totals, what is left and the savings goal. Details (items) are part of their category: the category's own line (`is_category_line`) plans what they leave. A new budget starts "From my history" (categories and monthly medians; the Budget Builder when there are fewer than 2 months or nothing regular) or "Start empty" (the usual categories, no amounts), replacing Manual, Assisted and Automatic. Allocation falls back to the category line of the payor's or provider's category, and creating, approving or saving a plan places the saved transactions of the period without moving balances. Migration 0013 is additive. Tests: unit `budgetTree.test.ts`, integration `budgetTree.test.ts`, e2e "PL-02 PL-03 the monthly plan" plus the updated budgets, imports and agents specs.
- **First-login setup (PR #28, live, D-147, D-151):** a new user goes Contact info → Import → Accounts → Payors → Providers → Budget, with a six-step progress bar. The import step reuses the statement upload, bank connection and review, which lead back to setup; the next three steps list what the import created and add more in place; the budget step opens the new-budget form or finishes. The Profile Assistant stays in Edit profile; nearby suggestions moved to Providers ("Suggest nearby", also on its empty state). Migration 0012 adds four `onboarding_step` values. Tests: unit `contact` (step order and the retired step), integration p2 (forward-only steps), e2e `onboarding` (full setup with an import; skip and finish without a budget; resume; retired step; assistant and nearby suggestions at their new places), `smoke` updated.
- **Several statements at once (PR #31, live, D-153, D-154):** several files can be chosen or dropped on the Import page and in setup; 3 upload at a time, each becomes its own import, and a refused or unreadable one doesn't stop the others. Unfinished imports refreshes while files are read and keeps failed statements for 24 hours; the done page links to the next review. Opening and confirming a review matches the account, duplicates, payors and providers again, because files read together don't know about each other. Fixed on the way: an older statement confirmed after a newer one counted its rows twice in the balance. No migration. Tests: unit `statements`, integration p6 AC-19.15 and AC-19.16, e2e imports AC-19.15.
- **Known gaps:** listed in the latest architecture draft, § 11.1.

### P9 — plan (2026-12-18)
Branch `p9-integrations` from `p8-agents`. Screens first on sample data for the user's check (D-037), then wired in four slices, each a checkpoint: (1) Places suggestions, (2) Offer Scout, Offers tab and weekly digest, (3) Plaid Sandbox import, (4) voice input. Every integration has a deterministic fake for CI and e2e (D-079, D-121) and a feature flag (`FEATURE_OFFERS`, `FEATURE_PLAID`, `FEATURE_VOICE`) so it can ship dark. Decisions: D-120 – D-124.

**Setup needed from the user (values go only in `.env.local`, never in chat):**
- Google Cloud: enable "Places API (New)" on the project of the existing `GOOGLE_MAPS_SERVER_KEY` and add it to the key's API restrictions.
- Plaid: a free account; Sandbox `PLAID_CLIENT_ID` and `PLAID_SECRET` (`PLAID_ENV=sandbox`).
- ElevenLabs: an API key with speech-to-text access as `ELEVENLABS_API_KEY`.
- `ENCRYPTION_KEY` (AES-256-GCM for Plaid tokens) is generated locally straight into `.env.local`, never printed.

**Tasks**
1. **Screens on sample data (D-037):** S-24 Offers tab (list, empty state "Star providers to get offers", paused message), S-20 "Connect bank" + connected-bank card with Refresh and Disconnect, the mic button and live transcript on the chat (S-06/S-25), and the digest email preview.
2. **Places (F-07, AC-07.4):** Places API (New) Nearby Search from the server key, near home (or job) for the provider categories; results mapped to `ProviderSuggestion` with the website domain for logos. `places_cache` (query hash of rounded location + categories → payload, 30 days, D-068) so a repeat lookup makes no call; a daily call counter as a quota guard (R-06).
3. **Offer Scout (F-26, AG-06, D-122):** on favoriting, one web search finds the provider's offers/news page and stores its URL on the provider. Weekly in the user's slot: fetch each stored page of the favorites and run at most 2 web searches from the profile's routines, hobbies and family; structured output → `offer` table, deduped by (user, url, title); each new offer adds an alert (AC-28.1). Paused from 80% of the AI cap with the Offers tab showing "AI features paused until next month" (AC-28.3). Token guardrail on every request (R-12).
4. **Weekly digest (AC-26.3, D-123):** with "Weekly email digest" on, one Resend email in the user's slot listing new offers and active alerts; nothing new → no email; claimed in `job_run` so it is sent once per week.
5. **Plaid Sandbox (F-20, AC-20.1 – 20.4):** `plaid` (node) + `react-plaid-link`. Route handlers for the link token and the public-token exchange; the access token encrypted with AES-256-GCM in `plaid_connection` (D-068). Linking imports the accounts and up to 12 months of transactions through `/transactions/sync` into the same review step as statements (F-19), as Pending until confirmed; Refresh continues from the stored cursor without duplicates; Disconnect and account deletion call `/item/remove` and delete the connection.
6. **Voice (F-06, AC-06.4, D-120, D-124):** `@elevenlabs/react` `useScribe` with a single-use token from a server action; transcript into the chat box; no audio stored; 60 s per session; app-wide `voice_minutes:<month>` counter, mic hidden at 15.
7. **CSP and env:** allow the Plaid Link, ElevenLabs websocket and Places photo hosts as needed; `.env.example` gains the new names.
8. **Telemetry:** `offers_found {count}`, `digest_sent`, `bank_connected`, `voice_used` — no names, amounts or text.
9. **Migration:** `offer`, `places_cache`, `plaid_connection`; `provider.offers_url`.

**Progress**
- Slice 1, Places (2026-12-18): `lib/integrations/places.ts` (Nearby Search on primary types, Text Search for utilities, D-125), `lib/domain/places.ts` (mapping, dedupe, cache key), `places_cache` (migration 0008) and the `places_calls:<day>` guard in `lib/data/suggestions.ts`; the onboarding page shows "Suggestions from Google Maps" and a "No suggestions found nearby" state. Live check near Herald Square: 51 suggestions in 1.6 s, repeat served from the cache in 0.1 s with no call. Local unit, integration, lint, format and typecheck pass; e2e passed except 4 import/transaction tests that timed out at 5 s because the test database answered in ~216 ms per query that day (import took 11.5 s); CI decides.

- Slice 2, Offer Scout + digest (2026-12-18): `lib/agents/offerScout.ts` (Haiku 5.5 with web search/fetch and a JSON-schema answer; fake for CI), `lib/domain/offerScout.ts`, `lib/data/offers.ts`, `offer` table (migration 0009). Starring a provider looks up its offers page after the response; the dispatcher runs the scout and then the digest in each user's weekly slot, both behind `FEATURE_OFFERS` and claimed in `job_run`; new offers raise dashboard alerts; the Offers tab shows real offers, "Star providers to get offers", "No offers yet" and the paused note. Web search fees are added to the AI meter. Telemetry: offers_found, digest_sent (plus bank_connected, voice_used for later slices). Live check: CVS deals, a free bike workshop and NYC Parks family events; $0.047. Not built: dismissing an offer (spec § 6.1 says dismissable) — the alert can be dismissed.

- Slice 3, Plaid Sandbox (2026-12-18): `lib/integrations/plaid.ts` (plaid 52.2 new SDK, Sandbox only; fake bank for CI), `lib/data/plaid.ts`, `lib/domain/plaid.ts`, `lib/crypto/secretBox.ts` (AES-256-GCM, D-068), `plaid_connection` table (migration 0010), `actions/bank.ts`, Plaid Link through `react-plaid-link` 5.0 on S-20. Connect links the item and stages one review per bank or credit account in the F-19 review (D-126, D-127); Refresh stages only new rows; Disconnect and account deletion revoke the item at Plaid. Up to 5 banks per user, one card each (D-126, decided 2026-12-18); the star shows up to 8 accounts with each icon on the ring and its label outside it. Confirm now carries the source, the Plaid ids and the opening balance. The sample bank screen is gone. Live Sandbox check: First Platypus Bank (`ins_109508`), first sync ready after ~3 s with 16 rows, revoke confirmed (`ITEM_NOT_FOUND` after). Known: no Content-Security-Policy header exists yet (architecture § security asks for one; not built in any phase so far).

**Tests (named after the criterion)**
| Criterion | Unit | Integration | e2e |
|---|---|---|---|
| AC-07.4 | cache key (rounding, category order) | p9 › second lookup served from `places_cache`, no API call | onboarding › real-shaped suggestions (fake Places) |
| AC-06.4 | minute meter states | p9 › token refused at 15 minutes | profile › mic hidden when minutes are used up |
| AC-26.1 | offer dedupe; prompt under token tier | p9 › favoriting stores the offers URL; weekly run stores offers + alerts; paused at 80% | — |
| AC-26.2 | — | — | advisor › Offers tab lists offers |
| AC-26.3 | digest content | p9 › one email when on, none when off or nothing new, once per week | — |
| AC-26.4 | — | — | advisor › "Star providers to get offers" |
| AC-20.1 | sync → import rows mapping | p9 › link + exchange (fake) imports accounts and transactions into review | import › Connect bank → review (fake Link) |
| AC-20.2 | — | p9 › imported rows are Pending | import › confirm |
| AC-20.3 | — | p9 › Refresh adds new rows, no duplicates | — |
| AC-20.4 | token encryption round trip | p9 › Disconnect and account deletion remove the item | — |
| AC-28.1 / AC-28.3 (rest) | — | p9 › new offers raise alerts; Offer Scout paused at 80% | advisor › paused message on Offers |

**Exit criteria (running app):** real Places suggestions near the test address; favoriting a provider finds its offers page and the Offers tab shows offers after a run; the digest arrives at the test inbox; Plaid Sandbox "First Platypus Bank" imports into review and Refresh adds no duplicates; the mic transcribes into the chat.

### P8 — 2026-12-18 (done; CI green on PR #8)
- **Done:** AI meter (`ai_spend:<month>`, ok / paused at 80% / stopped at the cap) and the shared 5-a-day Refresh limit · Analyzer, Forecast and Advisor (one `analyst` eve agent, three tasks) on real data: code computes every figure (D-118 warning rule, D-114 pace forecast, ranked advice) and the model writes only the words; a failed run keeps the last result · AG-02 suggestions in Needs review (code-ranked candidates, Approve / Change / Skip, nothing allocated before Approve) · AG-01 Automatic: history summary → Budget Builder → code-checked Draft with a summary and a reason per category; Approve checks overlap; Discard deletes · daily dispatcher on Vercel Schedules (private function): close ended budgets, collect and submit weekly batches (−50%) in per-user slots, skip unchanged budgets, password reminder, owner AI-meter emails · dashboard alerts with lasting Dismiss and agent rows in recent activity · all P8 sample data removed.
- **Mocked vs real:** all real. CI and e2e use the deterministic fake agents and fake batch (`INTEGRATIONS_MODE=fake`); no live model in tests.
- **Tests:** unit 239 + component 1 ✓ · integration 95 ✓ (19 in p8) · e2e 138 ✓, 2 skipped by design (desktop + mobile, axe clean on every P8 screen) · lint, format, typecheck, production build ✓. P8 criteria pass except the P9 parts of AC-28.1 (offers) and AC-28.3 (Offer Scout pause).
- **Deviations / findings:**
  - The refresh counter key was written as `refresh:refresh:<day>`, so the count never went down; fixed and covered by e2e.
  - The weekly job looked at every profile one by one; with ~2,600 leftover e2e users on the ci branch it timed out. It now considers only users with an active or closed budget, 10 at a time.
  - The Analyzer's income rule compares received money with what was due by today, so a bonus not yet due never warns (D-118 updated).
  - axe: the forecast table's scroll area needed keyboard focus on mobile; the Draft banner summary needed full text contrast.
- **Verified with the real model (dev branch):** all five agents answered with valid structured output in 2–9 s; total ≈ $0.003. The check found that `captureServerEvent` threw outside a request scope, so a saved, paid run was reported as failed; analytics now skips with a log line. Amounts reach the model without padding zeros, and the analyst no longer names internal fields such as pace.
- **Vercel preview:** fails earlier now: `vercel.json`'s `functions` pattern doesn't match because the project preset isn't Next.js (known since P0). Fix at deploy with `"framework": "nextjs"` (needs the user's approval: previews would then deploy for real).
- **Known issues / follow-ups:** verify the schedule's function path with `vercel build` at deploy; `AI_OWNER_EMAIL` and `AI_MONTHLY_CAP_USD` to set in Vercel at deploy.

### P8 — plan (2026-12-18)
Branch `p8-agents` from `p7-reports`. Screens first on sample data for the user's check (D-037), then wired in five slices, each a checkpoint: (1) limits and AI meter, (2) AG-02 suggestions, (3) AG-01 Automatic, (4) Analyzer/Forecast/Advisor + dispatcher, (5) alerts and dashboard. Decisions: D-113 – D-119. Still Assumed from earlier phases: D-099, D-100, D-104 – D-107.

**Tasks**
1. **Limits and AI meter (C-11, `lib/domain/limits.ts` + `lib/data/usage.ts`):**
   - `costUsd` gains the Batch API −50% rate; every AI call (eve or Batch) records tokens and cost in `agent_logs` and the monthly `ai_spend:<YYYY-MM>` counter.
   - States: below 80% → all runs; ≥ 80% ($8) → weekly runs (and the P9 Offer Scout) pause, pages show "AI features paused until next month"; ≥ $10 → on-demand AI also stops with the same message (AC-28.3).
   - Daily refresh cap: one upsert that increments and returns the count per user and local day (profile timezone, D-115), so a double click can't slip a 6th run; refused with "Daily refresh limit reached (5)" (AC-23.2).
   - Token guardrail (R-12): every request builder counts its prompt and refuses or splits above 100k input tokens; unit-tested.
   - Owner email at 50% and 80% of the cap, once per month (new env name `AI_OWNER_EMAIL`, value set by the user).
2. **Agents (C-07):** one directory per agent under `agents/` with `instructions.md` read by both the eve path (on-demand) and the Batch path (weekly), so the prompts are shared: `budget-builder`, `transaction-allocator`, `analyst` (AG-03/04/05 share one eve agent with three instruction files). Haiku 5.5, no tools, Zod structured output. Each has a port with an eve implementation and a fake one (`INTEGRATIONS_MODE=fake`), as `DocumentExtractorPort`; CI and e2e never call a live model. Fixtures in `agents/<name>/evals/` (recorded inputs → expected structure) run in CI. `@anthropic-ai/sdk` (a release ≥ 1 day old) for the Message Batches API; shapes checked against the claude-api skill and Context7.
3. **AG-02 suggestions (AC-18.3, AC-18.4, D-113):** opening Transactions → Needs review asks AG-02 for rows without a suggestion, ~20 per call, with code-ranked candidates (top 15 item/bucket pairs per transaction: same kind, bucket covers the date, payor/provider history, amount closeness). The answer must name a candidate id, or it's dropped. Stored per transaction (`allocation_suggestion`), cleared when the budget's items or buckets change. Row shows the suggested item + bucket + reason with Approve (allocates through the existing P5 path), Change (the manual Allocate picker from D-095) and Skip (hides the suggestion, stays in Needs review). Nothing is written to the transaction until Approve.
4. **AG-01 Automatic (AC-13.1, AC-15.1 – 15.3, D-116):** the Automatic mode becomes enabled. Input: the code-computed history summary from Assisted (`inferAssisted`, ≤ 12 months, per payor/provider frequency + median + dates), profile insights and favorites (no raw rows). Output: goal, categories, items (frequency, amount, payor/provider ids from the summary only), one-line rationale per category. Validated with the same Zod + domain rules as a manual budget (dates, ≤ 1 year, savings target, category per item); invalid → AC-15.3 message and `agent_logs`. Saved as a `draft` budget (mode `automatic`): no allocations, ignored by reports and the dashboard; S-11 shows a "Draft" badge, the rationales, "Approve budget" (overlap check then status `active`, buckets generated, `budget_created {mode: automatic}`) and "Discard". Progress state while it runs; timeout 60 s.
5. **Metrics and forecast (C-04, `lib/domain/analysis.ts`, `lib/domain/forecast.ts`, AC-23.4):** built on the P7 report functions so the figures match R1/R2: per category and item variance, burn rate (share spent vs share of period elapsed), goal attainment, top overruns; warnings by a code rule (D-118). Forecast "plan adjusted by pace" (D-114): past buckets real; future buckets expected × the item's real/expected ratio so far, clamped to 0.5 – 2×; projected income, expense and savings vs the goal per category. Each finding has an id; the AI returns text keyed by those ids only, unknown ids are dropped, and figures shown come from code. Input fingerprint (hash of transactions, budget and items `updated_at` + counts) to skip unchanged weekly runs (AC-23.3).
6. **S-22 Analyzer, S-23 Forecast, S-24 Advisor (Advice tab; Offers tab says P9):** latest result with "Generated <date>", figures, warnings/insights (S-22), projections by category vs goal with the method summary (S-23), ranked actions with code-computed impact on the goal and the related category/item (S-24). Refresh runs that page's agent only and uses 1 of 5 (D-115). Empty state before the first result; paused state (AC-28.3); failure keeps the last result with a message.
7. **Dispatcher (C-08, D-119):** `lib/jobs/dispatch.ts` (testable, called with a date) behind a Vercel Schedules private function target (`handleSchedule`, daily 09:00 UTC; Hobby jitter 15 min). Steps, each idempotent through `job_run` (job, date, user): close budgets past their end date; orphan statement sweep (P6); collect yesterday's batch results → `agent_result` + alerts; for users in today's slot (`hash(userId) % 7`) with changed fingerprints and meter < 80%, submit one Message Batch (AG-03/04/05); password-age reminder email at 173 days; owner meter emails. Per-user try/catch → `agent_logs`; failed rows retried once next day. The schedule's function path is checked with `vercel build`; enabling it on Vercel is a cloud step for the user's approval (deploy).
8. **Alerts (F-28, AC-28.1 – 28.3, AC-21.1, D-117):** `alert` table (user, kind, key, title, body, link, created, dismissed). Analyzer warnings and the Needs-review count feed the dashboard Alerts card while "In-app alerts" is on; Dismiss hides it for good (D-117). Agent results (Automatic draft ready, weekly analysis) join the recent-activity feed, finishing AC-21.1. New offers are P9.
9. **Telemetry:** `agent_run {agent, trigger}` for AG-01 – AG-05 (on_demand / weekly), `budget_created {mode: automatic}`; no amounts or names (AC-27.2).
10. **Migration:** `agent_result`, `alert`, `allocation_suggestion` tables; budget `draft` status already exists (checked during build).

**Tests (named after the criterion)**
| Criterion | Unit | Integration | e2e |
|---|---|---|---|
| AC-13.1 | — | — | budgets.spec › Automatic enabled (Assisted still gated on history) |
| AC-15.1 | budget-builder evals: fixture → valid draft with a rationale per category | p8 › Automatic draft saved as Draft, mode automatic | budget-automatic.spec › progress state, draft opens |
| AC-15.2 | — | p8 › draft gets no allocations; Approve → active + buckets; overlap checked at Approve | budget-automatic.spec › Approve budget |
| AC-15.3 | invalid output rejected by the domain rules | p8 › failure writes `agent_logs` | budget-automatic.spec › failure message (fake agent failing) |
| AC-18.3 | candidate ranking; unknown candidate dropped | p8 › suggestions stored, cleared on item change; Approve allocates; Skip | transactions.spec › Approve / Change / Skip |
| AC-18.4 | — | p8 › a suggestion alone changes no transaction or bucket | — |
| AC-21.1 | recent activity includes agent results | p8 › alerts + agent results in the feed | dashboard › alerts card |
| AC-23.1 | analysis findings + warning rule | p8 › result saved with generation time | analysts.spec › S-22 shows result |
| AC-23.2 | refresh counter by local day | p8 › 6th concurrent refresh refused | analysts.spec › 6th refresh refused |
| AC-23.3 | fingerprint unchanged → skip | p8 › dispatcher: slot, batch submit, collect next day → result + alerts; unchanged skipped | — |
| AC-23.4 | figures equal R1/R2 report figures on the same fixture | p8 › stored figures match `reportData` | — |
| AC-24.1 | forecast pace maths (clamps, past real, future scaled) | p8 › forecast result | analysts.spec › S-23 |
| AC-24.2 / AC-25.2 | shared cap | p8 › refresh counted across AG-03/04/05 | — |
| AC-25.1 | advice impact computed by code; unknown ids dropped | p8 › advice result | analysts.spec › S-24 Advice tab |
| AC-28.1 | — | p8 › warnings + Needs-review count, off when "In-app alerts" is off | alerts.spec › card shows them |
| AC-28.2 | dismissal key | p8 › dismissed alert stays gone after the next run | alerts.spec › dismiss |
| AC-28.3 | meter states (<80%, ≥80%, ≥cap), Batch discount | p8 › weekly paused at 80%; on-demand refused at cap | analysts.spec › paused message |
| R-12 | prompts under 100k tokens | — | — |

P9 parts, left pending: new offers in the Alerts card (AC-28.1), the Offer Scout pause and Offers tab message (AC-28.3), the S-24 Offers tab (AC-26.x).

**Exit criteria (running app):** Automatic builds a Draft → Approve makes it active; Needs review shows AG-02 suggestions → Approve allocates; Analyzer/Forecast/Advice show results after Refresh; the 6th refresh is refused; the dispatcher run (invoked locally) closes budgets, submits and later collects a batch, and creates alerts. Live-model check on the dev DB once per agent (a few cents, counted in the meter).

### P7 — 2026-12-17 (CI green on PR #7)
- **Done:** S-21 Reports, one page (D-109): picker R1–R7, budget + From/To filters in the URL, each report with total tiles, a chart and its table, "No data for this period" (AC-22.3) · R1 Budget vs actual · R2 Bucket execution redesigned as a strip per item (D-112) with "Show buckets" table (accuracy %, timing in days, AC-22.4) · R3 Monthly trend · R4 Savings and goal · R5 50/30/20 · R6 Cash flow by account (every confirmed movement, other currencies converted with the cached rate) · R7 Money flow Sankey (D-111) · brand icons in report rows (D-112) · Export PDF `GET /api/reports/[report]/pdf` with @react-pdf/renderer: title, budget, range, generation date, totals, a bar chart, the same tables, owner only (AC-22.2, D-110) · dashboard charts (AC-21.4) · finished imports in recent activity (part of AC-21.1).
- **Range rule:** the default is the budget so far; a budget that hasn't started shows its whole period (so its plan is visible); a requested range is clipped to the budget.
- **Mocked vs real:** all real; screens were checked on sample data first (D-037, two rounds), and the sample data is gone.
- **Tests:** unit 207 ✓ (lib/domain 97.8% lines) · component 1 ✓ · integration 76 ✓ (5 new) · e2e 128 ✓, 2 skipped by design (7 new ×2 viewports, axe light + dark) · lint, format, typecheck, production build ✓. F-22 4/4, AC-21.4 ✓.
- **Verified in the running app (dev data):** dashboard charts, R1, R2, R3, R6, R7, PDF downloads for R1, R2, R3, R7; another user's budget → 404.
- **Bugs found and fixed:**
  - A reversed transaction and its reversal (dated the day it was made, often outside the budget) were counted separately in date ranges; reports now leave reversed pairs out, like the bucket totals.
  - A bucket kept the reversed payment's date as its real date; `refreshReal` now takes the latest payment that still stands (P5 test extended); migration 0006 recomputes buckets saved before the fix (dev + ci).
  - R2 showed a bucket paid ahead of its period (rent paid early) as "Not due"; anything paid is now measured.
  - R2 labelled every bucket without an accuracy "Not due", including past ones with nothing planned; those now show "—" (a muted cell, "Nothing planned" in the key), and the "Not due yet" tile counts only buckets not due.
  - PDF fonts only draw WinAnsi: a currency symbol outside it (₹, ₩, ₪…) is written as its code, and other text it can't draw (e.g. non-Latin names) becomes "?".
  - shadcn chart's class list had hex attribute selectors (AC-02.3 test); replaced with token-only selectors.
- **Deviations:** seven reports instead of six (D-111); R6 converts a cross-currency transfer leg from the source amount (approximation).

### P7 — plan (2026-12-17)
Branch `p7-reports` from `p6-import`. Screens first on sample data for the user's check (D-037), then wired. No migration: reports read buckets, transactions, goals, categories and accounts.

**Tasks**
1. **Report maths (`lib/domain/reports.ts`, pure):** one function per report over plain rows, all in the budget's base currency (transactions use their stored base amount; account flows in other currencies convert with the cached FX rate, as in P5).
   - R1 Budget vs Actual: category → item, expected vs real and difference, for buckets whose period starts in the range; income and expense totals.
   - R2 Bucket execution: per item and bucket, expected and real amount and date, amount accuracy (real − expected) / expected and timing deviation real date − expected date in days (AC-22.4); "—" where there is no expected amount or no real date yet.
   - R3 Monthly trend: income and expense per month in the range, and the net.
   - R4 Savings rate and goal: per month (income − expense) / income; savings to date vs the target, and the optional income floor and expense cap.
   - R5 50/30/20: expense share by the categories' needs/wants/savings mapping vs 50/30/20; unmapped categories shown apart with a link to set them.
   - R6 Cash flow by account: per account, money in, money out, transfers in/out and net for the range.
2. **Data (`lib/data/reports.ts`):** owner-scoped queries feeding those functions; the budget defaults to the active one, the range to the budget's start → today (clamped to the budget).
3. **S-21 Reports:** one page (D-109): report picker R1–R6 and filters (budget, from, to) in the URL; each report shows totals, a chart (D-108) and its table; "No data for this period" when empty (AC-22.3); Export PDF.
4. **PDF (AC-22.2, D-110):** `GET /api/reports/[report]/pdf` Node route handler with @react-pdf/renderer: title, budget, date range, generation date, the same figures as on screen in tables, plus a simple bar chart where the report has one; signed-in owner only; file name with the report and range.
5. **Dashboard charts (AC-21.4):** monthly income vs expense and expected vs real by category on S-08, same chart components. Completed imports join the recent-activity feed (part of AC-21.1; alerts and agent results stay P8).
6. **Charts (D-108):** shadcn Charts (Recharts 3.11.3, published 2026-11-29), theme tokens in both modes, with a table or text alternative for screen readers; @react-pdf/renderer 4.9.2 (2026-11-26).

**Tests (named after the criterion)**
| Criterion | Unit | Integration | e2e |
|---|---|---|---|
| AC-22.1 | each report's totals on fixed rows, base-currency conversion, range filtering | queries return only the owner's budget and the range; another user's budget refused | filters change the URL and the totals for seeded data |
| AC-22.2 | PDF document built from the same report data (title, range, generation date) | route refuses another user's budget | Export PDF downloads a PDF (type, size, text checked) |
| AC-22.3 | empty inputs give the empty result | — | "No data for this period" for an empty range |
| AC-22.4 | accuracy and timing for over, under, early, late, missing | — | R2 shows the % and days columns |
| AC-21.4 | monthly and per-category series | — | both charts on the dashboard, axe clean, light and dark |

### P6 — 2026-12-17 (CI green on PR #6)
- **Done:** statement import S-20: upload (pdf/csv/xlsx ≤ 10 MB, checked in the browser and on the server: extension, own folder, magic bytes; 20 uploads/hour) straight to private Blob · AG-07 reads it after the response: PDF split into ≤ 5-page chunks read in parallel (pdf-lib); CSV parsed in code, XLSX with read-excel-file, the model maps the columns from 9 rows and names counterparties (D-104) · file deleted when reading ends, success or failure (AC-19.5) · staging in `import_job` / `import_row` (migration 0005, dev + ci): 12-month cutoff, duplicates by account + date + amount + description with an occurrence index (D-019), account matched by last 4 / bank / rows already held (D-105), payors and providers matched by name · review → confirm in one DB transaction (account, payors, providers, Pending transactions with dedupe hash), then confirmed and run through the allocation rule · unfinished imports resume or discard (D-102) · Import buttons on Accounts, Payors, Providers, Transactions · Assisted budgets from real history (D-103, D-106): enabled only with history, editable lines, created with categories, items and buckets · `sweepImportOrphans` (not scheduled yet).
- **Mocked vs real:** all real; screens were checked on sample data first (D-037), and the sample data is gone.
- **Tests:** unit 173 ✓ · integration 71 ✓ (8 new: CSV/PDF staging, confirm, duplicates incl. a re-imported CSV, failures, ownership, rate limit + sweep, Assisted from DB) · e2e 114 ✓, 2 skipped by design (desktop + mobile, axe clean): CSV, XLSX (serial-number date cells), re-import duplicates + discard, unreadable file, upload rejection, Assisted create · lint, format, typecheck, production build ✓. F-19 8/8, F-14 3/3.
- **Verified in the running app (dev, real Haiku via eve):** CSV (32 rows, 3–4 s, ≈ $0.0013), card PDF (24 rows, 16 s, $0.0023; balance −632.76 = statement closing), realistic XLSX (8 rows, 8 s, categories right, an existing provider matched), the CSV again (account found by its rows, 32/32 duplicates), a 7-page PDF (2 chunks, both read, $0.0095; built from repeated pages, so its row accuracy wasn't scored), Assisted pre-filled from the imports.
- **Deviations / findings:**
  - Counterparty naming for spreadsheets sends each distinct description to the model (D-104, Assumed; architecture § 7 only mentions the first rows).
  - Most CSVs carry no account details, so a re-imported CSV showed no duplicates; the account now comes from the rows it already holds (D-105).
  - axe: unticked Assisted lines were faded with opacity (2.8:1); they now use the muted text colour. Heading levels fixed.
  - Assisted with little history guesses frequencies from very few dates (e.g. payroll twice a week apart reads as weekly); the user edits them (AC-14.2).
- **Known issues / follow-ups:** transfers on statements import as income/expense (D-107). The orphan sweep is written and tested but scheduled with the other jobs in P8. Accuracy on real bank statements and on PDFs over 5 pages with unique rows is still to measure (R-03 "real later"). Spec/architecture drafts still need D-084, D-086, D-091, D-094 – D-107.

### P6 — plan (2026-12-17)
Branch `p6-import` from `p5-transactions`. Spike R-03 done first (Spikes). Screens first on sample data for the user's check (D-037), then wired.

**Tasks**
1. **Data:** `import_job` (id, user_id, source, file_name, status extracting/review/done/failed, counts, error, created_at) and `import_row` (kind account/transaction/payor/provider, payload, duplicate, include) as in architecture § 4; owner-scoped access like the other tables.
2. **Upload (S-20 step 1):** pdf/csv/xlsx ≤ 10 MB checked in the browser and again on the server (extension + magic bytes); 20 uploads/hour; private Blob client upload (the receipt route's pattern); "CSV or XLSX: faster and more accurate" (AC-19.8).
3. **Extraction (AG-07):** runs after the response (`after()`); the job page refreshes until it is ready. CSV/XLSX parsed in code (XLSX with a read-only parser picked via Context7, published > 1 day), the model maps columns from the header + 8 rows. PDF split into ≤ 5-page chunks sent in parallel, then merged. The file is deleted from Blob right after extraction, also when it fails (AC-19.5). One `agent_logs` row per request, counted in the AI meter.
4. **Staging and matching:** rows older than 12 months before the upload are dropped (AC-19.4); the account is matched to an existing one (last 4 + institution + currency) or proposed as new; counterparties matched to existing payors (money in) / providers (money out) by normalized name, otherwise proposed with a category the model suggests; duplicates (account + date + amount + description, D-019) against existing transactions and within the file are flagged and excluded (AC-19.3).
5. **Review (S-20 steps 2–4):** stepper Upload → Extracting → Review → Done; panels Account, Transactions (duplicates flagged), New payors/providers, each with include checkboxes (AC-19.1); partial results show "Some rows couldn't be read" (AC-19.7); unfinished imports listed on S-20 to resume or discard (D-102).
6. **Confirm:** one DB transaction creates the selected account, payors, providers and transactions (source statement, dedupe hash; the unique index stops a double submit), confirms them and runs the allocation rule (AC-19.2, AC-18.5); the staging rows are deleted.
7. **Entry points:** "Import" on S-14 Accounts, S-16 Payors, S-18 Providers and S-12 Transactions.
8. **Assisted budgets (F-14):** the Assisted card is enabled when there is history, otherwise disabled with "Import or record transactions first" (AC-14.3). From the last ≤ 12 months of confirmed income/expenses: one item per payor/provider, frequency from the date pattern, median amount, categories from the entity's category, once-only payments listed apart (D-103). The form is pre-filled and editable; nothing is saved until "Create budget" (AC-14.2).
9. **Orphan sweep:** a function that deletes statement files older than 1 h; its daily schedule is wired with the other schedules in P8.

**Tests (named after the criterion)**
| Criterion | Unit | Integration | e2e |
|---|---|---|---|
| AC-19.1 | — | staging builds account, transactions, candidates; existing account and entities matched | review shows the 3 panels with checkboxes |
| AC-19.2 | — | confirm creates only what is included; Confirmed then rule-allocated; double confirm creates once | CSV import end to end |
| AC-19.3 | dedupe key normalization | duplicates flagged, excluded, never created | re-importing the same file flags every row |
| AC-19.4 | 12-month cutoff | old rows dropped | — |
| AC-19.5 | — | file deleted after extraction, success and failure | — |
| AC-19.6 | type/size/magic-byte check | server rejects a renamed file | error shown before upload |
| AC-19.7 | — | partial and failed extraction create nothing and keep what was read | message on the review |
| AC-19.8 | — | — | recommendation shown on the upload step |
| AC-14.1 | grouping, frequency inference, median, categories | built from DB history | Assisted pre-fills a budget |
| AC-14.2 | — | — | edit/remove a line; nothing saved before "Create budget" |
| AC-14.3 | — | — | Assisted disabled with the tooltip with no history |

Fake mode (CI): CSV/XLSX are parsed in code as in production and the column mapping uses a header heuristic; a test PDF carries `STATEMENT:{json}`; `[simulate-failure]` / `[simulate-partial]` markers as for receipts.

### P5 — 2026-12-17 (CI green on PR #5)
- **Done:** Transactions list (S-12: All / Needs review / Pending tabs, F-12 controls plus a date range), form (S-13: income, expense, transfer), detail with Edit, Delete, Reverse and Allocate · allocation rule and manual Allocate (D-095) · reversals that net to 0 · account balances (D-094) · Pending confirm, one or many (AC-18.5) · FX from Frankfurter v2, cached · receipt scanning: AG-07 on eve + Haiku, upload straight to private Blob, HEIC → JPEG, file deleted after reading (D-096) · bucket → its transactions (D-092) · live dashboard · migration 0004 on dev and ci: `fx_rate`, stored account amounts, immutability trigger for allocated rows.
- **Mocked vs real:** all real. Screens were checked by the user on sample data first (D-037); the sample data is gone. Statement imports (P6) and Plaid (P9) will create the Pending rows; tests insert them in the DB. Dashboard charts are P7; alerts and agent activity P8.
- **Tests:** unit 149 ✓ (lib/domain lines 98.5%) · component 1 ✓ · integration 63 ✓ · e2e 104 ✓, 2 skipped by design (desktop + mobile, axe clean, no horizontal scroll) · F-16 8/8, F-17 3/3, F-10, F-11 and F-12 now complete; F-18 3/5 (AG-02 in P8); F-21 2/4 (AC-21.1 finishes in P6/P8, charts P7).
- **Verified in the running app (dev, real services):** a PNG and a HEIC receipt read by Haiku (right date, total, currency and merchant; $0.0003 for the HEIC one), no file left in Blob; Create provider, Save → Needs review → Allocate → Reverse; a EUR expense converted with Frankfurter; dashboard.
- **Deviations / findings:**
  - Review before closing found that the same confirm, delete or edit sent twice at once (double click, two tabs) could move a balance twice. Every write now locks the row and re-checks it first; tests run each write twice in parallel.
  - A reversal pair unallocated by a budget change showed up in Needs review, where allocating one half would have broken the pair. It is now listed as Unallocated and can't be allocated (D-099).
  - The transactions list lacked the date-range filter and name sort that AC-12.2/12.3 name; added.
  - A future bucket with money already allocated showed "—" as its real amount; it now shows the amount.
  - axe found secondary text too faint on a hovered row (4.34:1); the light-mode token is slightly darker (D-100).
- **Known issues / follow-ups:** spec and architecture drafts still need D-084, D-086, D-091 and D-094 – D-099 (see decisions.md). Vercel previews fail until the framework preset is set to Next.js (deploy).

### P4 — 2026-12-17 (CI green on PR #4)
- **Done:** Budgets list (S-09) with F-12 controls, new budget (S-10, Manual; Assisted/Automatic "Coming soon"), budget editor (S-11): totals vs goal, income/expense categories, items (6 frequencies, payor/provider), bucket bar timeline with table view (D-091), details and goal, delete with confirmation · bucket engine (monthly, weekly, biweekly, yearly, one-time, custom) · migration 0003: `budget`, `goal`, `category`, `budget_item`, `bucket`, `transaction.bucket_id` with allocated ⇔ bucket CHECK (D-089), one-year CHECK (D-087), `budget_no_overlap` EXCLUDE (btree_gist) on dev and ci · regeneration keeps allocations that still fit and reports the rest (AC-13.14) · `budget_created` analytics.
- **Mocked vs real:** D-037 restored: screens built on sample data, checked and approved by the user (they asked for the graphic timeline), then wired to Postgres; the sample data is gone. Clicking a bucket opens its transactions in P5 (D-092).
- **Tests:** unit 122 ✓ (lib/domain lines 98.7%) · component 1 ✓ · integration 41 ✓ (14 new: user deletion cascades through allocated buckets (AC-08.4), ownership, overlap incl. the DB constraint, one-year CHECK, allocation moves, delete unallocates, closed read-only, list filters) · e2e 88 ✓, 2 skipped by design (4 new budget flows ×2 devices; budgets added to the F-12 list loop) · F-13 16/16 pass.
- **Verified in the running app (dev):** the AC-13.9 budget (5 weekly buckets, first expects 0) and the AC-13.8 budget (12 buckets, Jan 15–31 expects 0, $22,000 planned); overlap error names the other budget; list, editor, no console errors.
- **Deviations / findings:**
  - axe found the default button's hover too faint (3.7:1) and the selected mode card's tint lowering muted text to 4.41:1; hover now darkens (D-093) and the card uses a ring.
  - The bucket table's sideways-scrolling area on phones wasn't reachable by keyboard; it is now a focusable region.
  - A not-found budget streams behind loading.tsx, so the HTTP status is 200 with the not-found screen; the test checks the screen.
  - Budgets have no import, so their list shows only "New budget".
  - The first CI run failed the 80% `lib/domain` coverage gate (74.7%): the form parsers and display helpers only had e2e tests. Added unit tests; run `pnpm test:coverage` (not `vitest run`) before pushing.
- **Known issues / follow-ups:** spec drafts need D-087, D-088, D-090, D-091 (bucket view), D-093. Saving an item rebuilds its buckets in ~10 database round trips (a few seconds from a laptop to Neon); fine for now, batch if it shows in production timings.

### P3 — 2026-12-17 (CI green on PR #3)
- **Done:** Accounts (S-14, S-15), Payors (S-16, S-17) and Providers (S-18, S-19): create, edit, archive/restore, delete (blocked with "… has transactions. Archive it instead"), brand icons (Logo.dev by website or brand name, initials fallback), ★ favorites · shared list controls: debounced search, filters, sort, 10/20/50 pagination with totals, all in the URL; "No matches" + Clear filters; empty state with "Add manually" and a disabled "Import · Coming soon"; skeleton loading and retry error states · migration 0002: `account`, `payor`, `transaction` (minimal, D-083) on dev and ci · `entity_created` analytics.
- **Mocked vs real:** all real. Import (S-20) is P6; account transactions list is P5.
- **Tests:** unit 87 ✓ (lib/domain lines 98.3%) · integration 27 ✓ (ownership for every call, FK blocks, cascade with transactions) · e2e 78 ✓, 2 skipped by design (desktop + mobile, axe clean, no horizontal scroll) · P3 criteria 12/20 pass; 8 pending only for lists or forms that later phases build (AC-10.4/11.4 transaction forms → P5; AC-12.1–12.6 also cover the transactions list → P5 and budgets list → P4).
- **Verified in the running app (dev):** lists, form errors, detail and edit, empty state, No matches, dark and mobile, with seeded data. Real Logo.dev logos checked with the publishable token (desktop and mobile); a cash account named "Cash" matched an unrelated brand, so cash accounts skip the name lookup. Name lookups are limited to accounts (D-084); payors and providers use their website only.
- **Deviations / findings:**
  - A server-rendered logo that 404s before hydration never fired React's onError, so CI showed a broken image instead of initials; the icon now checks the image when it attaches.
  - P3 skipped the mock-data visual check that D-037 asks for (UI went straight to real data). P4 restores it.
  - Server actions now reject malformed ids with the not-found message (before, a tampered id caused a 500).
  - Node's currency list lacks ISO 4217 metal and fund codes; added explicitly (D-085).
  - The app shell's `<main>` lacked `min-w-0`, so long rows widened the page on mobile; fixed and guarded by an e2e check.
  - Field errors used `role="alert"` on a `<ul>` (invalid ARIA, also in P1/P2 forms); one shared FieldErrors component now wraps the list.
- **Known issues / follow-ups:** add `NEXT_PUBLIC_LOGO_DEV_TOKEN` to Vercel at deploy. Vercel previews fail until the framework preset is set to Next.js. Spec drafts need D-084 and D-086.

### P2 — 2026-12-16 (CI green on PR #2)
- **Done:** onboarding S-05 contact form (names, read-only email, phone with country code, home/job address typed or by map pin, timezone pre-filled from the home location), S-06 profile assistant (AG-08 on eve, text chat, editable summary), S-07 provider suggestions (sample data, grouped, ≤ 10 per category, initials icons) with favorites saved as Providers · Edit profile S-25 (contact, photo upload to private Blob, About me, re-run assistant, change password) · Settings S-26 (in-app alerts, weekly digest, theme; saved immediately) · account deletion (type DELETE; one cascading delete of every row, Blob prefix delete, confirmation email, session ended) · AI spend meter + $10 cap guard · migration 0001 (`profile_insight`, `assistant_chat`, `provider`) on dev and ci.
- **Mocked vs real:** real: profile, Google map/Geocoding/Time Zone, Claude Haiku 5.5 via eve, Blob, Resend, deletion. Mocked: Places suggestions (P9), provider logos (Logo.dev in P3; initials now).
- **Tests:** unit 68 ✓ (lib/domain lines 99.3%) · integration 15 ✓ (ci branch) · e2e 60 ✓, 2 skipped by design (desktop + mobile, axe clean on S-05, S-07, S-25, S-26) · P2 criteria 19/19 pass (AC-06.4 and AC-07.4 belong to P9).
- **Verified in the running app (dev branch, real services):** Google map pin filled the address and timezone; Haiku asked a follow-up ("How old are your two kids, roughly?") and extracted a clean summary (~$0.0005 per onboarding); avatar stored in private Blob and served via `/api/avatar`; account deletion left no Blob files. Screenshots light, dark and mobile.
- **Deviations / findings:**
  - eve needs Node ≥ 24 (D-077) and its own production build before `next start` (D-078).
  - React 19 resets a form after an action-prop submit, which cleared the controlled timezone on a rejected save; the contact form submits through a transition instead.
  - A plain `cookies().delete` of Neon Auth's `__Secure-` cookies overrode sign-out's own deletion and kept the session alive; deletion now relies on `auth.signOut()`, and a session whose user is gone counts as signed out.
  - Light-mode `--destructive` darkened (axe: 4.0:1 on the destructive button).
  - `vercel blob create-store` rewrote `.env.local` and dropped the hand-added keys; restored from the editor's local history.
- **Known issues / follow-ups:** set `EVE_SERVICE_TOKEN` in Vercel and confirm the Vercel build runs `build:agents` (deploy). Account deletion also deletes the user's PostHog person, events and recordings (D-082); checked on dev: person gone, `account_deleted` arrived anonymously. Vercel deployments fail with `No Output Directory named "public"` since the project was created (framework preset likely not Next.js); fix at deploy.

### P1 — 2026-12-16 (done; CI green on PR #1)
- **Done:** homepage (S-01) with Logo.dev credit · light/dark theme (next-themes, OS default, persisted) · brand, success, warning and overlay tokens in `styles/tokens.css` · app shell: top bar, sidebar, avatar menu, mobile sheet menu, active marking · placeholder screens for every section (phase noted) · dashboard on sample data · Neon Auth: email sign-up/in, Google sign-in (`/welcome` landing), forgot/reset password, 180-day renewal (`/account/new-password`), logout · `proxy.ts` wrapping Neon Auth middleware with public routes and `returnTo` · tables `profile`, `agent_logs`, `usage_counter` (NULLS NOT DISTINCT), `job_run` (migration 0000 on dev and ci; main untouched) · PostHog client (autocapture off, text masked, no recordings) and server capture of `signed_up`/`logged_in` with a strict property whitelist and `env` tag (D-076).
- **Mocked vs real:** real auth, DB tables, theme, PostHog. Mocked: dashboard content (sample data banner); S-05 onboarding is a P1 placeholder (form in P2).
- **Tests:** unit + component 44 ✓ (lib/domain lines 97.4%) · integration 7 ✓ (ci branch) · e2e 40 ✓, 2 skipped by design (desktop-only/mobile-only), axe clean on home, theme and shell · criteria 21/21 of P1 pass (AC-04.6 re-run with Neon Auth sending through Resend SMTP on the ci branch). AC-04.4 Google round-trip checked manually by the user on dev (onboarding, avatar saved, no password).
- **Verified in the running app:** screenshots of home, log in, sign up (with errors), onboarding placeholder, dashboard (light, dark, mobile) and the mobile menu against the dev branch.
- **Deviations / findings:**
  - Neon Auth's middleware protects every route outside its fixed skip list and appends the page's query to the login URL, so `proxy.ts` handles public routes and rewrites the login redirect to carry only `returnTo`.
  - The Neon Auth server SDK renames Better Auth error codes (and reports a duplicate email as `validation_failed`), so `classifyAuthError` uses code, status and message.
  - drizzle-kit emitted `CREATE SCHEMA neon_auth` despite `schemaFilter`; removed by hand from migration 0000 (only the FKs to `neon_auth.user` remain).
  - Light-mode warning/success colors darkened for WCAG AA after axe flagged 3.75:1.
- **Known issues / follow-ups:** R-13 below. Neon Auth on dev and ci sends through Resend SMTP (D-075); e2e accounts use `delivered+…@resend.dev` so tests never bounce on the real domain; prod SMTP is set at deploy.
- **Risk R-13 (new):** Neon Auth rate-limits per client IP (~16 sign-ups per short window on the ci branch, `x-retry-after` 1 s) and the Next.js auth proxy doesn't forward the user's IP, so all users share the app server's budget. Fine at 10–100 users; the UI shows "Too many attempts. Wait a few seconds and try again." e2e runs with 2 workers and retries sign-up on 429.

### P0 — 2026-12-16
- **Done:** Next.js 16.5.1 (App Router, React 19.3, TS strict, Turbopack, no Cache Components so data stays uncached by default per constitution) · ESLint with rules banning hex colors/raw Tailwind palette classes in app/ and components/ (AC-02.3 groundwork), deep relative imports and `any` · Prettier · shadcn/ui (base-nova, Base UI) with tokens moved to `styles/tokens.css` · Vitest projects unit/component/integration with 80% line floor on lib/domain · Playwright (desktop + mobile) with axe · Drizzle + Neon serverless client (`lib/data/db.ts`), drizzle.config.ts · `.env.example`, `ui-registry.md` · GitHub repo (public) · Vercel project linked to the repo · Neon (Free, iad1/us-east-1, Postgres 18) with Neon Auth via Vercel Marketplace · Neon branches `dev` (local) and `ci` (tests) · GitHub Actions CI (lint, typecheck, format, unit, coverage, integration, e2e).
- **Mocked vs real:** tooling only.
- **Tests:** lint ✓ · typecheck ✓ · format ✓ · unit 1 ✓ · component 1 ✓ · integration 1 ✓ (Neon ci branch) · e2e 2 ✓ (desktop + mobile, axe clean) · build ✓. Criteria 0/135 (no feature criteria in P0).
- **Verified in the running app:** placeholder home renders (e2e against `next start`).
- **Deviations:** Next pinned to 16.5.1 and eve to a version ≥ 1 day old because pnpm's minimumReleaseAge policy rejects packages published in the last 24 h. shadcn's new style uses the `cn` package (by shadcn) instead of clsx + tailwind-merge. CI e2e runs against a local production build (D-074).
- **CI:** green on GitHub Actions (checks + e2e jobs) after the user added the `DATABASE_URL_TEST` repo secret. `NEON_AUTH_COOKIE_SECRET` set in Vercel (Production, Preview; sensitive).
- **Known issues / follow-ups:** GitHub warns that actions/checkout, setup-node and pnpm/action-setup v4 target Node 20 (deprecated); bump them when v5 is available. The pnpm shim on this machine lacks a shebang; shadcn CLI runs need a wrapper on PATH.


## Adopted versions
| Date | Document | From → To | Impact on code |
|---|---|---|---|
| 2026-12-19 | Architecture | 0.2 → 0.3 | None: the document now describes the code |
| 2026-12-20 | Specs | 0.2 → 0.3 | The Pending tab is removed (D-140); the rest describes what is built |
| 2026-12-20 | Specs | 0.3 → 0.4 | Transfer detection on import built (D-144, D-145) |
| 2026-12-20 | Specs | 0.4 → 0.5 | AI record retention (D-146): data model rows only |
| 2026-12-20 | Architecture | 0.6 → 0.7 | AI record retention in the dispatcher (D-146) |
| 2026-12-21 | Specs | 0.5 → 0.6 | First-login setup (D-147, D-151); tree-style budget planned (D-148 – D-150) |
| 2026-12-21 | Architecture | 0.7 → 0.8 | Setup step values in `onboarding_step` (migration 0012) |
| 2026-12-22 | Specs | 0.6 → 0.7 | Tree-style budget built (D-148 – D-150, D-152): two ways to start, monthly plan, category fallback, saved transactions placed |
| 2026-12-22 | Architecture | 0.8 → 0.9 | `monthly_amount`, `is_category_line` (migration 0013), placement flow |
| 2026-12-25 | Specs | 0.7 → 0.8 | Several statements at once and in any order built (AC-19.15, AC-19.16; D-153, D-154) |
| 2026-12-25 | Architecture | 0.9 → 0.10 | Reviews matched again, balance start of a statement account; no migration |

## How to run
- Requirements: Node 24, pnpm 12, Vercel CLI (for `vercel env pull`).
- Setup: `pnpm install` · `vercel env pull .env.local` · create `.env.development.local` (DATABASE_URL, DATABASE_URL_UNPOOLED, NEON_AUTH_BASE_URL, NEON_AUTH_COOKIE_SECRET for the Neon `dev` branch, APP_URL) and `.env.test.local` (DATABASE_URL_TEST for the Neon `ci` branch). Names are listed in `.env.example`.
- Run: `pnpm dev`.
- Tests: `pnpm lint` · `pnpm typecheck` · `pnpm test:unit` (unit + component) · `pnpm test:coverage` · `pnpm test:integration` · `pnpm test:e2e` (builds and starts the app on :3100) · e2e against a deployed URL: `PLAYWRIGHT_BASE_URL=https://… pnpm test:e2e`.
- DB: `pnpm db:generate` · `pnpm db:migrate` (dev branch; set MIGRATION_DATABASE_URL for another branch).

### P9 slice 4 — voice input (2026-12-18)

- **Real:** ElevenLabs realtime speech-to-text (`@elevenlabs/react` 1.26.6, `useScribe`, model `scribe_v2_realtime`) on S-06 and S-25 behind `FEATURE_VOICE`. Server Action `startVoiceAction` takes one of the month's 15 app-wide minutes in one statement (`voice_minutes:<YYYY-MM>`, UTC), then mints a single-use token; a failed token request gives the minute back and is written to `agent_logs`. The button stops each session after 60 s and puts the transcript in the answer box; nothing is sent until the user presses Send.
- **Fake (D-079):** `INTEGRATIONS_MODE=fake` returns a fake token and the button plays a set transcript; no microphone, no ElevenLabs.
- **Removed:** the P9 sample hooks (`lib/sample/integrations.ts`, `?sample=voice-used-up`) and `ELEVENLABS_AGENT_ID` from `.env.example`.
- **Live check:** a real single-use token is issued. Two findings: (1) the token's `max_session_duration_seconds` didn't close an idle session, so the button's own 60 s stop is the limit (D-124 updated); (2) ElevenLabs logs every session on this plan; turning logging off (`enable_logging=false`) is refused outside the enterprise or trial tier. Budgety stores no audio; ElevenLabs keeps its own logs under its policy.
- **Fixed on the way:** the chat's `<ol role="log">` broke list semantics (axe `listitem`); the log role is now on a wrapper.
- **Tests:** unit 3 (token request, refused token, month key); integration 2 (15-minute limit under 15 concurrent clicks, new month, refund); e2e 2 on desktop, run in order because the counter is shared (transcript into the answer box and minute taken; used up hides the mic, axe clean).
- **Checked in the running app:** the user tried the real microphone on localhost on 2026-12-18; the transcript came through correctly.

