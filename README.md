# Budgety

AI-assisted personal budgeting: plan what you expect to earn and spend, import your bank statements, and see how you're doing.

**Live:** https://budgety.gustavosanchez.dev

## Progress

The app is in production. All ten build phases (P0–P9) are built, with 26 of 28 features complete; the remaining gaps are listed in the [architecture, § 11.1](docs/architecture/architecture-design-draft-0.3.md#111-planned-not-in-place).

- **Progress page:** [docs/build/build-dashboard.html](docs/build/build-dashboard.html) shows every feature, its acceptance criteria, tests and deployments. GitHub shows the page's code, so download the file and open it in a browser.
- **Build log:** [docs/build/build-log.md](docs/build/build-log.md)
- **Deployments:** [docs/deploy/deploy-runbook.md](docs/deploy/deploy-runbook.md)

## Documents

- [Product spec](docs/specs/specs-draft-0.2.md)
- [Architecture](docs/architecture/architecture-design-draft-0.3.md)
- [Decisions](docs/decisions.md)

## Run it locally

Needs Node 24 and pnpm. The variable names are in [.env.example](.env.example); the setup steps are in the [build log](docs/build/build-log.md#how-to-run).

```bash
pnpm install
pnpm dev
```

| Command                        | What it does                              |
| ------------------------------ | ----------------------------------------- |
| `pnpm lint` · `pnpm typecheck` | Static checks                             |
| `pnpm test:unit`               | Unit and component tests                  |
| `pnpm test:integration`        | Tests against the Neon test database      |
| `pnpm test:e2e`                | Browser tests on a local production build |

Built with Next.js, React, Tailwind CSS, Drizzle, Neon Postgres, eve and Claude, on Vercel.
