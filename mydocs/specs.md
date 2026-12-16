BUDGETY
- Logo to be created by Figma 

# Project Overview

## About the Project

Budgety is a full stack AI-powered app for personal budget control app that allows the user set a financial goal for the year and tracks the incomes, expenses based on a predifined budget for the whole calendar year.

The entire process is tracked on a dashboard with PostHog-powered analytics and a recent activity feed.

---

## The Problem It Solves

Budgety allow a user easily create and track a budget for management of his incomes and expenses in order to achieve a financial goal by the end of the year.

---


## Features In Scope

- Homepage with hero, how it works, features, footer
- Dark/Light Mode for the whole app
- Top navbar - Dashboard, Analyzer, Forecast, Advisor, Dark/Light Button, Profile (Avatar with menu for edit or logout)
- Side left bar - Accounts, Payors, Providers, Transactions, Reports, Logout Button
- InsForge authentication (Google OAuth or username/password with JWT Tokens)
- Redirect to dashboard after login
- Profile form with voice assistant for additional info
- Selection of prefered vendors based on location and additional data
- CRUD operations on personal accounts. Accounts can be created: manually, from uploaded statements and through PLAID integration to banking accounts
- CRUD operations on payors. Payors can be created: manually, from uploaded statements of accounts extracting and analyzing incoming transfers and through PLAID integration to banking accounts getting transaction details if possible
- CRUD operations on providers. Providers can be created: manually, from uploaded statements of accounts extracting and analyzing outgoing transfers and through PLAID integration to banking accounts getting transaction details if possible
- CRUD operations on budgets.  Budgets can be created in 3 ways: 
    - Manually. User input goal, income/expense categories, income/expense items with frequency, expected amount and expected date
    - Assisted. If history based in previous transactions if they exists, the app can suggest a predifined budget to be personalized/modified by the user.
- CRUD operations on transactions. No deletion after approved by user. - Transaction can be recorded Automatically, scanned receipts and and manually by user
- Search controls, filter, sort dropdown, pagination for all entities: accounts, payors, providers, transactions, budgets
- Dashboard with information about transactions, budget execution, warnings
- Reporting: key reports on budget execution based on personal finance best practices
- AI Agents integrated on app:
    - Budget Builder. Create budget if automatically option choosen by user. Analyze the historical transactions if exist, profile and suggest a budget hierarchy. Final decision by user.
    - Transaction allocator. Used when app cannot automatically allocate a transaction in budget. The final decision must be approved by user
    - Analyzer: Track the budget execution and provides warnings, alerts and suggestions based on goal and data of favorite providers. Give insights based on budget execution and attainment in money and time (Descriptive analytics)
    - Forecaster: Predicts the remaining budget to execute based on current and historical execution (Predictive analytics)
    - Advisor ((Expense Optimization)): Offer prescriptive actions to achieve the budget goal (Prescriptive analytics) using personal finance best practices.
- PostHog event tracking throughout
- PostHog analytics charts on dashboard

---

## Features Out of Scope

- Mobile app
- Team or multi-user accounts in version 1
- Payment or subscription system

---

# Use Cases

## Creating a profile (signup)
- At sign up with Google or username/password allow user create a profile with personal contact information and also information related to home, job, family, hobbies (additional info).
- Personal contact information includes:
    - First name
    - Last name
    - Email (username)
    - Phone (country code + number)
    - Home and Job Address (if apply). Can be entered in input text or pinned in a map: address, city, zip code, state, country
    - Timezone. Captured based on location
    - Avatar for profile if not available via Google
- The personal contact information is gathered via form.
- Additional info is based on a conversational agent (voice with fallback via text input in plain language) that request info about:
    - Family
    - Hobbies
    - Routines weekdays and weekends
- Additional info converted from speech to text, analyzed and saved properly in the user profile too.
- Once the additinal info is gathered and considering that info and locations, the app suggests the following providers in an radius <= 5 miles :
        - Healthcare providers associated with that city/location
        - Utilities providers associated with that city/location
        - Telecom providers (fixed and mobile) associated with that city/location
        - Supermarkets and Groceries stores
        - Other merchants based in hobbies and rutines
- The app brings the name, address, brand icon to show to the user.
- The user choose the relevants favorite providers for him and those are saved associated to his profile.
- User can delete his account and own data.

## Login / Logout

## Update Profile

## Accounts Management (CRUD operations)
- App support CRUD operations on accounts
- User can create manually the accounts used by him to receive incomes or pay expenses.
- The relevant information must be gathered including financial institution,type of account (example: checkings, savings, credit cards, brokerage).Brand Icons must be added by the app. Currency (USD, COP, MXN, etc.), balance.
- User can have accounts in multiples countries with different currencies.
- User can also upload a statements (pdf or csv or xlsx) where information can be extracted by AI/LLM for accounts creation
- User can optionally use PLAID to connect his accounts from several institutions to the app and get the relevant info.
- If accounts are created via statements or plaid, if possible , the app brings the last x months (up to 12 if possible) to create a expense/income history of the user based in his previous transactions.
- Based on this history, new providers and payors can be extracted to be confirmed by user.

## Payors Management (CRUD operations)
- App support CRUD operations on Payors
- User can create manually the payors that sent money to him: Ex: Employeer, Home renters, public companies (stocks)
- The relevant information must be gathered including company name,category of payor (example: employer, leasees, dividends, etc). Brand Icons must be added by the app. Currency (USD, COP, MXN, etc.).
- User can have payors in multiples countries with different currencies.
- User can also upload a statements (pdf or csv or xlsx) where information can be extracted by AI/LLM for payors creation
- User can optionally use PLAID to connect his accounts from several institutions to the app and get the relevant info.
- If accounts are created via statements or plaid, if possible , the app brings the last x months (up to 12 if possible) to create a expense/income history of the user based in his previous transactions.
- Based on this history, new payors can be extracted to be confirmed by user.

