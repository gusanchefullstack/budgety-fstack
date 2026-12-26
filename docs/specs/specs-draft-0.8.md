# Budgety — Specification
> Version 0.8 · 2026-12-25 · Status: Draft · Written by fstack-documentation (decisions from the build applied)
> Based on: mydocs/specs.md, mydocs/constitution.md, specs-draft-0.7, architecture-design-draft-0.10
> Changes from previous version: several statements upload at once, each with its own review (F-19, AC-05.10, AC-19.15; D-153), and one account's statements can be confirmed in any order (AC-19.16; D-154). S-20 and its flow follow. AG-01's failure message matches the app.

## 1. Summary
Budgety is a full-stack, AI-assisted personal budgeting web app for one person managing their own money, possibly across several countries and currencies. The user sets a savings goal for a budget period (by default the rest of the calendar year, or the next calendar year), defines expected incomes and expenses by category and item, and records real transactions. Each transaction is allocated to a time "bucket" of an item, so execution can be tracked against plan. Accounts, payors (who pay the user) and providers (whom the user pays) can be entered by hand or imported from statements, with Plaid available in Sandbox. AI agents draft budgets, allocate ambiguous transactions, analyse and forecast execution, give prescriptive advice, and scout offers at favorite providers. v1 is a responsive web app (no mobile app) with dark/light themes, seven reports with PDF export, and PostHog product analytics.

## 2. Scope

### 2.1 In scope
| ID | Feature | Source | Phase |
|---|---|---|---|
| F-01 | Public homepage (hero, how it works, features, footer) | specs.md § Features In Scope | P1 |
| F-02 | Theming: dark/light for the whole app, centralized design tokens | specs.md § Features; constitution § Styling | P1 |
| F-03 | App shell and navigation (top bar, sidebar, avatar menu) | specs.md § Features; D-014 | P1 |
| F-04 | Authentication: Google OAuth + email/password, password policy, reset, logout | specs.md § Features, § Security; D-001, D-020, D-021 | P1 |
| F-05 | Profile and onboarding: contact form, address by text or map pin, timezone, avatar | specs.md § Creating a profile; D-023 | P2 |
| F-06 | Profile assistant: conversational intake of family, hobbies and routines (text first, voice in P9) | specs.md § Creating a profile; D-024 | P2 (text), P9 (voice) |
| F-07 | Provider suggestions near home/job, and favorites | specs.md § Creating a profile; D-015, D-025 | P2 (mock), P9 (real) |
| F-08 | Edit profile, Settings (notifications, theme), account deletion | specs.md § Update Profile, § Creating a profile; D-016, D-022, D-028 | P2 |
| F-09 | Accounts CRUD | specs.md § Accounts Management | P3 |
| F-10 | Payors CRUD, with "Complete details" | specs.md § Payors Management; D-134 | P3 |
| F-11 | Providers CRUD, with favorite flag and "Complete details" | specs.md § Providers Management; D-015, D-134 | P3 |
| F-12 | List controls: search, filter, sort, pagination for accounts, payors, providers, transactions, budgets | specs.md § Features | P3 (applied in each later list) |
| F-13 | Budgets: CRUD, two ways to start, monthly plan, goal, categories, details, bucket generation | specs.md § Budget Management; D-008, D-009, D-010, D-032, D-033 | P4 |
| F-14 | Budgets from my history (monthly amounts per category) | specs.md § Budget Management; D-002, D-149 | P6; tree after launch |
| F-15 | Budget Builder (AG-01) when there is little history | specs.md § AI Agents; D-002, D-149 | P8 |
| F-16 | Transactions: manual entry, types, lifecycle, reversals, currency conversion | specs.md § Transactions Management; D-011, D-027, D-031 | P5 |
| F-17 | Receipt scanning | specs.md § Transactions Management | P5 |
| F-18 | Transaction allocation: rule-based, plus the Transaction Allocator agent AG-02 | specs.md § AI Agents; D-012, D-030 | P5 (rule), P8 (agent) |
| F-19 | Statement import (pdf/csv/xlsx) with review of candidate entities | specs.md § Accounts/Payors/Providers; D-017, D-018, D-019 | P6 |
| F-20 | Plaid import (Sandbox only) | specs.md § Accounts Management; D-005 | P9 |
| F-21 | Dashboard: budget execution, goal progress, warnings, recent activity | specs.md § Features; D-007 | P5 (mock → live), P7 (charts) |
| F-22 | Reports (7) with PDF export | specs.md § Features; D-013, D-111 | P7 |
| F-23 | Analyzer agent AG-03 (descriptive) | specs.md § AI Agents | P8 |
| F-24 | Forecaster agent AG-04 (predictive) | specs.md § AI Agents | P8 |
| F-25 | Advisor agent AG-05 (prescriptive) | specs.md § AI Agents; D-003 | P8 |
| F-26 | Offer Scout agent AG-06, plus the weekly email digest | specs.md § Expense Optimization; D-003, D-004, D-028 | P9 |
| F-27 | PostHog product event tracking | specs.md § Features; D-007 | P1 (setup), every phase adds events |
| F-28 | In-app alerts (agent warnings, items needing review) | specs.md § Expense Optimization, § Features; D-028, D-030 | P8 |

### 2.2 Out of scope
- Mobile app (specs.md § Features Out of Scope). The web app is responsive.
- Team or multi-user accounts in v1 (specs.md § Out of Scope).
- Payments or subscriptions (specs.md § Out of Scope).
- Plaid production access; v1 uses Sandbox only (D-005).
- Languages other than English (D-035).
- Storing voice audio (D-024).
- Browserbase/Stagehand company research (D-004).
- Financial values in PostHog, or PostHog charts shown to end users (D-007).

### 2.3 Implied requirements
| ID | Requirement | Implied by | Decision |
|---|---|---|---|
| IR-01 | Budgets entry in the sidebar | Budget CRUD in scope, no nav item | D-014 |
| IR-02 | Settings screen (notification opt-in/out, theme, delete account) | "User can opt-in opt-out", "delete his account" | D-014, D-028 |
| IR-03 | FX rate source and conversion policy | Multi-currency entities, budget base currency | D-027 (source: architecture) |
| IR-04 | Logo lookup service for brand icons, with initials fallback | "Brand Icons must be added by the app" | D-026 |
| IR-05 | Document extraction capability (LLM) for statements and receipts | Statement upload, receipt scanning | AG-07 below |
| IR-06 | Conversational analysis of profile info (LLM) | Profile assistant | AG-08 below |
| IR-07 | Budget items can be linked to a payor (income) or provider (expense) | Auto-allocation rule | D-012 |
| IR-08 | Scheduler for weekly agent runs and the weekly email digest | "weekly search", agents | D-029, D-036 (runtime: architecture) |
| IR-09 | `agent_logs` table | constitution § Errors | D-036 |
| IR-10 | `ui-registry.md` living document | constitution § How to build | D-036 |
| IR-11 | Empty states for first-time users on every list and dashboard | New users have no data | this spec § 5.4 |
| IR-12 | Account-deletion data purge across DB, storage, Plaid and email | "delete his account and own data" | D-016 |
| IR-13 | Password reset email | Email/password auth | D-021 |
| IR-14 | Logo for Budgety, produced in the design step | specs.md line 2 | D-036 |
| IR-15 | Usage limits on on-demand AI runs | Free-tier constraint, LLM cost | D-029 |

### 2.4 Planned, not built
| ID | Item | Today | Decision |
|---|---|---|---|
| — | Nothing. PL-02 and PL-03 (the tree-style budget) were built in 0.7: see AC-13.20 – AC-13.23, F-14, AC-18.1 and AC-18.7 | | D-148 – D-150 |

## 3. Users and roles
| Role | Can do | Cannot do |
|---|---|---|
| Visitor | View the homepage; sign up; log in; reset password | See any app screen or data |
| User (authenticated) | Everything on their own data: profile, entities, budgets, transactions, imports, reports, agents, settings, delete account | See other users' data; delete or edit an Allocated transaction (only reverse it); create overlapping budgets |

There is no admin role in the app. The owner sees product analytics in PostHog (D-007).

## 4. Features and acceptance criteria

### F-01 Public homepage
Landing page at `/` with a hero, a "How it works" section (goal → budget → track → AI insights), features, and a footer. CTAs: "Get started" (sign up) and "Log in".
- As a visitor, I can understand what Budgety does and sign up.
- **AC-01.1** `/` renders the hero, How it works, Features and Footer sections without authentication. The footer includes "Logos by Logo.dev" (D-062). Under the hero, a thumbnail plays the captioned product demo in place; the video is only downloaded on click.
- **AC-01.2** "Get started" opens S-02 and "Log in" opens S-03.
- **AC-01.3** An authenticated user who opens `/` is redirected to `/dashboard`.

### F-02 Theming
- As a user, I can switch between dark and light mode, and my choice is remembered.
- **AC-02.1** On a first visit, the theme matches the OS `prefers-color-scheme`.
- **AC-02.2** Clicking the theme toggle switches every screen's theme without a reload; after a reload the chosen theme persists.
- **AC-02.3** No component uses hard-coded hex values or raw Tailwind color classes; all colors come from CSS variables (checked by a lint/test that scans component files).
- Rules: one central token file defines colors, fonts, radii and spacing (constitution § Styling).

