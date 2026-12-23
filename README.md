# AniSwipe

A swipe-based anime discovery and watchlist tracking web app built with React, TypeScript, Vite, Tailwind CSS, and Supabase — hosted on Cloudflare Pages and packaged as an installable Android Trusted Web Activity (TWA).

**Live App:** [https://aniswipe.pages.dev](https://aniswipe.pages.dev)

---

## Purpose

Finding what to watch next usually means scrolling endlessly through cluttered lists or guessing based on generic top-100 charts. **AniSwipe** turns anime discovery into a fast, intuitive swipe workflow: swipe to triage shows, build a personal watchlist, track your genre preferences automatically, and keep your data synced across devices — with full-screen mobile support via a lightweight Android TWA.

---

## Key Features

- **Swipe-Based Discovery:** Quickly like, skip, or save anime titles with a touch-friendly card stack (`Swipe.tsx`).
- **Explore & Curated Discovery:** Browse and filter titles directly outside the swipe deck (`Discover.tsx`).
- **Personal Watchlist (`MyList.tsx`):** Organize saved shows and keep track of what you want to watch next.
- **Genre Affinity Analytics:** Tracks your swipe habits to surface patterns in the genres you gravitate toward.
- **Offline-Ready Local Persistence:** Instant state loading and interaction saved in browser storage so the app stays responsive.
- **Cloud Sync & Accounts:** Powered by Supabase Auth and database syncing (`sync.ts`) with email confirmation and account management.
- **Installable Android App (TWA):** Ships with a valid `manifest.webmanifest`, service worker (`sw.js`), adaptive launcher icons, and verified Digital Asset Links (`/.well-known/assetlinks.json`) for a full-screen, address-bar-free Android experience.

---

## Tech Stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS
- **Backend & Auth:** Supabase (Auth, Postgres, Cloud Sync)
- **Hosting & Edge:** Cloudflare Pages
- **Mobile Packaging:** Android Trusted Web Activity (TWA) via Bubblewrap / Gradle

---

## Getting Started

### 1. Clone & install
```bash
git clone [https://github.com/sougatasahaofficial-006/AniSwipe-app.git](https://github.com/sougatasahaofficial-006/AniSwipe-app.git)
cd AniSwipe-app
npm install