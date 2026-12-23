# AniSwipe — Technical Blueprint

AniSwipe is a local-first, cloud-synced anime discovery and watchlist tracking web app deployed on Cloudflare Pages (`https://aniswipe.pages.dev`) and packaged as an Android Trusted Web Activity (TWA).

## Architecture Overview
1. **Frontend (`React + TypeScript + Vite + Tailwind CSS`)** — Renders swipe cards, discovery catalog, and watchlist screens (`Swipe.tsx`, `Discover.tsx`, `MyList.tsx`).
2. **State & Local Persistence (`useAniSwipeStore.ts`)** — Keeps active decks, saved items, and genre affinity weights in local storage for instant responsiveness.
3. **Cloud Backend (`Supabase` + `sync.ts`)** — Handles auth, email verification (`/confirmed.html`), and cross-device syncing.
4. **PWA Layer (`public/`)** — `manifest.webmanifest`, `sw.js`, and generated app icons.
5. **Android TWA (`dev.pages.aniswipe.twa`)** — Opens the hosted web app full-screen via Digital Asset Links (`public/.well-known/assetlinks.json`), built with Gradle and signed locally.

## Key Commands
- Dev server: `npm run dev`
- Production build: `npm run build`
- Deploy to Cloudflare Pages: `npx wrangler pages deploy dist --project-name=aniswipe`