### F-03 App shell and navigation
- **AC-03.1** The top bar shows, in order: Dashboard, Analyzer, Forecast, Advisor, the theme toggle, and the avatar.
- **AC-03.2** The sidebar shows, in order: Budgets, Transactions, Accounts, Payors, Providers, Reports, and Logout at the bottom.
- **AC-03.3** The avatar menu shows Edit profile, Settings and Logout.
- **AC-03.4** The current section is visibly marked as active in its nav container.
- **AC-03.5** An unauthenticated request to any app route redirects to S-03 with a `returnTo` parameter, and a successful login returns to it.
- **AC-03.6** Every option of the top bar, sidebar, mobile menu and avatar menu shows an icon beside its label. The icons are hidden from screen readers (D-139).

### F-04 Authentication
The backend and auth provider run on Vercel + Marketplace and are chosen in architecture (D-001). Username = email.
- As a visitor, I can sign up and log in with Google or with email and password. As a user, I can reset a forgotten password and log out.
- **AC-04.1** Signing up with email + a valid password creates the account and opens S-05 (onboarding).
- **AC-04.2** A password shorter than 12 characters, or missing an uppercase letter, lowercase letter, digit or symbol, is rejected with a message that names the missing rule.
- **AC-04.3** Signing up with an email that already exists shows "An account with this email already exists".
- **AC-04.4** Google sign-in for a new user creates the account, uses the Google avatar and opens S-05. For an existing user it opens `/dashboard`.
- **AC-04.5** Logging in with valid credentials opens `/dashboard`, or the first unfinished onboarding step. Invalid credentials show "Email or password is incorrect" and never say which one was wrong.
- **AC-04.6** "Forgot password" sends a reset email via Resend with a single-use link that expires in 1 hour. The response is identical whether or not the email exists.
- **AC-04.7** A password user whose password is 180 or more days old is sent to "Set a new password" after login and can't reach other screens until it is changed. The new password can't equal the previous one. Google-only users are never prompted.
- **AC-04.8** Logout ends the session, and the next request to an app route redirects to S-03. Logout lands on `/`.

### F-05 Profile and onboarding
Fields: first name*, last name*, email* (read-only = username), phone (country code + number), home address and job address (each optional: street, city, ZIP, state, country, entered as text or with a map pin), timezone*, avatar (upload, unless Google provides one).
- As a new user, I can complete my profile in steps and resume where I left off.
- **AC-05.1** First-login setup, in order: Contact info (S-05) → Import (S-27) → Accounts (S-28) → Payors (S-29) → Providers (S-30) → Budget (S-31) → Dashboard, with a progress bar showing the step (D-147). Each step after Contact info has Back and Continue; earlier steps stay open for corrections.
- **AC-05.2** Saving S-05 with an empty first name, last name or timezone shows a field-level "Required" error.
- **AC-05.3** Dropping a map pin fills street, city, ZIP, state and country, and the fields stay editable.
- **AC-05.4** After a home address is set, the timezone pre-fills from its location, and the user can change it.
- **AC-05.5** A user who closes the browser after S-05 and logs in again lands on the Import step (S-27): progress is saved, only moves forward, and a later step opened by URL sends the user back to their saved step.
- **AC-05.6** An invalid phone number for the chosen country code shows "Enter a valid phone number".
- **AC-05.7** S-28 lists the user's accounts (imported ones included) with institution, type and balance, and adds an account without leaving the step. With none yet, the add form starts open.
- **AC-05.8** S-29 lists the user's payors and adds a payor without leaving the step.
- **AC-05.9** S-30 lists the user's providers (favorites starred), adds a provider without leaving the step, and links to the nearby suggestions (S-07).
- **AC-05.10** S-27 uploads a statement (PDF, CSV or XLSX) or connects a bank, through the usual review (F-19, F-20); the review's back link and its done page lead back to S-27, which lists what was imported. Several statements can be imported, also at once (AC-19.15). With nothing imported, "Skip, I'll add them by hand" moves on.
- **AC-05.11** S-31 offers "Create my budget" (S-10, whose back link leads to S-31) and "Finish without a budget". Creating a budget from S-31 finishes setup; either way the user lands outside setup afterwards.

### F-06 Profile assistant
A chat in plain language that asks about family, hobbies, and weekday and weekend routines, then saves structured insights to the profile (AG-08). It is reached from Edit profile (S-25), not from first-login setup (D-147). Voice (ElevenLabs) is added in P9 on the same screen, and text input always stays available (D-024).
- **AC-06.1** The assistant asks about family, hobbies and routines, in that order, and the user can answer by typing.
- **AC-06.2** At the end, a summary of the extracted insights (family members, hobbies, routines) is shown for the user to confirm or edit before saving.
- **AC-06.3** The confirmed insights appear in Edit profile (S-25) under "About me".
- **AC-06.4** (P9) A mic button starts voice input, the transcript appears as chat text, and no audio file is stored. The assistant replies in text (D-120). Each mic session stops after 60 seconds and counts as 1 of the app's 15 monthly minutes, shared by all users. When they are used up, the mic button is hidden until the next month, and the chat continues in text (D-061, D-124).
- **AC-06.5** If the assistant fails, the user sees "The assistant is unavailable, you can skip and try later from your profile", and the error is written to `agent_logs`.

### F-07 Provider suggestions and favorites
Uses Google Places within 5 km (about 3 miles, inside the 5-mile limit of specs.md) of the home and job addresses: healthcare, utilities, telecom (fixed and mobile), supermarkets/groceries, and merchants related to hobbies and routines (D-025, D-125). The list shows "Suggestions from Google Maps". Each suggestion shows its name, address and brand icon.
S-07 is reached from Providers (S-18, "Suggest nearby", also on its empty state) and from the Providers setup step (S-30), not as a step of its own (D-147); saving returns to Providers.
- **AC-07.1** S-07 lists suggestions grouped by category, at most 10 per category, each with name, address and icon (initials if no logo is found).
- **AC-07.2** Selecting suggestions and pressing "Save favorites" creates one Provider per selection, with `favorite = true`, its category and its address.
- **AC-07.3** With no home or job address, S-07 shows "Add an address to get nearby suggestions" and a link to Edit profile (S-25).
- **AC-07.4** Repeating the same lookup (same address and categories) within the cache window (30 days) doesn't call the Places API again.
- **AC-07.5** Selecting a suggestion that matches an existing provider (same name and address) doesn't create a duplicate. It marks the existing one as favorite.

### F-08 Edit profile, Settings and account deletion
- **AC-08.1** S-25 allows editing all F-05 fields, re-running the assistant, and (for password users) changing the password.
- **AC-08.2** S-26 Settings has toggles for "In-app alerts" (default on) and "Weekly email digest" (default off), plus a theme selector (System/Light/Dark). Changes save immediately.
- **AC-08.3** "Delete account" opens a confirmation that enables the button only after the user types `DELETE`.
- **AC-08.4** After the deletion is confirmed, every row owned by the user (profile, entities, budgets, transactions approved ones included, insights, offers, alerts, agent logs) and every stored file is deleted. Every Plaid item is revoked, the user's analytics data is deleted from PostHog (D-082), a confirmation email is sent, and the session ends.
- **AC-08.5** Logging in with the deleted credentials afterwards fails like an unknown account.

### F-09 Accounts
Fields: name*, financial institution*, type* (checking, savings, credit card, brokerage, cash, other), currency* (any ISO 4217, D-006), current balance*, country, website (optional, for the icon), brand icon (auto), source (manual / statement / Plaid).
- **AC-09.1** Creating an account with every required field adds it to S-14 with its brand icon.
- **AC-09.2** Saving without a currency shows "Currency is required". The currency picker accepts any ISO 4217 code.
- **AC-09.3** Editing changes the stored values. Deleting an account that has transactions is blocked with "This account has transactions. Archive it instead"; an account with no transactions can be deleted.
- **AC-09.4** An archived account is hidden by default and shown with the "Archived" filter.
- **AC-09.5** The balance is shown in the account's own currency, formatted for the user's locale: the browser's first supported language, or en-US (D-086).
- **AC-09.6** An account's icon comes from its website. Without one, it is looked up by the institution's name, except for cash accounts. Payors and providers use only their website, so a similar name never shows an unrelated logo. With no logo, initials are shown (D-084).

### F-10 Payors
Fields: name*, category* (employer, tenant/lessee, dividends/investments, government, other), currency*, country, website/domain (for the icon), brand icon (auto).
- **AC-10.1** Creating a payor with every required field adds it to S-16 with its brand icon.
- **AC-10.2** Saving without a currency or category shows "Currency is required" / "Category is required". The currency picker accepts any ISO 4217 code.
- **AC-10.3** Editing changes the stored values. Deleting a payor that has transactions is blocked with "This payor has transactions. Archive it instead"; a payor with no transactions can be deleted.
- **AC-10.4** An archived payor is hidden by default, shown with the "Archived" filter, and not offered in transaction forms.
- **AC-10.5** "Complete details", on Payors and Providers, suggests a website and country (and for providers, the city and state when printed on every one of their statement lines) for entries that lack them. The user reviews and edits the suggestions before saving, and only blank fields are filled. Each name is looked up once, unless it is renamed. A user can do this 5 times a day, up to 200 names each time (D-134).