## Providers Management 
- App support CRUD operations on Providers
- User can create manually the providers whom he sents money: Ex: HEalthcare provider, Utilities (Gas company, electricity company, telecom providers, merchants, recurrent services, etc).
- The relevant information must be gathered including company name, category of provider (example: utilities, healthcare, groceries, enterteinment,  etc). Brand Icons must be added by the app, currency (USD, COP, MXN, etc.).
- User can have providers in multiples countries with different currencies.
- User can also upload a statements (pdf or csv or xlsx) where information can be extracted by AI/LLM for providers creation
- User can optionally use PLAID to connect his accounts from several institutions to the app and get the relevant info.
- If accounts are created via statements or plaid, if possible , the app brings the last x months (up to 12 if possible) to create a expense/income history of the user based in his previous transactions.
- Based on this history, new providers can be extracted to be confirmed by user.

## Budget Management 
- Budget includes:
    - Base Currency. Transactions in other currencies linked to this budget must be converted.
    - Start and End date for the whole budget that is different to budget items duration.
    - Goal in terms of savings, incomes, expenses.
    - Incomes grouped in categories. Each category (ex: salary, stock dividends, apartment renting) includes income items (ex: Vercel salary, MSFT stock, Bayview Apartment Rent). Each item has the following:
        - Frecuency: one time, weekly, biweekly, monthly, yearly, custom period
        - Expected amount
        - Expected date for one time or day/weekday/month for recurring items
        - Start date. Date in the year when the income(s) begins. Some items may run only during a part of the year 
        - End date. Date in the year when the income(s) finishes.
    - Expenses grouped in categories. Each category (ex: utilities, healthcare, rent, groceries) includes expenses items (ex: PG&E Electricity, Kaiser Permanente Fee, Food Groceries). Each item has the following:
        - Frecuency: one time, weekly, monthly, yearly, custom
        - Expected amount
        - Expected date for one time or day/weekday/month for recurring items
        - Start date. Date in the year when the expense(s) begins. Some items may run only during a part of the year 
        - End date. Date in the year when the income(s) finishes.
- All items must belong to a category
- For each income/expense items, a number of buckets are created based in frequency. For example, a monthly expense generates 12 buckets associated to it. Each bucket has the expected amount, real amount, expected date, real date. All of this info will allow to track progress and accuracy in the budget execution.
- User can create budgets of any length if wanted, but no longer than a year. The year budget period is the default. 
- Budget can start in any time but no previous to the current date when created
- Budgets shouldn't be overlapped in time for a user.
- Item buckets with monthly frequency go for calendar months inside the budget timeframe. Days at beginning or the end and allocated in separated buckets
- Item buckets with weekly frequency go for calendar weeks (Mon-Sun) inside the budget timeframe. Days at beginning or the end and alocated in separated buckets
- Item's Bucket execution can be visualizated and analyzed in reporting

- User can create a budget in three ways:
    - Manually. User input goal, income categories, income items, expense categories, expense items
    - Assisted. If history based in previous transactions exists, the app coudl suggest a predifined budget to be personalized/modified by the user.
- App support CRUD operations on Budgets
- If a budget is deleted, the transactions are kept associated to accounts, providers or payors.

## Transactions Management
- Transactions are effective operations between user and payors and providers. Each transaction is associated to account, payor, provider and must be matched to the right income/expense item and bucket.
- Transaction can be recorded:
    - Automatically via integration with the financial account via PLaid. All of them must be confirmed by user previous to be allocated.
    - Scanned image of receipts in the app.
    - Manually in a form input by user.
- Once the transaction is approved and allocated, cannot be deleted by user. Only a formal reverse transaction automatically, scanned or manually can be logged to net zero if the case.

## Expense Optimization
- The expense optimization agent weekly search and evaluates promotions and offers found through web search in the favorite providers but also provide relevant information about based in routines, hobbies, family. For example, the healthcare provider could have open a vaccination slot in his area at $0 cost for some special vaccine.
- These updates are notified in the app dashboard or via email automatically. User can opt-in opt-out.

# Architecture
| Layer                          | Tool                     | Purpose                                          |
| ------------------------------ | ------------------------ | ------------------------------------------------ |
| Framework                      | Next.js 16 (App Router)  | Full stack framework                             |
| Input validation               | Schema validation        | Input data validation                            |
| Auth + DB + Storage + Realtime | Vercel                   | Entire backend                                   |
| Cloud browser                  | Browserbase              | Company research — browsing company public pages |
| AI browser control             | Browserbase/Stagehand    | Company page interaction and content extraction  |
| AI model                       | Claude Haiku 5.5         | Matching, research synthesis, extraction         |
| Analytics                      | PostHog                  | Event tracking and dashboard charts              |
| PDF generation                 | @react-pdf/renderer      | Report/Analysys PDF rendering                    |
| Styling                        | Tailwind CSS + shadcn/ui | UI components and styling                        |
| Language                       | TypeScript strict        | Throughout                                       |


# Tools
If free tier available, use whenever possible to keep the app under this tier.
- Resend for email. API Key provided.
- ElevenLabs for voice agents and voices. API key provided. Optimize for reduce tokens/credits
- Google MAPS API. API key provided. Optimize for reduce tokens/credits
 


# Security
- Create strong username and password policies including password renewal every x time
- Use session management to save user progress when needed
- 
