# Kattona — Peer-to-Peer Roof Box Rental

**Kattona** (Finnish: "as a roof") is a production-ready MVP for renting roof boxes between private individuals in the Helsinki metropolitan area.

## Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 15 (App Router) |
| Styling | Tailwind CSS (custom design system) |
| Database | PostgreSQL + Prisma ORM |
| Auth | NextAuth.js (Google, Apple, Email magic link) |
| Payments | Stripe Connect (separate charges + transfers) |
| State | Zustand (persisted search context) |
| Email | Resend / SMTP |
| Plate lookup | CarsXE API (mock included for dev) |

---

## Quick start

### 1. Clone and install

```bash
git clone https://github.com/your-org/kattona.git
cd kattona
npm install
```

### 2. Configure environment

```bash
cp .env.example .env.local
# Fill in values — see notes below
```

**Minimum required for local dev:**
- `DATABASE_URL` — PostgreSQL connection string
- `NEXTAUTH_SECRET` — `openssl rand -base64 32`
- `NEXTAUTH_URL` — `http://localhost:3000`
- `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` + `STRIPE_SECRET_KEY` — from [stripe.com/docs/keys](https://stripe.com/docs/keys) (test mode)
- All others can remain empty for initial local run; plate lookup uses built-in mock.

### 3. Database setup

```bash
npm run db:push       # Push schema to DB
npm run db:generate   # Generate Prisma client
npm run db:seed       # Seed demo listings
```

### 4. Run dev server

```bash
npm run dev
# Open http://localhost:3000
```

### 5. Stripe webhooks (local)

```bash
stripe listen --forward-to localhost:3000/api/stripe/webhook
# Copy the whsec_... secret to STRIPE_WEBHOOK_SECRET in .env.local
```

---

## Project structure

```
src/
├── app/
│   ├── (auth)/          login page
│   ├── (main)/          home, search, listing/[id], list-your-box
│   │                    bookings, brands/[brand], legal/[doc]
│   ├── admin/           admin panel (role-protected)
│   └── api/             vehicle/lookup, boxes, bookings, stripe/*, auth
├── components/
│   ├── layout/          Nav, Footer
│   ├── home/            HowItWorks, TrustSection, OwnerCTA, FeaturedListings
│   ├── search/          HeroSearch, PlateInput, DateRangePicker, SearchResults, BarSelector
│   ├── listing/         ListingCard, ListingGallery, ListingSpecs, OwnerProfile, CompatibilityBanner
│   ├── booking/         BookingWidget (Stripe Elements + safety checklist)
│   └── admin/           AdminDashboard
├── lib/                 db.ts, stripe.ts, auth.ts, plate-lookup.ts, compatibility.ts
├── store/               searchStore.ts (Zustand)
├── types/               index.ts (all shared types + constants)
└── prisma/              schema.prisma, seed.ts
```

---

## Key flows

### Renter journey
1. Enter Finnish license plate on homepage → auto-detected via CarsXE API (mock in dev)
2. Confirm car or use manual fallback
3. Select city + dates → search results with compatibility badges
4. Open listing → compatibility banner, specs, owner profile, booking widget
5. Click "Reserve" → 5-point safety checklist (all required)
6. If not logged in → auth modal (Google / Apple / email magic link)
7. Stripe payment → booking confirmed

### Owner journey
1. "List your box" → 8-step flow (brand, bars, mounts, photos, price, calendar, location, declaration)
2. Submit → listing enters PENDING state
3. Admin approves → status → ACTIVE
4. Stripe Connect onboarding → bank account linked
5. After return confirmed → 85% transferred automatically

### Compatibility engine
- Checks `(listing.compatibleBars ∩ renter.selectedBars) ≠ ∅`
- Result: `yes` (green badge) / `check` (yellow, confirm with owner) / `no` (filtered out)
- "Other / Unknown" bars → always shows as "check"

---

## Security

- All API routes are authenticated via `getServerSession(authOptions)`
- Admin routes check `role: ADMIN | MODERATOR`
- Stripe webhooks verified with `stripe.webhooks.constructEvent`
- Deposit captured only after admin confirms damage (never auto-captured)
- GDPR: vehicle data stored only with explicit checkbox consent; deleted on account erasure

---

## Legal notice

All legal documents in `/src/app/(main)/legal/` are **drafts for testing purposes only**.
They must be reviewed and approved by a qualified Finnish lawyer (asianajaja) before the
platform processes real transactions.

---

## Deployment (Vercel)

```bash
# Set all env vars in Vercel dashboard, then:
vercel deploy --prod

# Run migrations after deploy:
npx prisma migrate deploy
```

Recommended Vercel settings:
- Region: `fra1` (Frankfurt, EU) for GDPR data residency
- PostgreSQL: Vercel Postgres or Supabase (EU region)
- Node.js: 20.x