### F-11 Providers
Fields: name*, category* (utilities, healthcare, groceries, telecom, housing, transport, entertainment, education, other), currency*, country, address, website/domain, brand icon (auto), favorite (★). "Complete details" works as in AC-10.5.
- **AC-11.1** Creating a provider with every required field adds it to S-18 with its brand icon.
- **AC-11.2** Saving without a currency or category shows "Currency is required" / "Category is required". The currency picker accepts any ISO 4217 code.
- **AC-11.3** Editing changes the stored values. Deleting a provider that has transactions is blocked with "This provider has transactions. Archive it instead"; a provider with no transactions can be deleted.
- **AC-11.4** An archived provider is hidden by default, shown with the "Archived" filter, and not offered in transaction forms.
- **AC-11.5** Clicking ★ on a provider row toggles `favorite`, and the "Favorites" filter shows only starred providers.

### F-12 List controls
- **AC-12.1** Every list (accounts, payors, providers, transactions, budgets) has a text search on name/description that filters as the user types (debounced at 300 ms).
- **AC-12.2** Each list has filters for its key fields (for example, transactions: type, status, account, date range; providers: category, favorite).
- **AC-12.3** A sort dropdown offers at least name and date created (and amount and date for transactions), ascending or descending.
- **AC-12.4** Pagination shows 20 rows per page by default (options 10/20/50), with the total count.
- **AC-12.5** Search, filter, sort and page are stored in the URL query, so reloading keeps the view.
- **AC-12.6** No results shows "No matches" with a "Clear filters" action.

### F-13 Budgets (two ways to start, the monthly plan, goal, buckets)
A budget has: name, base currency, start and end dates, a goal (D-008), and income and expense categories. Each category holds one monthly amount, and optional details (items) are part of it (D-148). Each item has: name, category, frequency, expected amount, expected date (one-time) or schedule (weekday, day of month, or month + day), start and end dates within the budget, and an optional linked payor (income) or provider (expense).
- As a user, I can create a budget by hand, see its buckets, and edit or delete it.
- **AC-13.1** The new-budget page (S-10) offers two ways to start: "From my history" (F-14, or F-15 with little history) and "Start empty" (D-149, replacing the three ways of D-002). "From my history" is chosen when there is enough history, otherwise "Start empty".
- **AC-13.2** Default dates: created before Oct 1 → today to Dec 31 of this year. Created on or after Oct 1 → Jan 1 to Dec 31 of next year (D-010).
- **AC-13.3** When creating a budget, or when moving the start date of an existing budget, a start date before today is rejected with "Start date can't be in the past". Editing other fields of a budget that has already started is allowed.
- **AC-13.4** A budget lasts at most one year, both days included: starting 2027-01-15, the latest end date is 2028-01-14. A later end date is rejected with "A budget can't be longer than one year" (D-087).
- **AC-13.5** Dates that overlap another budget of the user are rejected with "This period overlaps budget <name>".
- **AC-13.6** The goal requires a savings target. A minimum income and a maximum expense are optional. A missing savings target shows "Savings target is required".
- **AC-13.7** A detail (item) with no category can't be saved ("Choose a category").
- **AC-13.8** Monthly bucket generation, budget 2027-01-15 → 2027-12-31, item $2,000 due on day 1: 12 buckets (Jan 15–31, then Feb … Dec). Jan 15–31 expects $0, each other bucket expects $2,000, total $22,000 (D-009).
- **AC-13.9** Weekly bucket generation, budget 2027-01-01 (Fri) → 2027-01-31 (Sun), item due Monday: 5 buckets (Jan 1–3, 4–10, 11–17, 18–24, 25–31). The first expects 0, the others the full amount.
- **AC-13.10** A monthly item due on day 31 expects its February bucket on Feb 28 (Feb 29 in leap years) (D-033).
- **AC-13.11** A biweekly or custom (every N days/weeks/months) item gets one bucket per occurrence, from that occurrence until the day before the next. Occurrences are counted from the item's "First due on" date (D-088). If the item's range starts before its first occurrence, those leading days form a separate bucket expecting 0 (same as the partial buckets of monthly and weekly items). A yearly or one-time item gets one bucket for the item's date range.
- **AC-13.12** An item whose start/end dates are narrower than the budget's only generates buckets inside its own range.
- **AC-13.13** Each bucket stores the expected amount, expected date, real amount (the sum of allocated transactions in the base currency) and real date (the latest allocated transaction).
- **AC-13.14** Editing the budget dates or an item recomputes its buckets. Allocations that fall outside every new bucket become unallocated, and a notice reports how many (D-032).
- **AC-13.15** Deleting a budget asks for confirmation. Afterwards its transactions still exist and are unallocated (specs.md § Budget Management).
- **AC-13.16** The frequency picker offers: one-time, weekly, biweekly, monthly, yearly, custom (for both incomes and expenses).
- **AC-13.17** When the budget dates change, items that covered the whole old budget follow the new dates, and the others are cut to fit them. A change that would leave an item with no days is refused with "<item> falls outside the new dates" (D-090).
- **AC-13.18** An item's buckets show as a bar timeline: expected and real per bucket, with today marked. Selecting a bucket shows its numbers and links to its transactions. "Show table" switches to a table with the same values. An item with a single bucket shows one progress bar (D-091, D-092).
- **AC-13.19** The base currency can't change while the budget has allocated transactions: "The base currency can't change once transactions are allocated." (D-098)
- **AC-13.20** S-11 "Monthly plan" lists the income and expense categories, each with one monthly amount, and adds a new category per group. As the user types, it shows the monthly income, expenses and what is left, and whether that is enough for the savings goal spread over the budget's months. "Save plan" stores it (D-148).
- **AC-13.21** Details are part of their category's amount: the category's own monthly line plans what the details leave, never below 0 (Utilities $200 with a $90 power bill leaves $110 for everything else). An amount below the details shows "Its details already plan <amount> a month." A category with no amount is just its details, as in budgets made before the plan. The line follows the plan and isn't edited or deleted as a detail (D-148, D-152).
- **AC-13.22** "Start empty" creates the usual categories with no amount: Employer; Housing, Utilities, Supermarkets and groceries, Transport, Healthcare, Telecom, Hobbies and leisure. A category named like a provider category starts with its 50/30/20 class (needs, or wants for Hobbies and leisure); other names are unclassified (D-152).
- **AC-13.23** A category's monthly line is due on the last day of each month, so a budget starting mid-month plans its first month; when the budget dates change, the line follows them (D-152).

