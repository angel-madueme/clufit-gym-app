# Clufit

Clufit is a web app a gym gives to its members to answer questions from the gym's own approved records, show each member their attendance and balance, record check-ins, take payments, and hand them off to a named desk officer on WhatsApp when it cannot answer. It serves one gym in version one, with the owner and staff supplying records through separate screens.

## Stack

- **Implemented now:** Next.js (App Router), React, TypeScript, CSS Modules with custom CSS design-system variables (`src/styles/tokens.css`), `lucide-react`, ESLint (`eslint-config-next`), and Vitest with Testing Library (`jsdom`).
- **Planned in project architecture (`AGENTS.md` / `docs/clufit-prd.md`):** Prisma, PostgreSQL with PGVector, paid-tier Gemini API, and Flutterwave.

## Getting Started

1. Install dependencies using npm (matching `package-lock.json`):

   ```bash
   npm install
   ```

2. Create a local environment file from `.env.example` and fill in values without committing `.env.local`:

   - **Windows (Command Prompt):**

     ```cmd
     copy .env.example .env.local
     ```

   - **macOS / Linux (or PowerShell / Git Bash):**

     ```bash
     cp .env.example .env.local
     ```

3. Start the development server:

   ```bash
   npm run dev
   ```

## Environment Variables

`.env.example` defines the expected environment variables grouped by purpose:

- **App:** `APP_URL`, `GYM_TIMEZONE`
- **Database:** `DATABASE_URL`, `DIRECT_URL`
- **Secrets:** `SESSION_SECRET`, `PIN_PEPPER`, `ACTIVATION_PEPPER`, `CRON_SECRET`
- **AI:** `GEMINI_API_KEY`, `GEMINI_ROUTER_MODEL`, `GEMINI_ANSWER_MODEL`, `GEMINI_EMBED_MODEL`, `EMBED_DIM`
- **Payments:** `FLUTTERWAVE_PUBLIC_KEY`, `FLUTTERWAVE_SECRET_KEY`, `FLUTTERWAVE_WEBHOOK_SECRET`, `PAYER_EMAIL_DOMAIN`

Never commit `.env`, `.env.local`, or real secret values.

## Available Scripts

Scripts defined in `package.json`:

| Script | Command | Purpose |
| --- | --- | --- |
| `npm run dev` | `next dev` | Start the Next.js development server |
| `npm run build` | `next build` | Create an optimized production build |
| `npm run start` | `next start` | Serve the production build |
| `npm run lint` | `eslint .` | Run ESLint across the repository |
| `npm run typecheck` | `tsc --noEmit` | Run TypeScript type checking |
| `npm run test` | `vitest run` | Run no-database unit and component tests |

## Build Status & Repository Layout

Currently built routes and files:

- `/` (`src/app/(marketing)/page.tsx`): Public member marketing page with the interactive preview, dot grid hero canvas, Problem section, and scroll-synced What It Does section.
- `/home` (`src/app/home/page.tsx`): Member home screen rendered with sample cached status data (`SAMPLE_HOME_STATUS`).
- `/icon.svg` (`src/app/icon.svg`): App favicon using Clufit primary color tokens.
- `src/app/layout.tsx`: Root layout loading `Space Grotesk` and `DM Sans` via `next/font/google`, setting `<page> | Clufit` title formatting, default description, and `noindex, nofollow` defaults.
- `tests/home-screen.test.tsx` & `tests/welcome.test.tsx`: No-database Vitest test suites (`tests/setup.ts`).

Reserved placeholder directories (`.gitkeep` only; not yet implemented):

- Routes & API endpoints: `src/app/activate`, `src/app/owner`, `src/app/staff`, `src/app/api/ask`, `src/app/api/checkin`, `src/app/api/cron/nightly`, `src/app/api/payments/initiate`, `src/app/api/payments/webhook` (and empty `src/app/welcome`).
- Server modules: `src/server/ai`, `src/server/auth`, `src/server/db`, `src/server/payments`, `src/server/private`, `src/server/retrieval`, `src/server/router`.

## Design Tokens

`src/styles/tokens.css` is the single source of truth for design tokens (color primitives and roles, spacing, sizing, layout, focus rings, glass card surfaces, radii, shadows, motion, and typography). Components style against CSS variables rather than hardcoded hex colors or raw scale values, and bind `Space Grotesk` and `DM Sans` through `--font-space-grotesk` and `--font-dm-sans` in `src/app/layout.tsx`.

## Documentation & Project Rules

- Product Requirements Document: [docs/clufit-prd.md](docs/clufit-prd.md)
- Agent & codebase instructions: [AGENTS.md](AGENTS.md)
- Detailed coding, security, privacy, testing, and token rules: [.agent/rules/](.agent/rules/)
- Screen building skill: [.agent/skills/build-screen-from-requirement-block/SKILL.md](.agent/skills/build-screen-from-requirement-block/SKILL.md)
