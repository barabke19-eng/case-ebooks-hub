# CASE & EBOOKS HUB

A production-ready full-stack web application for browsing Cases and Ebooks, gated behind a single ₦1,000 / 30-day Paystack subscription. Built with **Next.js 14 (App Router) + TypeScript + Prisma + PostgreSQL + NextAuth + Paystack + Tailwind CSS**.

> **The core guarantee of this app:** no user ever gets premium access without a payment that has been independently, server-side verified against Paystack's API. Nothing about subscription status is ever trusted from the browser — not a click, not localStorage, not a query param.

---

## 1. Tech stack

| Layer | Choice |
|---|---|
| Frontend | Next.js 14 App Router, React 18, TypeScript, Tailwind CSS |
| Backend | Next.js Route Handlers (co-located REST API) |
| Database | PostgreSQL via Prisma ORM |
| Auth | NextAuth (Credentials provider, JWT sessions), bcrypt password hashing |
| Payments | Paystack (Initialize Transaction, Verify Transaction, Webhooks) |
| File storage | S3-compatible object storage (AWS S3 / Cloudflare R2 / DO Spaces) via signed URLs |
| Deployment | Vercel (or any Node.js host) + managed Postgres (Neon / Supabase / RDS) |

---

## 2. Project structure

```
case-ebooks-hub/
├── app/                        # Next.js App Router
│   ├── page.tsx                # Landing page
│   ├── signup, login, forgot-password, reset-password
│   ├── dashboard/               # User dashboard (Home, Subscription, Payments, Profile)
│   ├── cases/, ebooks/          # Public listing + detail pages
│   ├── payment/result/          # Post-checkout redirect landing page
│   ├── admin/                   # Admin panel (Overview, Users, Cases, Ebooks, Payments, Categories)
│   └── api/                     # REST API routes (see section 6)
├── src/
│   ├── lib/                     # Core business/security logic (see section 3)
│   ├── components/              # Shared UI components
│   ├── middleware.ts            # Route protection (auth + role)
│   └── types/                   # NextAuth type augmentation
├── prisma/
│   ├── schema.prisma             # Full relational schema
│   └── seed.ts                  # First-admin + category + sample content seed
├── scripts/expire-subscriptions.ts  # Standalone cron alternative
├── vercel.json                  # Vercel Cron config for subscription expiry sweep
└── .env.example
```

---

## 3. Where the critical business logic lives

- **`src/lib/subscription.ts`** — `getUserAccessStatus()` / `isUserPremium()` are the *only* functions anywhere in the codebase that decide whether a user has premium access. They re-derive status from the database on every call and lazily flip `ACTIVE → EXPIRED` the moment `expiresAt` has passed.
- **`src/lib/paystack.ts`** — server-side `initializeTransaction`, `verifyTransaction`, and `verifyWebhookSignature` (HMAC-SHA512, constant-time compare). The Paystack secret key never leaves the server.
- **`src/lib/processPayment.ts`** — the single idempotent path that turns a verified Paystack reference into an activated subscription. Used by **both** the webhook and the client-facing verify/poll endpoint, so no matter which fires first, duplicate processing is impossible (checked inside a DB transaction).
- **`src/middleware.ts`** — blocks unauthenticated access to `/dashboard/*`, `/admin/*`, and sensitive APIs; blocks non-admins from `/admin/*`.
- **Every** Case/Ebook API route re-checks `isUserPremium()` server-side before returning protected content — the `content` field (Cases) and `filePath` (Ebooks) are structurally excluded from any response until that check passes.

---

## 4. Local setup

