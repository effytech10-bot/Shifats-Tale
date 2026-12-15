# Shifat's Tales

Website and learning platform for Shifat's Tales (www.shifatstales.com): the public site, plus student and teacher dashboards for batches, materials, exams, results and payments.

Built with Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4 and Supabase. Hosted on Vercel.

## Run it locally

```bash
npm ci
npm run dev
```

Then open http://localhost:3000.

Create `.env.local` with:

| Variable | Used for |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase public (anon) key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only admin access (never expose to the browser) |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Image uploads |
| `CLOUDFLARE_R2_ACCOUNT_ID`, `CLOUDFLARE_R2_ACCESS_KEY_ID`, `CLOUDFLARE_R2_SECRET_ACCESS_KEY`, `CLOUDFLARE_R2_BUCKET_NAME` | PDF and file storage |
| `TRUST_CF_CONNECTING_IP` | Set to `true` only if the site is behind Cloudflare, so rate limits use the real visitor IP |
| `DIRECT_URL` or `DATABASE_URL` | Only for `scripts/apply-migration.js` |

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build (type errors fail the build) |
| `npm start` | Serve the production build |
| `npm test` | Unit tests (`tests/*.test.ts`, Node's test runner) |
| `npm run lint` | ESLint |
| `npx playwright test` | End-to-end tests in `tests/e2e` (needs a running app and a test database) |

## Database

Schema changes live in `supabase/migrations/` as SQL files, applied in filename order. Apply them to the Supabase project with the Supabase CLI or the SQL editor. Building or deploying the site does not run migrations.

`src/types/database.types.ts` is older than the latest migrations. To refresh it from the live schema:

```bash
npx supabase gen types typescript --project-id <project-ref> > src/types/database.types.ts
```

## CI

`.github/workflows/ci.yml` runs on every pull request and on pushes to `main`: install, type check, unit tests and build. Lint also runs, but only reports for now, because of older findings that are still being cleaned up.

Note: the old `Sync from upstream` workflow was removed because it overwrote this repository with the upstream one. To bring in upstream changes, merge them by hand on a branch and open a PR (steps in `CLAUDE.md`).
