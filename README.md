# GamePulse

**Your personal multi-store game price intelligence and deal alert platform.**

Track exact game editions across **Steam**, **Epic Games Store**, **Xbox / Microsoft Store**, and **PlayStation Store (PS4 & PS5)** with native regional currencies, historical price analytics, 4 independent alert triggers, automated 6-hour monitoring, and a live community deals radar.

- **Live App:** [game-deal-alerts.vercel.app](https://game-deal-alerts.vercel.app)

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=000)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=fff)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?logo=tailwindcss&logoColor=fff)
![Supabase](https://img.shields.io/badge/Supabase-Postgres_%2B_Auth_%2B_RLS-3FCF8E?logo=supabase&logoColor=000)
![Vercel](https://img.shields.io/badge/Deployed_on-Vercel-000?logo=vercel&logoColor=fff)

---

## Key Features

### 4-Storefront Tracking & Unified Cards
- **Steam** — Package-level edition locking (never confuses DLC, soundtracks, or upgrades with the base game), native regional pricing, HLS trailers, and screenshots.
- **Epic Games Store** — Hybrid search combining CheapShark deals with Epic's Store Content API for broader coverage and HD hero artwork, plus live Weekly 100% OFF Free Drops.
- **Xbox / Microsoft Store** — Direct Microsoft Display Catalog integration with native regional currencies (`INR`, `USD`, `GBP`, `EUR`, `CAD`, `AUD`, etc.), algorithmic Roman/Arabic numeral expansion (`2–39`) for smart search (e.g. `gta 6`, `Final Fantasy 16`), edition dropdown grouping, and 1080p HLS trailers.
- **PlayStation Store (PS4 & PS5)** — Regional Chihiro search with GraphQL `metGetProductById` + Concept media fallback, direct `.mp4` trailers, PS Plus price preference toggle, transparent **Public\*** vs. **My Price** dynamic pricing badges, and an optional **zero-storage, tab-only `npsso` session connector** (never saved to the database or logged).
- **Multi-Store Card Merge** — Tracking the same game edition and region on multiple stores automatically merges them into one card (`XBOX + PS`, `STEAM + EPIC`, etc.) with independent per-store alert rules.

### Alerts, Analytics & Personal Library
- **4 Independent Alert Rules** per tracked game/store:
  - **Target Price** — fires when verified regional price reaches or falls below your threshold
  - **Minimum Discount (%)** — fires when discount meets or exceeds your main percentage
  - **Smaller Deal Early Ping** — optional early alert for smaller discounts
  - **First Verified Listing** — notifies when an upcoming or unpriced game first lists a price
- **Price History & Deal Intelligence (`/price-history`)** — Historical line charts separated by region and currency (`7D`, `30D`, `90D`, `6M`, `1Y`, `ALL`), storefront-labeled dropdowns, live **verdict badges** (`ALL-TIME LOW // BUY NOW`, `NEAR LOWEST`, `ON SALE // CHEAPER BEFORE`, `FULL PRICE // WAIT FOR SALE`, `BASELINE TRACKING`), a full-spectrum **price range gauge pin**, and history-backed stats (`Avg Price`, `Avg Discount`, `Sale Frequency`, `Days Tracked`, `Last Sale`).
- **Wishlists & Categories (`/my-games`)** — Color-coded custom lists (`Cyan`, `Emerald`, `Purple`, `Amber`, `Indigo`, `Rose`) with instant card assignment, filtering, and counts (private per user via Supabase RLS).
- **Notification & Monitoring Dashboard (`/alert-activity`)** — Delivery health metrics (`Total Dispatches`, `Emails Sent` + `% rate`, `Queued`, `Failed Deliveries`), status/store filters, live refresh, and inline Resend error visibility.
- **Community Deals (`/community`)** — Shared radar where signed-in users can post verified deals (manual entry **or** 1-click **Auto-Fill** from Steam, Epic, Xbox, or PlayStation), upvote finds, filter by store, and sort by `Hot`, `Newest`, or `Biggest %`. Top upvoted deals automatically surface on the Landing Page.

### Cinematic Landing Page (`/`)
- Smooth scrolling powered by **Lenis** + **GSAP ScrollTrigger** choreography.
- **Auto-detected Region & VPN Support** — uses Vercel IP headers + browser fallback across major global regions (including `IN`, `US`, `GB`, `CA`, `AU`, `BR`, `CO`, `BG`, `EU`, `JP`, `SG`, and more). Non-default detected regions dynamically take the **1st slot** in both Hero and Live Feed filters.
- **Interactive 4-Store Compare Duel** — compare Steam, Epic, Xbox, and PlayStation prices side-by-side in native currencies.
- **Live Freebies & Subscription Marquees** (100% HD artwork via store + Steam fallback):
  - **Steam 100% OFF · Free to Keep**
  - **Epic Games Weekly Free Drops**
  - **Dual-Lane Xbox Game Pass Arcade** (*Joining This Month* + *Leaving Soon* with pause/resume controls)
  - **PS Plus Monthly Essential Free-to-Keep** + **Extra & Premium Game Catalog** marquee
- **Hover Trailers & OST Themes** — stream official trailers (`hls.js` / MP4) and verified soundtrack previews on tracked game cards in `/my-games`.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, Vite 8, React Router 7, Tailwind CSS v4 |
| **Motion & Media** | GSAP (`ScrollTrigger`), Lenis smooth scroll, `hls.js` |
| **Backend & Database** | Supabase (PostgreSQL, Auth, Row Level Security), Vercel Serverless Functions |
| **Automation & Email** | GitHub Actions (6-hour monitoring cron), Resend |
| **Storefront & Audio Data** | Steam Store API, CheapShark / Epic Content API, Microsoft Display Catalog, PlayStation Chihiro & GraphQL, Xbox Wire & PlayStation Blog RSS, Spotify / Deezer / iTunes previews |

---

## Project Structure

```text
api/
├── _lib/
│   ├── alert-email.js        # Resend email dispatch
│   ├── ps-store.js           # PlayStation search, media, PS Plus & session-only pricing
│   ├── region-currency.js    # Canonical region → currency map
│   └── store-highlights.js   # Xbox Game Pass RSS & Steam 100%-off free-to-keep
├── epic-free-games.js
├── epic-media.js
├── epic-search.js
├── game-theme.js
├── health.js
├── monitor-steam.js          # Scheduled multi-store price monitor
├── region.js                 # Vercel IP region detection
├── steam-details.js
├── steam-media.js
├── steam-search.js
├── top-deals.js
└── xbox-search.js            # Handles Xbox search/media + ?store=ps + ?mode=gamepass/steam-free
src/
├── components/               # AddGameModal, EditGameAlertsModal, AuthScreen, Select, MotionPrimitives
├── layouts/                  # DashboardLayout (responsive header + mobile bottom dock)
├── pages/                    # LandingPage, Overview, MyGames, PriceHistory, AlertActivity, CommunityDeals, Settings
└── services/                 # games, stores, alerts, wishlists, communityDeals, psnSession, regions, profile
supabase/migrations/          # Versioned Postgres schema, RPCs, RLS policies & grants
```

> **Note:** `api/*.js` is intentionally kept at **12** top-level serverless functions to stay within the **Vercel Hobby Plan** limit.

---

## Local Development

1. **Install dependencies:**
   ```bash
   npm ci
   ```

2. **Create `.env.local`:**
   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
   ```
   > Never place `SUPABASE_SERVICE_ROLE_KEY` or other secrets in a `VITE_` variable.

3. **Run the app:**
   ```bash
   # Frontend only
   npm run dev

   # Full stack (including /api/* serverless routes)
   vercel dev
   ```

4. **Server-side environment variables (Vercel / `.env.local` for `vercel dev`):**
   - `SUPABASE_SERVICE_ROLE_KEY` — used by `api/monitor-steam.js`
   - `MONITOR_SECRET` — bearer token protecting the scheduled monitor endpoint
   - `RESEND_API_KEY` — sends triggered alert emails
   - `SPOTIFY_CLIENT_ID` / `SPOTIFY_CLIENT_SECRET` — optional, enables Spotify-first OST previews

---

## Scripts

```bash
npm run dev      # Start Vite dev server
npm test         # Run Node unit tests
npm run lint     # Run ESLint across the repository
npm run build    # Build production bundle
npm run preview  # Preview production build locally
```

---

## Automated Price Monitoring

The GitHub Actions workflow triggers `api/monitor-steam.js` every **6 hours** to check eligible Steam, Epic, Xbox, and PlayStation tracked listings, persist verified snapshots in Supabase, evaluate alert rules without duplicates, and dispatch email notifications via Resend.

See [`docs/PRICE_MONITOR_SETUP.md`](docs/PRICE_MONITOR_SETUP.md) for the full monitoring, migration, and secret configuration guide.

---

## Security & Privacy Notes
- All personal tables (`tracked_games`, `alert_rules`, `wishlists`, `profiles`, `alert_events`) are isolated per user with **Supabase Row Level Security (RLS)**.
- `community_deals` and `community_deal_votes` allow public read-only viewing on the Landing Page; creating and deleting deals or toggling votes require authentication and enforce ownership.
- The optional PlayStation Network `npsso` token is stored **exclusively in browser `sessionStorage`**, exchanged in memory for live lookups with `Cache-Control: no-store, private`, and cleared immediately on tab close or disconnect.
