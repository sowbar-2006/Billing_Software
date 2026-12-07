# Retail Billing & POS Software (Supabase + React + Node.js)

Retail shop billing, inventory management, Walk-in & Saved Customer Pay-Later tracking, UPI screenshot proof, returns (credit notes), expenses, and GST reporting powered by **Supabase (PostgreSQL)**.

## Tech Stack
- **Database:** Supabase PostgreSQL (`@supabase/supabase-js` + atomic PL/pgSQL RPC transactions)
- **Backend:** Node.js + Express
- **Frontend:** React + TypeScript + Vite + Tailwind CSS v4

## Supabase Setup (One-Time)
1. Create a free project at **https://supabase.com**.
2. Open **Supabase Dashboard → SQL Editor → New Query**, paste the contents of `supabase/schema.sql`, and click **Run**.
3. Copy `.env.example` to `.env` in the project root and fill in your credentials from **Project Settings → API**:
   ```env
   SUPABASE_URL=https://your-project-id.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
   PORT=4000
   ```
4. Build & start:
   ```bash
   npm run build
   npm start
   ```
5. Open **http://localhost:4000** and sign in with the default Cashier login:
   - **Username:** `cashier`
   - **Password:** `cashier123`

## Automated Tests
```bash
npm test
```

## Deploying on Netlify
The `/api/*` routes run as a Netlify Function (`netlify/functions/api.js`). Set these in the site's environment variables, scoped to Functions:

- `SUPABASE_URL`: your project URL (`https://your-project-id.supabase.co`)
- `SUPABASE_SERVICE_ROLE_KEY`: the Secret key (`sb_secret_...` or the legacy `service_role` key), **not** the publishable key

Environment variable changes only take effect after a new deploy.