### F-14 Budgets from my history
- **AC-14.1** "From my history" fills the monthly plan from the last up to 12 months of transactions: one category per payor/provider category, with a monthly amount from the payors and providers paid regularly (the median payment, times 52/12 weekly, 26/12 biweekly, 1/12 yearly). Payments seen once are left out (D-149, replacing D-103's one item per payor/provider).
- **AC-14.2** The amounts are changed in the monthly plan after the budget is created (AC-13.20).
- **AC-14.3** With little history (less than 2 months, or nothing paid regularly), "From my history" asks the Budget Builder instead (F-15) (D-149, D-152).
- **AC-14.4** Amounts come in the currency most of the history is in. The form defaults to it and refuses another base currency with "The amounts from your history are in <currency>. Keep <currency> as the base currency, or start empty" (D-106).

### F-15 Budget Builder (AG-01) with little history
- **AC-15.1** "From my history" with little history runs AG-01 (D-149). While it runs, a progress state is shown. It returns a full draft (goal, categories, items, frequencies, amounts, linked payors/providers) with a one-line rationale per category.
- **AC-15.2** The draft opens in the budget editor in "Draft" status. Only "Approve budget" makes it active.
- **AC-15.3** If AG-01 fails or times out, the user sees "We couldn't build a budget automatically. Start empty instead", and the error is written to `agent_logs`.
- **AC-15.4** The draft is saved as a budget with status Draft, so the user can come back to it. It takes no allocations, and reports and the dashboard ignore it. The overlap check runs at approval. "Discard" deletes it (D-116).

### F-16 Transactions
Types (D-011): Income (account + payor), Expense (account + provider), Transfer (from-account → to-account). Fields: type, date, amount, currency (defaults to the account's currency), description, account(s), payor/provider, source (manual / receipt / statement / Plaid), status, FX rate to the budget base currency, base-currency amount, allocation (item + bucket), reversal-of (link).
Lifecycle (D-031): `Pending` → `Confirmed` → `Allocated`.
- **AC-16.1** A manual entry saves as `Confirmed`. A statement or Plaid transaction waits in its import review and reaches the list only when the user confirms it there (D-102, D-126).
- **AC-16.2** An Income without a payor, or an Expense without a provider, can't be saved ("Choose a payor" / "Choose a provider"). A Transfer requires two different accounts.
- **AC-16.3** `Pending` and `Confirmed` transactions can be edited and deleted. `Allocated` transactions show no Edit or Delete, and the API rejects those operations.
- **AC-16.4** "Reverse" on an Allocated transaction creates a new transaction of opposite sign, linked by `reversal-of`, allocated to the same bucket, so the bucket's net amount for the pair is 0. The reversal is dated the day it is made and copies the original's FX rate and amounts. If a budget change later unallocates the pair, both are listed as Unallocated and neither can be allocated on its own (D-097, D-099).
- **AC-16.5** When a transaction in a currency other than its budget's base currency is allocated, the FX rate on the transaction date and the converted base amount are stored with it. Later rate changes don't alter them (D-027). Unallocated transactions have no base amount; if a reversal or a budget edit unallocates a transaction, its base amount is cleared.
- **AC-16.6** A Transfer changes both account balances and never appears in any bucket or budget total.
- **AC-16.7** A transaction whose date is outside every budget stays `Confirmed` (unallocated) and is listed under the "Unallocated" filter. Inside a budget, an income or expense that the rule can't place is "Needs review" instead (D-097).
- **AC-16.8** Account balances update when a transaction is Confirmed, edited, deleted or reversed.
- **AC-16.9** When a transaction's currency differs from its account's, or a transfer joins two currencies, balances move by the amount converted at the transaction date's rate (or the latest one within 7 days before it). If there is no rate, saving is refused with "We couldn't get the exchange rate for <date>. Try again later." (D-094)

### F-17 Receipt scanning
- **AC-17.1** The user uploads or takes a photo (jpg/png/heic, ≤ 10 MB). AG-07 extracts the date, total, currency and merchant, and pre-fills the Expense form.
- **AC-17.2** The merchant is matched to an existing provider by name, or the user is offered "Create provider <name>".
- **AC-17.3** Nothing is saved until the user presses Save. Unreadable images show "We couldn't read this receipt. Enter it manually".

### F-18 Transaction allocation
- **AC-18.1** Rule (D-012): when a Confirmed Income/Expense's payor/provider is linked to exactly one item of the budget covering its date (Active or Closed, never a Draft), and its date falls in one of that item's buckets, it is allocated automatically, with status `Allocated`. A late entry therefore still reaches the bucket of a budget that has ended (D-097).
- With no linked item, the transaction goes to the monthly line of the category named like its payor's or provider's category (for example a provider in Utilities → the Utilities category), on the same terms (PL-02, D-148).
- **AC-18.2** Otherwise (no linked item or matching category line, more than one candidate, or no bucket), the transaction goes to Transactions → "Needs review" (D-030). The dashboard shows the count.
- **AC-18.3** (P8) For each Needs-review transaction, AG-02 suggests an item + bucket with a short reason. "Approve" allocates it; "Change" lets the user pick another item/bucket; "Skip" leaves it unallocated.
- **AC-18.4** Nothing is ever allocated by AG-02 without the user pressing Approve.
- **AC-18.5** Plaid and imported transactions are allocated only after the user confirms them.
- **AC-18.7** When a budget becomes active (created, or a Draft approved) and when its plan is saved, its Confirmed income and expenses dated in its period go through the rule above. Balances don't move again, and the user sees "<N> saved transactions were placed in this budget." Older transactions stay as account history and only feed "From my history" (PL-03, D-150).
- **AC-18.6** The user can allocate a Needs-review transaction by hand, with or without a suggestion: they pick an item of the budget covering its date, and the bucket follows from the date (D-095).

### F-19 Statement import
A shared import flow (D-018): the user uploads one or more pdf/csv/xlsx statements (≤ 10 MB each) → AG-07 extracts the account details and up to 12 months of transactions → the user reviews and confirms.
- **AC-19.1** The review screen (S-20) shows the detected account (new or matched to an existing one), the transactions, and the candidate payors (incoming) and providers (outgoing), each with an include/exclude checkbox.
- **AC-19.2** Confirming creates the selected account, payors, providers and transactions (as `Confirmed`), and the allocation rule then runs. Nothing is created before that (D-102).
- **AC-19.3** A transaction that matches an existing one on account + date + amount + description is marked "Duplicate", excluded by default, and not created (D-019).
- **AC-19.4** Transactions older than 12 months before the upload date are ignored.
- **AC-19.5** After extraction, the uploaded file is deleted from storage; only the extracted data remains.
- **AC-19.6** A file over 10 MB, or of another type, is rejected before upload with "Upload a pdf, csv or xlsx up to 10 MB".
- **AC-19.7** If extraction fails or partly fails, the review shows what was extracted, plus "Some rows couldn't be read". It never creates anything silently.
- **AC-19.8** The upload step recommends CSV or XLSX exports ("faster and more accurate"); PDF stays accepted (D-070).
- **AC-19.9** The review suggests a website and country for each new payor and provider, shown with the logo and editable. A failed lookup never stops an import. Plaid imports don't look these up; "Complete details" (AC-10.5) covers them (D-134).
- **AC-19.10** An unfinished review is kept: S-20 lists it to resume or discard (D-102).
- **AC-19.11** The account is matched by its last 4 digits, or because it is the user's only account at that bank in that currency. A statement with no bank details goes to the account that already holds the most of its rows; otherwise the user picks or creates one (D-105).
- **AC-19.12** When a statement row has the same amount moving the other way as a saved income or expense in another of the user's open accounts in the same currency, dated within 4 days, the review offers "Transfer with <account>", switched on, and names the saved one. The saved one must be confirmed, not counted in a budget (allocated) and not part of a reversal pair, and each pairs with one row only. Confirming joins them into one transfer, so the row isn't added a second time. If the saved one was allocated or changed meanwhile, the row is imported as usual. Bank (Plaid) reviews do the same (D-144, D-145).
- **AC-19.13** A row with no such match whose text reads like a transfer between own accounts (card payment, autopay, a transfer to or from savings; not payments to people such as Zelle or Venmo) offers a list of the user's other open accounts in the same currency, switched off. Picking one imports the row as a transfer with that account. If that account already holds the other half within 10 days, it is joined instead; an account whose half is counted in a budget isn't offered, with a note saying why, and the row is imported as usual. A payor or provider whose rows all start as transfers isn't created by default (D-144, D-145).
- **AC-19.14** A row that a transfer already recorded on the account covers (same amount and direction, within 4 days) shows "Already recorded as a transfer" and starts unticked, so importing the other statement doesn't count the payment twice (D-145).
- **AC-19.15** Several files can be chosen or dropped at once. Each is checked, uploaded and read on its own, and gets its own review; one that is refused or can't be read is named and doesn't stop the others. A single file opens its review; several are followed under Unfinished imports, which also lists statements of the last 24 hours that couldn't be read. Opening or confirming a review matches the account, duplicates, payors and providers again, so what an earlier review created is reused (D-153).
- **AC-19.16** Statements of one account can be confirmed in any order. When one is older than the statement that opened the account, its rows are saved as history without moving the balance, because the opening balance already includes them. An account opened without a known balance (most CSVs) counts every row (D-154).

### F-20 Plaid import (Sandbox)
- **AC-20.1** "Connect bank" on S-20 opens Plaid Link in Sandbox mode. Linking the Sandbox test institution brings its checking, savings and card accounts, with up to 12 months of transactions, into the same review step as F-19, one review per account. Loans, investments and retirement accounts are left out (D-127).
- **AC-20.2** Nothing from the bank is added to the transactions until the user confirms its review.
- **AC-20.3** A manual "Refresh" fetches new Sandbox transactions without duplicates.
- **AC-20.4** Deleting the user account or disconnecting the bank revokes the Plaid item.
- **AC-20.5** A user can connect up to 5 banks, each with its own Refresh and Disconnect. Connecting the same bank twice is refused (D-126).

### F-21 Dashboard
Built only from app data (D-007).
- **AC-21.1** It shows, for the budget covering today (else the next to start, else the latest to end; never a Draft): goal progress (savings to date vs target, and the optional caps), budget vs actual for income and expense to date (the plan counts every period begun by today in full, as R1 does: D-155), the top 5 over-budget items, the Needs-review count, the latest alerts (F-28), and a recent-activity feed of the last 10 events (transactions, imports, agent results).
- **AC-21.2** Amounts appear in the budget's base currency.
- **AC-21.3** With no budget, the dashboard shows an empty state with "Create your first budget" → S-10.
- **AC-21.4** (P7) Charts: monthly income vs expense, and expected vs real by category.
- **AC-21.5** With no budget, the Alerts card still shows under the welcome when in-app alerts are on and there is at least one alert (D-138).

### F-22 Reports
Seven reports on one page, with a picker and shared filters (D-013, D-109, D-111): R1 Budget vs Actual (category → item); R2 Bucket execution (expected vs real amount and date, per item); R3 Monthly income vs expense trend; R4 Savings rate & goal attainment; R5 Spending share as 50/30/20 (needs/wants/savings, from a category mapping); R6 Cash flow by account; R7 Money flow.
- **AC-22.1** Each report can be filtered by budget and date range, and shows totals in the base currency.
- **AC-22.2** "Export PDF" downloads a PDF with the same data, the title, the date range and the generation date.
- **AC-22.3** With no data in range, a report shows "No data for this period".
- **AC-22.4** R2 shows, per bucket, amount accuracy ((real − expected) / expected) and timing deviation (real date − expected date, in days).
- **AC-22.5** R7 shows the real money in the range flowing from each income category into the budget and out to each expense category, plus what was saved, or the shortfall taken from savings (D-111).

### F-23 Analyzer (AG-03)
- **AC-23.1** S-22 shows the latest Analyzer result: execution vs plan in money and time, warnings (for example "Groceries at 85 % with 40 % of the period left"), and insights. Each result shows when it was generated.
- **AC-23.2** "Refresh" runs it on demand. A 6th on-demand run on the same day (any of AG-03/04/05) is refused with "Daily refresh limit reached (5)". Each page's Refresh runs only its own agent and uses one run. The day ends at midnight in the profile's timezone (D-115).
- **AC-23.3** A weekly scheduled run produces a new result and alerts (F-28) by the second daily run after the user's weekly slot, i.e. within 48 hours (batch processing, D-058). If no transaction, budget or item changed since the last result, the weekly run is skipped and the last result stays.
- **AC-23.4** All figures in a result (variance, burn rate, attainment, forecast) are computed by code and match the report figures for the same data; the AI writes only the text (D-058).
- **AC-23.5** An expense category or item is flagged when at least 50% of its plan is spent and the spent share is 15 or more points ahead of the elapsed share of the period, or when it is over plan. An income is flagged when less than 85% of what was due by today has arrived (D-118).

### F-24 Forecaster (AG-04)
- **AC-24.1** S-23 shows the projected end-of-period income, expense and savings vs the goal, by category, with the method summary and the generation date.
- **AC-24.2** The Refresh limits and the weekly run are the same as for AC-23.2–23.3.

### F-25 Advisor (AG-05)
- **AC-25.1** S-24 tab "Advice" lists prescriptive actions, each with its expected impact on the goal (amount) and the related category/item.
- **AC-25.2** The Refresh limits and the weekly run are the same as for AC-23.2–23.3.

### F-26 Offer Scout (AG-06) and the weekly email digest
- **AC-26.1** When a provider is favorited, AG-06 runs one web search to find its offers/news page and stores the URL. Weekly, it fetches each stored page of the user's favorites and runs at most 2 web searches for opportunities related to their routines, hobbies and family (for example a $0 vaccination slot at their healthcare provider) (D-057).
- **AC-26.2** S-24 tab "Offers" lists each offer with its provider, title, summary, source link, valid-until date (if known) and found date. Ended offers and repeats are left out (D-122).
- **AC-26.3** With "Weekly email digest" on, the user receives one Resend email per week listing new offers and alerts. With it off, or with nothing new that week, no email is sent (D-123).
- **AC-26.4** A user with no favorite providers sees "Star providers to get offers" on the Offers tab.

### F-27 PostHog event tracking
- **AC-27.1** Key events are captured: `signed_up`, `logged_in`, `onboarding_step_completed`, `entity_created` (with type), `budget_created` (with mode), `transaction_created` (with source), `import_completed`, `report_exported`, `agent_run` (with agent and trigger), `offers_found` (with a count), `digest_sent`, `bank_connected`, `voice_used`, `account_deleted`.
- **AC-27.2** No event property contains amounts, balances, account numbers, names of payors/providers, or free text from the user.

### F-28 In-app alerts
- **AC-28.1** Analyzer warnings, new offers and the Needs-review count appear in the dashboard Alerts card, while "In-app alerts" is on.
- **AC-28.2** An alert can be dismissed and doesn't reappear. A dismissed warning returns only if its level gets worse, and the Needs-review alert only when more transactions need review (D-117).
- **AC-28.3** When the month's AI spend reaches 80% of the $10 cap, the Offer Scout and the weekly scheduled runs pause, and the Analyzer, Forecast and Advisor pages and the Offers tab show "AI features paused until next month". On-demand features keep working until the hard cap, after which they show the same message instead of running (D-059).

## 5. Screens and navigation

### 5.1 Navigation
- **Top bar** (authenticated): Dashboard → S-08 · Analyzer → S-22 · Forecast → S-23 · Advisor → S-24 · theme toggle · avatar menu.
- **Avatar menu:** Edit profile → S-25 · Settings → S-26 · Logout.
- **Sidebar:** Budgets → S-09 · Transactions → S-12 · Accounts → S-14 · Payors → S-16 · Providers → S-18 · Reports → S-21 · Logout (at the bottom).
- **Public header** (homepage): logo · Log in → S-03 · Get started → S-02 · theme toggle.

### 5.2 Screen inventory
| ID | Screen | Purpose | Features | Auth required | Phase |
|---|---|---|---|---|---|
| S-01 | Homepage | Marketing and sign-up entry | F-01, F-02 | No | P1 |
| S-02 | Sign up | Google or email/password | F-04 | No | P1 |
| S-03 | Log in | Google or email/password, link to reset | F-04 | No | P1 |
| S-04 | Forgot / Reset / Set new password | Reset and forced renewal | F-04 | No / Yes | P1 |
| S-05 | Setup: Contact info | Profile form with a map pin | F-05 | Yes | P2 |
| S-06 | Profile assistant | Chat (voice in P9), from S-25 | F-06 | Yes | P2 |
| S-07 | Providers near you | Pick favorites, from S-18 and S-30 | F-07 | Yes | P2 |
| S-08 | Dashboard | Overview of the active budget | F-21, F-28 | Yes | P1 shell, P5 live, P7 charts |
| S-09 | Budgets list | List and manage budgets | F-13, F-12 | Yes | P4 |
| S-10 | New budget | Choose From my history / Start empty, dates, currency, goal | F-13–F-15 | Yes | P4; two ways after launch (D-149) |
| S-11 | Budget editor / detail | Monthly plan, details, buckets, execution | F-13 | Yes | P4; plan after launch (D-148) |
| S-12 | Transactions | List with tabs: All · Needs review | F-16, F-18, F-12 | Yes | P5 |
| S-13 | Transaction form | Manual entry, receipt scan, reverse | F-16, F-17 | Yes | P5 |
| S-14 | Accounts list | | F-09, F-12 | Yes | P3 |
| S-15 | Account form / detail | Create, edit, archive; its transactions | F-09 | Yes | P3 |
| S-16 | Payors list | With "Complete details" | F-10, F-12 | Yes | P3 |
| S-17 | Payor form | | F-10 | Yes | P3 |
| S-18 | Providers list | With favorites and "Complete details" | F-11, F-12 | Yes | P3 |
| S-19 | Provider form | | F-11 | Yes | P3 |
| S-20 | Import | Upload one or more statements or connect Plaid → review → confirm | F-19, F-20 | Yes | P6 (P9 Plaid) |
| S-21 | Reports | R1–R7, filters, PDF | F-22 | Yes | P7 |
| S-22 | Analyzer | AG-03 results | F-23 | Yes | P8 |
| S-23 | Forecast | AG-04 results | F-24 | Yes | P8 |
| S-24 | Advisor | Tabs: Advice (AG-05) · Offers (AG-06) | F-25, F-26 | Yes | P8 (Offers P9) |
| S-25 | Edit profile | Profile fields, About me, re-run assistant, password | F-08, F-05, F-06 | Yes | P2 |
| S-26 | Settings | Notifications, theme, delete account (with a confirmation dialog) | F-08 | Yes | P2 |
| S-27 | Setup: Import | Upload statements or connect a bank, or skip | F-05, F-19, F-20 | Yes | After launch (D-147) |
| S-28 | Setup: Accounts | List and add accounts | F-05, F-09 | Yes | After launch (D-147) |
| S-29 | Setup: Payors | List and add payors | F-05, F-10 | Yes | After launch (D-147) |
| S-30 | Setup: Providers | List and add providers; link to S-07 | F-05, F-11 | Yes | After launch (D-147) |
| S-31 | Setup: Budget | Create the first budget or finish | F-05, F-13 | Yes | After launch (D-147) |

Entry points to S-20: "Import" buttons on S-14, S-16, S-18 and S-12.

### 5.3 Key user flows
1. **Signup and onboarding:** S-01 Get started → S-02 (Google or email; on a duplicate email, an error) → S-05 (validate; Save) → S-27 (import statements or connect a bank, review, back; or Skip) → S-28 accounts → S-29 payors → S-30 providers (add, or pick nearby in S-07) → S-31 (create the budget in S-10, or finish without one) → S-08 or the new budget (D-147).
2. **New budget:** S-09 New → S-10 (choose From my history or Start empty; dates prefilled per D-010; currency; goal; on an overlap or past date, an inline error) → S-11 with the monthly plan filled or the usual categories empty, and any saved transactions of the period placed → type amounts → Save plan → add details if wanted.
3. **Little history:** S-10 From my history → the Budget Builder's progress → S-11 in Draft with rationales → edit → Approve (on failure, a message pointing to Start empty).
4. **Statement import:** S-14 Import → S-20 upload, one or more files (on a bad type or size, an error for that file) → extracting → review of each (matched again with what earlier reviews created; account, transactions, duplicates excluded, candidate payors/providers) → Confirm, or leave and resume later → transactions Confirmed → the rule allocates them → the rest go to S-12 Needs review.
5. **Record and allocate:** S-12 New → S-13 (manual or scan receipt) → Save (Confirmed) → auto-allocated, or Needs review → (P8) an AG-02 suggestion → Approve, Change or Skip.
6. **Reverse:** S-12 → an Allocated transaction → Reverse → confirm → a linked reversal is created; the bucket's net amount for the pair is 0.
7. **Delete account:** Avatar → S-26 → Delete account → type DELETE → everything is purged → confirmation email → S-01.

### 5.4 Screen content
- **All lists** (S-09, S-12, S-14, S-16, S-18): rows show the icon, name, key fields, currency-formatted amounts and locale dates. Search, filters, sort and pagination follow F-12. Empty state: an illustration, one sentence, and primary actions "Add manually" and "Import". Loading: skeleton rows. Error: "Something went wrong. Try again" with a retry.
- **S-08 Dashboard:** goal progress ring/bar, income and expense vs the plan through this month, over-budget items, Alerts card, Needs-review count (links to S-12), recent activity (10 items). Empty state per AC-21.3.
- **S-11 Budget editor:** header (name, dates, base currency, goal), the monthly plan (AC-13.20), then two sections (Incomes and Expenses), category → detail tree, and per item its frequency, amount, schedule, dates and linked payor/provider. Each item shows its buckets as a bar timeline, with a table on request (period, expected amount and date, real amount and date, status) (AC-13.18). Draft budgets show the agent rationales, with Approve and Discard.
- **S-12 Transactions:** tabs All and Needs review (AG-02 suggestions inline, with Approve, Change and Skip, and manual Allocate). There is no Pending tab: imports are confirmed on S-20 (D-140). Status chip per row. Allocated rows show "Reverse" only.
- **S-20 Import:** stepper Upload → Extracting → Review → Done. The review has three panels: Account, Transactions (with duplicates flagged), New payors/providers. With several files, the upload step shows each one's progress and result. It also lists unfinished reviews and statements of the last 24 hours that couldn't be read, refreshing while one is read; Done links to the next review waiting. Each connected bank is listed with its accounts shown as a star around Budgety, its last update, Refresh and Disconnect.
- **S-22/S-23/S-24:** each shows its latest result card with the generated-at time, a Refresh button with the remaining daily runs, a list of findings, and an empty state "No analysis yet — create a budget and record transactions". On agent failure, a human-readable message.
- **S-26 Settings:** notification toggles, theme selector, and a Danger zone with Delete account.
- **Formats:** money uses the entity's own currency, or the budget base currency in budget contexts, in `Intl` locale format with the currency code. Dates are in the user's locale and timezone. The locale comes from the browser (D-086).

## 6. Domain and data

### 6.1 Concepts
| Entity | Purpose | Key attributes | Owner | Lifecycle |
|---|---|---|---|---|
| User | Login identity | email, auth method(s), password set date | self | Hard-deleted with all data (D-016) |
| Profile | Contact data and preferences | first/last name, phone, home and job Address, timezone, avatar, theme, notification prefs, onboarding step | User | Editable |
| ProfileInsight | Output of the assistant | family, hobbies, routines (weekday/weekend), transcript text | User | Editable, replaced on re-run |
| Account | Where money sits | name, institution, type, currency, balance, country, domain, icon, source, archived | User | CRUD. Deletable only with no transactions, otherwise archived |
| Payor | Who pays the user | name, category, currency, country, domain, icon, archived | User | Same as Account |
| Provider | Whom the user pays | name, category, currency, country, address, domain, icon, favorite, archived | User | Same as Account |
| Budget | A plan for a period | name, base currency, start, end, status (Draft = unapproved AG-01 output; Active = saved; Closed = set automatically the day after its end date, read-only, but late transactions and reversals still count in its buckets), creation mode (Manual/Assisted/Automatic) | User | CRUD. Deleting it unallocates its transactions |
| Goal | Budget target (one per budget) | savings target, optional min income, optional max expense | Budget | Editable |
| Category | Groups items | name, kind (income/expense), 50/30/20 class (needs/wants/savings, expense only), monthly amount (optional, D-148) | Budget | Added and given amounts in the monthly plan; deleted from the editor |
| BudgetItem | An expected flow: a detail, or the category's own monthly line | name, frequency, interval N (custom), expected amount, schedule, start, end, linked payor/provider, category line (yes/no) | Category | Details: CRUD. The line follows the plan. Edits regenerate its buckets |
| Bucket | One period of an item | period start/end, expected amount, expected date, real amount, real date | BudgetItem | System-generated |
| Transaction | A real money movement | type, date, amount, currency, FX rate, base amount, description, account(s), payor/provider, source, status, bucket, reversal-of | User | Pending/Confirmed: editable and deletable. Pending lasts only for a moment while an import is confirmed. Allocated: immutable, only reversible |
| ImportJob | One statement upload or Plaid sync | source, file name, status, counts, errors, rows to review | User | System-created. Its review waits until the user confirms or discards it. The file is deleted after extraction |
| PlaidConnection | A Sandbox Plaid item (up to 5 per user) | institution, item reference, last sync | User | Revoked on disconnect or account deletion |
| AgentResult | Latest output per agent | agent, trigger (weekly/on-demand), generated at, content | User | Replaced by newer runs; older ones deleted after 12 months, the latest per budget and agent always kept (D-146) |
| Offer | Found by AG-06 | provider, title, summary, link, valid until, found at | User | Read-only, dismissable |
| Alert | In-app notice | kind, message, link, dismissed | User | Dismissable |
| AgentLog | Agent errors and runs (`agent_logs`) | agent, user, input summary, error, timestamp | System | Append-only, deleted after 90 days or with the user (D-146) |
| FxRate | A conversion rate | from, to, date, rate | System | Cached |

### 6.2 Business rules and invariants
1. Every user-owned row is visible and editable only by its owner.
2. A Budget's length is ≤ 1 year, both days included (D-087); its start is ≥ the creation date; budgets of the same user never overlap; Drafts are checked at approval (D-010, D-116).
3. Every BudgetItem belongs to exactly one Category of its budget, and the item's kind matches the category's kind.
4. An item's start/end lie inside its budget's dates, also after the budget's dates change (D-090).
5. Bucket periods: monthly → calendar months; weekly → Mon–Sun weeks; partial periods at either end are separate buckets; biweekly/custom → per occurrence; yearly/one-time → one bucket for the item's range.
6. A bucket's expected amount = the item amount if the item's expected date falls in the bucket, else 0 (D-009). A non-existent day of the month → the last day of the month (D-033).
7. An Income has exactly one payor and no provider; an Expense has one provider and no payor; a Transfer has two different accounts and neither (D-011).
8. Transfers never affect budget totals or buckets.
9. Only Confirmed Income/Expense transactions can be allocated; allocation sets status = Allocated.
10. An Allocated transaction can't be edited or deleted; a reversal is linked to it, has the opposite sign and the same bucket (D-031).
11. Base-currency amount = amount × FX rate on the transaction date (rate date = transaction date), computed and stored when the transaction is allocated, and never recomputed while it stays allocated (D-027). Exception: a reversal copies the original's rate and amounts (D-097).
12. Auto-allocation applies only under the rule in D-012; an agent never allocates without user approval.
13. A bucket's real amount = the sum of the base amounts of its allocated transactions (reversals included).
14. Deleting a budget unallocates its transactions (status → Confirmed); the transactions are not deleted.
15. Account deletion removes all of the user's data, including Allocated transactions (D-016).
16. Imports never create duplicates (account + date + amount + description) and never keep the raw file (D-019).
17. At most 5 on-demand agent runs (AG-03/04/05 combined) per user per day (D-029).
18. Every agent error is written to `agent_logs`, and the UI only shows a human-readable message.
19. No financial values or PII beyond a user ID are sent to PostHog (D-007).
20. Password users must change their password at 180 days; Google-only users are exempt (D-020).
21. A budget's base currency is fixed while it has allocated transactions (D-098).
22. Account balances change in the account's own currency, by the stored converted amount, so edits, deletions and reversals undo them exactly (D-094).
23. Only a website is stored for a payor's or provider's logo, never the image. A website suggested by AI is saved only after the user's review (D-134).
24. A move between two of the user's accounts is one Transfer, never an income plus an expense; imports join or create it, and count it once (D-144).

## 7. Integrations and AI agents

### 7.1 External services
| Service | Purpose | Data in/out | Source | Notes |
|---|---|---|---|---|
| Vercel (hosting) + Neon Postgres + Neon Auth + Vercel Blob | App hosting, database, auth (Google + email), file storage | All app data | D-001, D-053, D-055 | Vercel Pro while the eve agents stay (D-132, D-135); free tiers for the rest (D-050) |
| eve framework on Vercel | AI agent runtime | Agent inputs/outputs | constitution § Agents | Plus a scheduler for weekly runs (D-036) |
| Claude Haiku 5.5 | All LLM work: extraction, chat, agents | Prompts with the user's financial and profile data | specs.md § Architecture; D-029 | Usage limits per rule 17 |
| Claude web search + web fetch tools | Offer Scout: find offer pages, fetch them weekly, 2 interest searches/week | Provider names, location, interests → offers | D-004, D-057 | Replaces Browserbase/Stagehand; search $10/1,000, fetch free |
| Plaid (Sandbox) | Bank account and transaction import | Sandbox accounts and transactions | D-005 | Sandbox only in v1 |
| Google Maps / Places | Map pin, geocoding, timezone, nearby provider suggestions | Addresses → places, coordinates | specs.md § Tools; D-025 | Cached 30 days; 5 km radius; ≤ 10 per category (D-125) |
| ElevenLabs | Voice input (speech to text) for the assistant | Audio stream → transcript | specs.md § Tools; D-024 | P9; Budgety stores no audio; 15 minutes a month (D-120, D-124) |
| Resend | Password reset, account deletion confirmation, weekly digest | Email address, digest content | specs.md § Tools | |
| PostHog | Product event tracking | Events without financial values | specs.md § Features; D-007 | |
| Frankfurter | Historic daily rates for any ISO 4217 pair | Currency pair, date → rate | D-027, D-060 | Free, no key; cached per pair and date |
| Logo.dev (Community) | Brand icons by domain, or by institution name for accounts | Domain or name → image | D-026, D-062, D-084 | Free; attribution in footer; initials fallback |
| @react-pdf/renderer | PDF export of reports | Report data → PDF | specs.md § Architecture | |

### 7.2 AI agents
| ID | Agent | Purpose | Trigger | Inputs → Outputs | Human approval | On failure |
|---|---|---|---|---|---|---|
| AG-01 | Budget Builder | Draft a full budget | User picks From my history with little history (S-10) | Up to 12 months of transactions, profile insights, favorites → Draft budget with rationales | User approves the Draft (AC-15.2) | Message pointing to Start empty; `agent_logs` |
| AG-02 | Transaction Allocator | Suggest an item + bucket for unmatched transactions | A transaction lands in Needs review | Transaction, the items and buckets of the budget covering its date, history → suggestion + reason | Approve / Change / Skip per transaction | The item stays in Needs review with no suggestion; `agent_logs` |
| AG-03 | Analyzer | Descriptive analysis: execution vs plan, warnings, insights | Weekly + Refresh | Budget, buckets, transactions, goal, favorites → findings, alerts | None (informational) | The last good result is kept; message; `agent_logs` |
| AG-04 | Forecaster | Predict the end-of-period outcome | Weekly + Refresh | Current and historical execution → projections per category and goal | None | Same as AG-03 |
| AG-05 | Advisor | Prescriptive actions toward the goal | Weekly + Refresh | Analyzer/Forecaster outputs, budget, best-practice rules → ranked actions with impact | The user decides whether to act; nothing changes automatically | Same as AG-03 |
| AG-06 | Offer Scout | Promotions and opportunities | Weekly, and once when a provider is starred | Favorite providers, location, insights → offers with source links | None; the user can dismiss offers | The week is skipped; `agent_logs` |
| AG-07 | Document Extractor | Extract statements and receipts; suggest websites and countries | Upload on S-20 / S-13; "Complete details" | File → account, transactions, candidate entities / receipt fields; names → website, country, city | User review and confirm (AC-19.1, AC-17.3) | Partial results + message; `agent_logs` |
| AG-08 | Profile Assistant | Conversational intake of family, hobbies, routines | S-06 / S-25 | Chat (text; voice in P9) → structured ProfileInsight | User confirms the summary (AC-06.2) | Message + Skip; `agent_logs` |

## 8. Constraints and non-functional requirements
- **Stack (constitution):** Next.js 16 App Router only, React 19, Server Components by default, `"use client"` only where needed, data fetching in Server Components, Server Actions in `actions/`, route handlers in `app/api/` with no business logic, uncached by default. TypeScript strict, no `any`, explicit types. Tailwind CSS + shadcn/ui with CSS variables only (no hex or raw color classes). Schema validation for every input (library chosen in architecture).
- **Process (constitution):** each phase builds mock-data UI first and is checked visually, then wired up (D-037). One feature at a time. Every feature testable on completion. `ui-registry.md` is read before and updated after every component. Read the Next.js docs and the MCP docs before using a library.
- **Errors:** no empty catch blocks; console errors prefixed `[name]`; API errors return 500 with a generic message; agent errors go to `agent_logs`.
- **Config:** every key in `.env.local` (dev) and in Vercel env vars; nothing is hard-coded. The user supplies the keys at build time (Resend, ElevenLabs, Google Maps, Anthropic, Plaid Sandbox, PostHog).
- **Conventions:** kebab-case folders, PascalCase components, camelCase utilities, `@/` imports, one component per file, barrel exports only in `components/ui/`, no TODO comments, comments only explain why.
- **Cost / free tier:** stay within free tiers where possible, except Vercel Pro while the eve agents stay (D-135). Cache Places and FX results, use Haiku 5.5 for all LLM work, limit on-demand runs to 5 per day, run voice and Plaid late, Plaid in Sandbox only.
- **Privacy:** financial data stays in the app DB; raw statements are deleted after extraction; Budgety never stores voice audio; hard delete on account deletion; PostHog gets no financial values or PII.
- **Security:** password policy and 180-day renewal (password users); sessions survive restarts to keep onboarding progress; strict per-user data isolation.
- **i18n:** English UI; money and dates in the browser's locale (D-086); any ISO 4217 currency; the timezone comes from the profile.
- **Accessibility:** WCAG 2.1 AA contrast in both themes; every action can be done with the keyboard; form errors are announced. (Standard practice; see section 12.)
- **Performance:** the dashboard renders in < 2 s with 1,000 transactions on the active budget (not measured yet).

## 9. Delivery phases
| Phase | Goal | Features | Mocked vs real | Exit criteria | Depends on |
|---|---|---|---|---|---|
| P1 Foundations | Shell, theme and real auth | F-01, F-02, F-03, F-04, F-27 (setup) | Real: auth, DB, theme, PostHog, `agent_logs` table (used by AG-07/AG-08 from P2). Mock: dashboard content | Sign up/in with Google and email, reset password, toggle theme on every page, see the full nav; `ui-registry.md` exists | — |
| P2 Profile & onboarding | Complete and edit a profile | F-05, F-06 (text), F-07 (UI), F-08 | Real: profile, assistant (Haiku), settings, delete, a minimal Provider table (name, category, address, favorite) so favorites can be saved. Mock: Places suggestions | A new user completes S-05→S-06→S-07 with mock suggestions and lands on the dashboard; deleting the account purges data | P1 |
| P3 Entities | Manage accounts, payors, providers | F-09, F-10, F-11, F-12 | Real: CRUD, logo lookup, favorites | CRUD with search/filter/sort/pagination works on all three lists | P1 |
| P4 Budgets | Manual budgets with buckets | F-13 | Real: everything for Manual mode | Create the AC-13.8 and AC-13.9 budgets and see their exact buckets; overlap/date errors appear | P3 |
| P5 Transactions | Record, allocate, reverse; live dashboard | F-16, F-17, F-18 (rule), F-21 | Real: transactions, FX, receipt extraction, rule allocation, dashboard data | A manual expense auto-allocates and updates the bucket and dashboard; a reversal nets to 0; a non-matching transaction shows in Needs review | P4 |
| P6 Statement import | Import history and assisted budgets | F-19, F-14 | Real: extraction, dedupe, review | Upload a sample csv and pdf → review → confirm creates the entities and transactions with duplicates skipped; Assisted pre-fills a budget | P5 |
| P7 Reports | Reports and charts | F-22, F-21 (charts) | Real | All reports show correct totals for seeded data and export to PDF | P5 |
| P8 AI agents | Agents and alerts | F-15, F-18 (agent), F-23, F-24, F-25, F-28 | Real: agents on eve, weekly schedule | Automatic builds a Draft to approve; AG-02 suggests for Needs review; Analyzer/Forecast/Advice pages show results; the 6th refresh is refused | P6, P7 |
| P9 External integrations | Costly or optional services | F-07 (Places), F-06 (voice), F-26, F-20 | Real: Places, ElevenLabs, Offer Scout + Resend digest, Plaid Sandbox | Real nearby suggestions; voice chat; the Offers tab fills and the digest arrives when opted in; Plaid Sandbox import works | P8 |

## 10. Issues found
| ID | Category | Source | Problem | Resolution |
|---|---|---|---|---|
| ISS-01 | Stack inconsistency | specs.md § Features "InsForge authentication" vs § Architecture "Auth + DB + Storage + Realtime \| Vercel" | Two backends named | D-001 |
| ISS-02 | Contradiction | specs.md § Features / § Budget Management "3 ways" lists 2; § AI Agents "automatically option" | Missing third way | D-002 |
| ISS-03 | Contradiction | specs.md § AI Agents "Advisor ((Expense Optimization))" vs § Expense Optimization (weekly promo search) | Two jobs under one name | D-003 |
| ISS-04 | Foreign content | specs.md § Architecture Browserbase "Company research", "research synthesis" | Copied from another project | D-004 |
| ISS-05 | Cost / tier | specs.md Plaid in § Features vs § Tools "free tier"; Plaid not in the architecture table | Paid service, coverage unknown | D-005, D-006 |
| ISS-06 | Stack / UX | specs.md § Features "PostHog analytics charts on dashboard" | PostHog has no financial data | D-007 |
| ISS-07 | Domain ambiguity | specs.md § Budget Management "Goal in terms of savings, incomes, expenses" | Goal shape undefined | D-008 |
| ISS-08 | Domain ambiguity | specs.md § Budget Management "Days at beginning or the end ... separated buckets" | Expected amount in partial buckets | D-009 |
| ISS-09 | Contradiction | specs.md § About "whole calendar year" vs "no previous to the current date" | Default period | D-010 |
| ISS-10 | Domain ambiguity | specs.md § Transactions "associated to account, payor, provider" | Transfers; payor XOR provider | D-011 |
| ISS-11 | Domain ambiguity | specs.md § AI Agents "when app cannot automatically allocate" | Match rule undefined | D-012 |
| ISS-12 | Gap | specs.md § Features "Reporting: key reports" | No reports named | D-013 |
| ISS-13 | Implied / UX | specs.md § Features sidebar list | No Budgets entry; duplicate Logout | D-014 |
| ISS-14 | Domain ambiguity | specs.md § Creating a profile "favorite providers", § Features "prefered vendors" | Favorites vs Providers | D-015 |
| ISS-15 | Security / contradiction | specs.md § Transactions "cannot be deleted" vs § Creating a profile "delete his account and own data" | Immutability vs deletion | D-016 |
| ISS-16 | Gap | specs.md § Accounts "last x months" | Unfilled parameter | D-017 |
| ISS-17 | Copy-paste | specs.md § Payors / § Providers "If accounts are created via statements or plaid" | Repeated text; one shared flow | D-018 |
| ISS-18 | Gap | specs.md § Accounts statement upload | Duplicates, limits, retention | D-019 |
| ISS-19 | Gap / security | specs.md § Security "password renewal every x time"; "Email (username)" | Unfilled; OAuth users | D-020 |
| ISS-20 | Empty section | specs.md § Login / Logout | No content | D-021 |
| ISS-21 | Empty section | specs.md § Update Profile | No content | D-022 |
| ISS-22 | Implied | specs.md § Creating a profile | Onboarding order | D-023 |
| ISS-23 | Cost / UX | specs.md § Creating a profile voice; § Tools ElevenLabs | Cost, fallback, audio retention | D-024 |
| ISS-24 | Implied | specs.md § Creating a profile "radius <= 5 miles" | Source, which address, volume | D-025 |
| ISS-25 | Implied | specs.md "Brand Icons must be added by the app" | No source | D-026 |
| ISS-26 | Implied | specs.md § Budget Management "must be converted" | FX source and policy | D-027 |
| ISS-27 | Gap | specs.md § Expense Optimization "opt-in opt-out" | Defaults, location | D-028 |
| ISS-28 | Cost / gap | specs.md § AI Agents | Agent triggers, limits, model | D-029 |
| ISS-29 | UX | specs.md § AI Agents Transaction allocator | Where suggestions appear | D-030 |
| ISS-30 | Domain ambiguity | specs.md § Transactions "approved and allocated" | Lifecycle states | D-031 |
| ISS-31 | Domain ambiguity | specs.md § Budget Management | Editing budget dates | D-032 |
| ISS-32 | Contradiction | specs.md § Budget Management income frequencies include "biweekly, custom period", expenses "custom" only | Mismatched lists | D-033 |
| ISS-33 | UX | specs.md "Dark/Light Mode" | Default theme | D-034 |
| ISS-34 | Gap | specs.md (multi-country users) | Language, locale, timezone | D-035 |
| ISS-35 | Missing artifacts | constitution § Errors `agent_logs`, § How to build `ui-registry.md`, § Agents eve; specs.md "Logo to be created by Figma", "API key provided" (no `.env.local`) | Not present in repo or data model | D-036 |
| ISS-36 | Process ambiguity | constitution § How to build "Full page UI built with mock data first" | Per phase or all up front | D-037 |
| ISS-37 | Gap | specs.md § Security trailing empty bullet; "session management to save user progress" | Unfinished list | D-021 (session = onboarding resume) |
| ISS-38 | Stack | specs.md § Architecture "Input validation \| Schema validation" names no tool | Library unnamed | D-047 |
| ISS-39 | Contradiction | specs-draft-0.2 § 5.4 S-12 "Pending (imports to confirm)" vs the app, where S-20 confirms every import | A tab that is always empty | D-140 |
| ISS-40 | Domain gap | specs-draft-0.2 F-19 says nothing about transfers inside a statement | Card payments count as income and expense | D-141, D-144 |

## 11. Open questions
None. Every issue was validated with the user (D-001 – D-152). The performance target in § 8 hasn't been measured.

## 12. Recommended fixes to source docs
**specs.md**
- § Features and § Budget Management: change "3 ways" lists to Manual, Assisted, Automatic (D-002).
- § Features: replace "InsForge authentication" with the Vercel-based auth (D-001). § Architecture: remove the Browserbase/Stagehand rows; change the AI-model purpose to "extraction, allocation, analysis, advice"; add rows for Plaid (Sandbox), ElevenLabs, Google Maps, Resend, the eve agent runtime and the scheduler.
- § Features sidebar: add Budgets (D-014). Rename "Advisor ((Expense Optimization))" to "Advisor" and add an "Offer Scout" agent (D-003).
- § Budget Management, expense item "End date ... when the income(s) finishes" → "expense(s)". Unify the frequency lists (D-033).
- § Payors / § Providers: "If accounts are created via statements" → reference the shared Import flow (D-018).
- Fill in § Login / Logout and § Update Profile (D-021, D-022); replace "x months" with 12 and "x time" with 180 days; remove the trailing empty bullet in § Security.
- "PostHog analytics charts on dashboard" → "Finance charts on dashboard; PostHog event tracking" (D-007).
- Typos: predifined → predefined; Frecuency → Frequency; coudl → could; additinal → additional; rutines → routines; Employeer → Employer; enterteinment → entertainment; HEalthcare → Healthcare; PLaid → Plaid; Analysys → Analysis; alocated → allocated; "Days at beginning or the end and allocated" → "are allocated"; "for him" → "for them".

**constitution.md**
- § Styling: the sentence ends with "styling, fonts," — finish it (for example "…colors, fonts, radii and spacing").
- § How to build: the "Before building any component" numbered list has steps 1–2 inside the ui-registry paragraph; move it under a ui-registry heading. State "per phase" for mock-first (D-037).
- § Agents: expand "Implemented in Vercel with eve framework" (scheduler, logging to `agent_logs`).
- § Before Using Any Library: the numbered list has only one item.
- Add an accessibility rule (WCAG 2.1 AA) if you want it enforced; this draft assumes it in § 8.

## 13. Traceability
| Source section | Covered by |
|---|---|
| specs.md title / Logo | IR-14, D-036 |
| § About the Project | § 1, F-13, F-21, ISS-09 |
| § The Problem It Solves | § 1, F-13 |
| § Features In Scope | F-01 – F-28, ISS-01 – 06, 12, 13 |
| § Features Out of Scope | § 2.2 |
| § Creating a profile (signup) | F-04 – F-08, S-02, S-05 – S-07, ISS-14, 15, 22 – 24 |
| § Login / Logout | F-04, S-03, S-04, ISS-20 |
| § Update Profile | F-08, S-25, ISS-21 |
| § Accounts Management | F-09, F-19, F-20, S-14, S-15, S-20, ISS-05, 16, 18 |
| § Payors Management | F-10, F-19, S-16, S-17, ISS-17 |
| § Providers Management | F-11, F-19, S-18, S-19, ISS-17 |
| § Budget Management | F-13 – F-15, S-09 – S-11, Budget/Goal/Category/BudgetItem/Bucket, ISS-02, 07 – 09, 31, 32 |
| § Transactions Management | F-16 – F-18, S-12, S-13, Transaction, ISS-10, 11, 30 |
| § Expense Optimization | F-26, AG-06, F-28, ISS-03, 27 |
| § Architecture | § 7.1, § 8, ISS-01, 04, 38 |
| § Tools | § 7.1, ISS-23, 24 |
| § Security | F-04, ISS-19, 37 |
| constitution § Engineering Mindset | § 8 |
| constitution § APIs | § 8 |
| constitution § Styling and fonts | F-02, AC-02.3 |
| constitution § TypeScript | § 8 |
| constitution § How to build | § 9, IR-10, D-037 |
| constitution § Next.js 16 Conventions | § 8 |
| constitution § Errors and exception handling | Rule 18, IR-09, AgentLog |
| constitution § Environment variables | § 8, D-036 |
| constitution § Comments / Folder and file conventions | § 8 |
| constitution § Before Using Any Library | § 8 |
| constitution § Agents | § 7.1, § 7.2, D-036 |
