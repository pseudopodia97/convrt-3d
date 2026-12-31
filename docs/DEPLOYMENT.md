# Deployment handoff

Status on 31 December 2026: the code is ready for Vercel with a Neon Postgres database. Nothing is online yet.
No passwords or keys belong in this file or anywhere else in the repository.

## Set up a new computer

Needs Node.js, git and Postgres 18 (`brew install postgresql@18` on a Mac).

```bash
git clone git@github.com:pseudopodia97/convrt-3d.git
cd convrt-3d
git switch feat/tower
npm install
npx prisma generate
node scripts/local-db.mjs
npx prisma migrate deploy
/opt/homebrew/opt/postgresql@18/bin/psql postgresql://convrt@localhost:5544/convrt3d -q -v ON_ERROR_STOP=1 --single-transaction -f prisma/backup/projects-2026-12-31.sql
npm run dev
```

Restore the backup **before** the first `npm run dev`, which adds the demo projects to an empty database. If the demo is already there, run `npm run db:stop`, delete the `.postgres` folder and start again from `node scripts/local-db.mjs`.

Then create your account at http://localhost:3000/login.

`prisma/backup/projects-2026-12-31.sql` holds the four projects (Kul Ecoloch, sds, Skyline Residences, Serenity Villa) with their floor plans, homes and traced images. It has no accounts and no visit requests.

## Put it on Vercel

1. Import the GitHub repository at https://vercel.com/new. Keep the build settings. Vercel publishes the `main` branch.
2. The first deployment fails with "DATABASE_URL is missing" until a database is connected. That is expected.
3. **Storage**: create a Neon database in the region closest to the clients, and connect it to the project. This sets `DATABASE_URL` and `DATABASE_URL_UNPOOLED`.
4. **Settings → Functions**: choose the region nearest the database. If they are far apart, every page is slow.
5. Redeploy. Production deployments create and update the tables; preview deployments don't.

Vercel's free plan is for personal, non-commercial use. Client work needs Pro.

## Turn on email (optional)

Email sends an alert for each visit request, password links to teammates, and "Forgot your password?" links. Without it everything else works, and the Team page gives links to send by hand.

1. Create a Resend account at https://resend.com, verify your domain there and create an API key.
2. In Vercel, under **Settings → Environment Variables**, add `RESEND_API_KEY`, `EMAIL_FROM` (an address on that domain) and `SITE_URL` (the public address, for example `https://homes.example`). All three are needed.
3. Redeploy, then book a visit to check that the alert arrives.

## Fill the online database

Use the Terminal app, not an AI chat: the address contains a password. Copy the value of `DATABASE_URL_UNPOOLED` from Vercel or Neon, then run these one at a time in the project folder:

```bash
read -rs "DATABASE_URL?Paste the address, then press Enter: " && export DATABASE_URL
```
```bash
/opt/homebrew/opt/postgresql@18/bin/psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 --single-transaction -f prisma/backup/projects-2026-12-31.sql
```
```bash
npm run studio:account -- you@example.com
```

- Use your own email in the last one. It asks for a password of at least 12 characters.
- Load the projects **before** creating the account, as the load needs an empty database. If it fails, it changes nothing, so it is safe to try again.
- Close that Terminal window afterwards, so nothing else runs against the online database by accident.

## Check it

- Kul Ecoloch, Skyline Residences and Serenity Villa are public as soon as they are loaded. "sds" is a draft.
- Open `/p/kul-ecoloch`, book a visit, sign in at `/login`, find it under **Visit requests**, then delete it.