### Prerequisites
- Node.js 18+
- A PostgreSQL database (local via Docker, or a free tier from Neon/Supabase)
- A free Paystack test account (https://dashboard.paystack.com)

### Steps

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env
# Fill in DATABASE_URL, PAYSTACK_SECRET_KEY, NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY,
# NEXTAUTH_SECRET (generate with: openssl rand -base64 32), ADMIN_EMAIL, ADMIN_PASSWORD

# 3. Run migrations
npx prisma migrate dev --name init

# 4. Seed the database (creates first admin, default categories, sample content)
npm run seed

# 5. Start the dev server
npm run dev
```

Visit `http://localhost:3000`. Log in as the seeded admin at `/login` — you will be required to change the seeded password immediately (`mustChangePassword` flag).

### Testing payments locally
Paystack webhooks need a public URL. Use a tunnel:

```bash
npx ngrok http 3000
```

Then in the Paystack Dashboard → Settings → API Keys & Webhooks, set the webhook URL to:
```
https://<your-ngrok-subdomain>.ngrok-free.app/api/payment/webhook
```

Use Paystack's test card `4084 0840 8408 4081`, any future expiry, CVV `408`, OTP `123456`.

---

## 5. Environment variables

See `.env.example` for the full list with descriptions. Never commit `.env`. Key ones:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `PAYSTACK_SECRET_KEY` | Server-only. Used to initialize/verify transactions and validate webhook signatures. |
| `NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY` | Safe for the browser (not currently required by this flow since checkout is opened via the `authorization_url` returned by the backend, but included for future inline-checkout use). |
| `NEXTAUTH_SECRET` | JWT signing secret for sessions. |
| `SUBSCRIPTION_PRICE_NGN` / `SUBSCRIPTION_DURATION_DAYS` | Server-side source of truth for price/duration — never accepted from the client. |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Used only by `prisma/seed.ts` to create the first admin. Not read at runtime. |
| `CRON_SECRET` | Bearer token required to call `/api/cron/expire-subscriptions`. |
| `STORAGE_*` | S3-compatible bucket credentials for cover images and protected ebook files. |

---

## 6. API reference

```
Auth
  POST   /api/auth/register
  POST   /api/auth/[...nextauth]        (NextAuth: login/logout/session)
  POST   /api/auth/forgot-password
  POST   /api/auth/reset-password

User
  GET    /api/user/profile
  PATCH  /api/user/profile
  GET    /api/user/subscription
  GET    /api/user/payments

Subscription & Payment
  POST   /api/subscription/create-payment     (starts Paystack transaction; amount is server-fixed)
  GET    /api/payment/verify/:reference       (idempotent verify; used by the post-checkout page)
  POST   /api/payment/webhook                 (Paystack webhook; signature-verified, idempotent)

Cases & Ebooks (public, but premium content gated server-side)
  GET    /api/cases                 GET /api/cases/:slug
  GET    /api/ebooks                GET /api/ebooks/:slug
  GET    /api/ebooks/:id/download   (returns a short-lived signed URL, ACTIVE subscribers only)
  GET    /api/categories

Admin (ADMIN role required)
  GET    /api/admin/stats
  GET    /api/admin/users              PATCH/DELETE /api/admin/users/:id
  GET/POST /api/admin/cases            PUT/DELETE /api/admin/cases/:id
  GET/POST /api/admin/ebooks           PUT/DELETE /api/admin/ebooks/:id
  GET/POST /api/admin/categories       PUT/DELETE /api/admin/categories/:id
  GET    /api/admin/payments           PATCH /api/admin/payments?id=... (record refund only, always audited)
  GET    /api/admin/audit-logs

Background job
  GET    /api/cron/expire-subscriptions   (Bearer CRON_SECRET; sweeps expired subscriptions + reminders)
```

---

## 7. The payment flow, end to end

1. User clicks **Subscribe Now** → `POST /api/subscription/create-payment`.
2. Backend generates a unique reference, creates a `Payment` row with status `PENDING`, and calls Paystack's `/transaction/initialize` with an amount taken **only** from `SUBSCRIPTION_PRICE_NGN` on the server.
3. Backend returns Paystack's `authorization_url`; the browser redirects there.
4. User pays on Paystack's hosted checkout.
5. Paystack redirects back to `/payment/result?reference=...`, which polls `GET /api/payment/verify/:reference` every ~2.5s.
6. **In parallel**, Paystack also calls `POST /api/payment/webhook` — signature-verified with `PAYSTACK_SECRET_KEY`, and it independently re-verifies the transaction against Paystack's `/transaction/verify` endpoint (never trusts the webhook payload's own status field).
7. Whichever of steps 5/6 reaches `processVerifiedPayment()` first does the work (checks amount + currency match exactly what was charged for, flips `Payment.status → SUCCESSFUL`, activates/extends the `Subscription`); the other one sees `already_processed` and no-ops. This makes the whole flow idempotent and race-safe.
8. The dashboard, Case/Ebook pages, and download endpoint all independently call `isUserPremium()` — a fresh database check — on every request. Nothing about "the user just paid" is cached or trusted from the frontend.

---

## 8. Security checklist implemented

- ✅ Passwords hashed with bcrypt (cost 12)
- ✅ Zod input validation on every mutating endpoint
- ✅ Prisma parameterized queries (no raw SQL / no injection surface)
- ✅ Generic auth error messages (no account enumeration on login/register/forgot-password)
- ✅ In-memory rate limiting on register, forgot-password, create-payment, and download endpoints (swap for Redis in multi-instance production — see comment in `src/lib/rateLimit.ts`)
- ✅ Paystack webhook signature verified via constant-time HMAC comparison
- ✅ Server-side transaction re-verification, independent of webhook payload and independent of client claims
- ✅ Amount/currency double-checked against what was actually charged for
- ✅ Idempotent payment processing (DB-transaction-guarded) — no double activation
- ✅ Every admin mutation (suspend user, publish content, record refund, etc.) writes an `AuditLog` row with the acting admin's ID
- ✅ No endpoint lets an admin flip a payment to `SUCCESSFUL` — only the verified Paystack path can do that
- ✅ Protected Ebook files are never referenced by public URL — only short-lived signed URLs returned by an authenticated, subscription-checked endpoint
- ✅ Case `content` and Ebook `filePath` are structurally excluded from list/detail responses until the server-side check passes
- ✅ `mustChangePassword` flag forces the seeded admin to set a real password before use
- ✅ No stack traces, DB errors, or secrets ever surface in API responses (`withErrorHandling` wrapper)
- ✅ Secrets isolated to server-only env vars; nothing sensitive in `NEXT_PUBLIC_*`

---

## 9. Deployment (Vercel + managed Postgres)

1. Push this repo to GitHub/GitLab.
2. Provision a Postgres database (e.g. [Neon](https://neon.tech) or [Supabase](https://supabase.com)) and copy its connection string.
3. In Vercel: **New Project** → import the repo.
4. Add all variables from `.env.example` in Vercel's Environment Variables settings (set `NEXTAUTH_URL` to your production domain).
5. Deploy. Vercel runs `prisma generate` automatically via the `postinstall` script.
6. Run migrations against the production database once:
   ```bash
   DATABASE_URL="<production-url>" npx prisma migrate deploy
   DATABASE_URL="<production-url>" ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run seed
   ```
7. In the Paystack Dashboard, switch to **live** API keys and set the webhook URL to `https://yourdomain.com/api/payment/webhook`.
8. `vercel.json` already configures an hourly Cron job hitting `/api/cron/expire-subscriptions`. Vercel automatically sends `Authorization: Bearer $CRON_SECRET` for cron-triggered requests as long as `CRON_SECRET` is set in your project's environment variables.
9. Set up your object storage bucket (S3/R2/Spaces) and fill in the `STORAGE_*` variables; install `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner` and uncomment the implementation in `src/lib/storage.ts`.

### First login
Log in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`. You'll be prompted to set a new password immediately — this seeded password should be treated as single-use.

---

## 10. What's intentionally left as an extension point

To keep this scaffold focused and reviewable, a few pieces are stubbed with clear TODOs rather than fully wired to third-party accounts you don't have yet:

- **Transactional email** (`console.log` placeholders in register/forgot-password routes) — wire up SMTP/Resend/Postmark using the `SMTP_*` env vars.
- **Object storage** (`src/lib/storage.ts`) — the S3 client calls are written but commented out; uncomment once you have real bucket credentials.
- **Email verification enforcement** — the token/flow exists (`emailVerifyToken` on `User`), but login does not currently block unverified users; add that check in `src/lib/auth.ts` if you want it mandatory.

Everything else — auth, subscription logic, Paystack integration, premium content gating, admin CRUD + audit logging, search/pagination, and the full page set — is fully implemented and wired end-to-end.
